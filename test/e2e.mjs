import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');

const DEVICES = [
  { name:'iPhone15Pro-portrait',  w:393,  h:852,  top:59, bottom:34, left:0,  right:0,  touch:true  },
  { name:'iPhoneSE-portrait',     w:375,  h:667,  top:20, bottom:0,  left:0,  right:0,  touch:true  },
  { name:'iPhone15ProMax-portrait',w:430, h:932,  top:59, bottom:34, left:0,  right:0,  touch:true  },
  { name:'iPhone15Pro-landscape', w:852,  h:393,  top:0,  bottom:21, left:59, right:59, touch:true  },
  { name:'iPadMini-portrait',     w:744,  h:1133, top:24, bottom:20, left:0,  right:0,  touch:true  },
  { name:'iPadAir-portrait',      w:820,  h:1180, top:24, bottom:20, left:0,  right:0,  touch:true  },
  { name:'iPad11-landscape',      w:1180, h:820,  top:24, bottom:20, left:0,  right:0,  touch:true  },
  { name:'iPadPro13-landscape',   w:1366, h:1024, top:24, bottom:20, left:0,  right:0,  touch:true  },
];
const SCHEMES = ['light','dark'];
const results = []; let fails = 0;
function check(dev, ok, msg){ results.push((ok?'PASS ':'FAIL ')+dev+' :: '+msg); if(!ok) fails++; }

const b = await chromium.launch();

/* ---- baseline: sidebar inventory of the ORIGINAL html (no shell) ---- */
async function sidebarInventory(url){
  const ctx = await b.newContext({ viewport:{width:1280,height:900} });
  const p = await ctx.newPage(); await p.route(/^https?:\/\//, r=>r.abort());
  await p.goto(url); await p.waitForTimeout(1200);
  const inv = await p.evaluate(()=>({
    modules:[...document.querySelectorAll('.sidebar [data-module]')].map(e=>e.dataset.module),
    actions:[...document.querySelectorAll('.sidebar [data-action]')].map(e=>e.dataset.action),
    subjects:[...document.querySelectorAll('.sidebar [data-resource-subject]')].map(e=>e.dataset.resourceSubject),
    sections:[...document.querySelectorAll('.sidebar .sidebar-ia-title,.sidebar .sidebar-section-title')].map(e=>e.textContent.trim()),
    progressItems: document.getElementById('sidebarProgress')?.children.length ?? -1,
    brand: document.querySelector('.sidebar-brand')?.textContent.trim().slice(0,20)
  }));
  await ctx.close(); return inv;
}
const invOrig = await sidebarInventory('file:///home/claude/proj2/src/index.html');
const invShell = await sidebarInventory('file:///home/claude/proj2/dist/index.html');
check('sidebar', JSON.stringify(invOrig)===JSON.stringify(invShell), 'sidebar inventory identical before/after: '+JSON.stringify(invShell));

for (const d of DEVICES) for (const scheme of SCHEMES) {
  const tag = `${d.name}/${scheme}`;
  const ctx = await b.newContext({ viewport:{width:d.w,height:d.h}, deviceScaleFactor:2, isMobile:d.w<900, hasTouch:d.touch, colorScheme:scheme });
  const page = await ctx.newPage();
  const errs=[]; page.on('pageerror',e=>errs.push(e.message));
  await page.route(/^https?:\/\//, r=>r.abort());
  await page.goto('file:///home/claude/proj2/dist/index.html'); await page.waitForTimeout(1200);
  await page.addStyleTag({ content:`html:root{--safe-top:${d.top}px;--safe-bottom:${d.bottom}px;--safe-left:${d.left}px;--safe-right:${d.right}px}` });
  await page.waitForTimeout(150);

  check(tag, errs.length===0, 'no uncaught JS errors'+(errs.length?': '+errs[0]:''));

  // ---- full-screen / safe area ----
  const g = await page.evaluate(()=>{
    const r = e=>e.getBoundingClientRect();
    const app=document.querySelector('.app'), top=document.querySelector('.topbar'), pill=document.querySelector('.lg-pill');
    const cs=getComputedStyle(document.documentElement);
    return { appH:r(app).height, vh:innerHeight, scrollH:document.documentElement.scrollHeight, scrollW:document.documentElement.scrollWidth, vw:innerWidth,
      topbarTop:r(top).top, topbarFirstBtn: r(top.querySelector('button')).top,
      pill:{l:r(pill).left,r:r(pill).right,t:r(pill).top,b:r(pill).bottom,h:r(pill).height},
      htmlBg:cs.backgroundColor, bodyBg:getComputedStyle(document.body).backgroundColor,
      contentPadB: parseFloat(getComputedStyle(document.querySelector('.content')).paddingBottom) };
  });
  check(tag, Math.abs(g.appH-g.vh)<1.5, `.app fills viewport (${g.appH} vs ${g.vh})`);
  check(tag, g.scrollH<=g.vh+1 && g.scrollW<=g.vw+1, `no page-level overflow/white gap (scroll ${g.scrollW}x${g.scrollH})`);
  check(tag, g.topbarTop<=0.5, 'header starts at y=0 (background reaches the very top)');
  check(tag, d.top===0 || g.topbarFirstBtn>=d.top, `header content clears status bar/island (btn y=${g.topbarFirstBtn.toFixed(0)} >= ${d.top})`);
  check(tag, g.pill.b <= g.vh - d.bottom + 0.5, `tab bar above home indicator (bottom ${g.pill.b.toFixed(0)} <= ${g.vh-d.bottom})`);
  check(tag, g.pill.l >= d.left-0.5 && g.pill.r <= g.vw-d.right+0.5, 'tab bar inside left/right safe area');
  const expectBg = scheme==='dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)';
  check(tag, g.htmlBg===expectBg && g.bodyBg===expectBg, `html/body background follows ${scheme} (${g.htmlBg})`);
  check(tag, g.contentPadB >= g.pill.h + d.bottom, `content bottom padding ${g.contentPadB.toFixed(0)} clears the bar`);

  // ---- four tabs navigate ----
  const expect = { home:'home', study:'resources', practice:'quiz', planner:'study_calendar' };
  const keysBefore = await page.evaluate(()=>Object.keys(localStorage).sort());
  for (const [tab, mod] of Object.entries(expect)) {
    await page.click(`.lg-tab[data-tab="${tab}"]`); await page.waitForTimeout(350);
    const s = await page.evaluate((tab)=>({ mod:appState.currentModule,
      cur:document.querySelector('.lg-tab[aria-current="page"]')?.dataset.tab,
      idx:document.querySelector('.lg-pill').dataset.i, title:document.getElementById('topbarTitle').textContent }), tab);
    check(tag, s.mod===mod && s.cur===tab && s.idx===String(['home','study','practice','planner'].indexOf(tab)), `tab ${tab} -> module ${s.mod}, highlighted ${s.cur}`);
  }

  // ---- Practice chips: all five ----
  await page.click('.lg-tab[data-tab="practice"]'); await page.waitForTimeout(250);
  const pr = ['quiz','reading','progress_check','review','translation_journal'];
  const prChips = await page.$$eval('#lgSubnav .lg-chip', els=>els.map(e=>e.textContent.trim()));
  check(tag, prChips.length===5, 'Practice chips: '+prChips.join(' | '));
  for (let i=0;i<5;i++){
    await page.evaluate(i=>{ document.querySelectorAll('#lgSubnav .lg-chip')[i].click(); }, i); await page.waitForTimeout(300);
    const s = await page.evaluate(()=>({m:appState.currentModule, bar:!!document.getElementById('lgSubnav'),
       tab:document.querySelector('.lg-tab[aria-current="page"]')?.dataset.tab,
       sel:document.querySelector('#lgSubnav .lg-chip[aria-selected="true"]')?.textContent.trim()}));
    check(tag, s.m===pr[i] && s.bar && s.tab==='practice', `Practice chip ${i} -> ${s.m} (chip row present=${s.bar}, selected=${s.sel})`);
  }
  // tab remembers last practice page
  await page.click('.lg-tab[data-tab="home"]'); await page.waitForTimeout(250);
  await page.click('.lg-tab[data-tab="practice"]'); await page.waitForTimeout(250);
  check(tag, (await page.evaluate(()=>appState.currentModule))==='translation_journal', 'Practice tab returns to last-used page');

  // ---- Planner chips ----
  await page.click('.lg-tab[data-tab="planner"]'); await page.waitForTimeout(250);
  const pl = ['study_calendar','weekly_planner','roadmap'];
  const plChips = await page.$$eval('#lgSubnav .lg-chip', els=>els.map(e=>e.textContent.trim()));
  check(tag, plChips.length===3, 'Planner chips: '+plChips.join(' | '));
  for (let i=0;i<3;i++){
    await page.evaluate(i=>{ document.querySelectorAll('#lgSubnav .lg-chip')[i].click(); }, i); await page.waitForTimeout(300);
    const m = await page.evaluate(()=>appState.currentModule);
    check(tag, m===pl[i], `Planner chip ${i} -> ${m}`);
  }

  // ---- Study chips == sidebar subjects (dynamic) ----
  await page.click('.lg-tab[data-tab="study"]'); await page.waitForTimeout(300);
  const st = await page.evaluate(()=>({
    side:[...document.querySelectorAll('#sidebarResourceSubjects [data-resource-subject]')].map(e=>e.dataset.resourceSubject),
    chips:[...document.querySelectorAll('#lgSubnav .lg-chip')].map(e=>e.textContent.trim()) }));
  check(tag, st.chips.length===st.side.length && st.side.length>=2, `Study chips (${st.chips.join(' | ')}) match sidebar subjects (${st.side.join(',')})`);
  for (let i=0;i<st.side.length;i++){
    await page.evaluate(i=>{ document.querySelectorAll('#lgSubnav .lg-chip')[i].click(); }, i); await page.waitForTimeout(250);
    const s = await page.evaluate(()=>({m:appState.currentModule, sub:appState.resourceSubject}));
    check(tag, s.m==='resources' && s.sub===st.side[i], `Study chip ${i} -> subject ${s.sub}`);
  }

  // ---- localStorage keys: nothing new/renamed/removed by navigation ----
  const keysAfter = await page.evaluate(()=>Object.keys(localStorage).sort());
  const added = keysAfter.filter(k=>!keysBefore.includes(k)), removed = keysBefore.filter(k=>!keysAfter.includes(k));
  check(tag, removed.length===0 && added.every(k=>!/lg|shell|nav/i.test(k)), `localStorage: removed=[${removed}] added=[${added}] (none created by the shell)`);

  // ---- sidebar / drawer ----
  const mobile = d.w<=768;
  const sb = await page.evaluate(()=>{ const s=document.querySelector('.sidebar'); const r=s.getBoundingClientRect(); const cs=getComputedStyle(s);
    return { vis:cs.visibility, disp:cs.display, x:r.left, w:r.width, collapsed:document.querySelector('.app').classList.contains('sidebar-collapsed'), padTop:parseFloat(cs.paddingTop) }; });
  if (mobile) {
    check(tag, sb.collapsed && sb.vis==='hidden', 'drawer closed by default on phone-size');
    await page.click('#topbarSidebarToggle'); await page.waitForTimeout(500);
    const o = await page.evaluate(()=>{ const s=document.querySelector('.sidebar'); const r=s.getBoundingClientRect(); const cs=getComputedStyle(s);
      return { vis:cs.visibility, x:r.left, w:r.width, padTop:parseFloat(cs.paddingTop), padBot:parseFloat(cs.paddingBottom), vh:innerHeight,
               h:r.height, scrim:getComputedStyle(document.querySelector('.app'),'::before').opacity, navZ:getComputedStyle(document.querySelector('.lg-nav')).zIndex }; });
    check(tag, o.vis==='visible' && Math.abs(o.x)<1 && o.padTop>=16+d.top, `menu button opens drawer; content clears status bar (padTop ${o.padTop})`);
    check(tag, o.scrim==='1', 'scrim shown behind drawer');
    // all sidebar items still reachable & present while open
    const itemCount = await page.$$eval('.sidebar .capsule-item', e=>e.length);
    check(tag, itemCount===invShell.modules.length+invShell.actions.length+invShell.subjects.length, `all ${itemCount} sidebar items present in drawer`);
    if (d.touch) {
      // swipe-left closes
      await page.evaluate(()=>{
        const mk=(t,x,y)=>new Touch({identifier:1,target:document.body,clientX:x,clientY:y});
        const s=mk('s',250,300), e=mk('e',100,306);
        document.dispatchEvent(new TouchEvent('touchstart',{touches:[s],changedTouches:[s],bubbles:true}));
        document.dispatchEvent(new TouchEvent('touchend',{touches:[],changedTouches:[e],bubbles:true}));
      }); await page.waitForTimeout(500);
      check(tag, await page.evaluate(()=>document.querySelector('.app').classList.contains('sidebar-collapsed')), 'swipe-left closes drawer');
    }
    // reopen, tap scrim closes
    await page.click('#topbarSidebarToggle'); await page.waitForTimeout(450);
    await page.mouse.click(d.w-10, Math.round(d.h/2)); await page.waitForTimeout(450);
    check(tag, await page.evaluate(()=>document.querySelector('.app').classList.contains('sidebar-collapsed')), 'tap on scrim closes drawer');
    // reopen, choose a menu item -> navigates + closes
    await page.click('#topbarSidebarToggle'); await page.waitForTimeout(450);
    await page.click('.sidebar .capsule-item[data-module="reading"]'); await page.waitForTimeout(450);
    const after = await page.evaluate(()=>({m:appState.currentModule, c:document.querySelector('.app').classList.contains('sidebar-collapsed'),
        tab:document.querySelector('.lg-tab[aria-current="page"]')?.dataset.tab}));
    check(tag, after.m==='reading' && after.c && after.tab==='practice', `sidebar item navigates, drawer auto-closes, tab bar follows (${after.m}/${after.tab})`);
  } else {
    check(tag, !sb.collapsed && sb.vis==='visible' && Math.abs(sb.x - d.left)<1.5, `fixed sidebar visible at ${sb.w.toFixed(0)}px (x=${sb.x})`);
    check(tag, sb.padTop>=16+d.top, `sidebar content clears status bar (padTop ${sb.padTop})`);
    const pos = await page.evaluate(()=>{ const p=document.querySelector('.lg-pill').getBoundingClientRect(); const s=document.querySelector('.sidebar').getBoundingClientRect(); return {cx:(p.left+p.right)/2, sideR:s.right, vw:innerWidth}; });
    check(tag, pos.cx > pos.sideR && Math.abs(pos.cx - (pos.sideR+pos.vw-d.right)/2) < 4, `tab bar centred over content column, not under sidebar (cx ${pos.cx.toFixed(0)})`);
    // collapse / expand still works
    await page.click('#topbarSidebarToggle'); await page.waitForTimeout(350);
    const col = await page.evaluate(()=>document.querySelector('.app').classList.contains('sidebar-collapsed'));
    const cx2 = await page.evaluate(()=>{const p=document.querySelector('.lg-pill').getBoundingClientRect(); return (p.left+p.right)/2;});
    check(tag, col && Math.abs(cx2 - (d.left + (d.w - d.right))/2) < 4, `sidebar collapse works, bar re-centres (cx ${cx2.toFixed(0)})`);
    await page.click('#topbarSidebarToggle'); await page.waitForTimeout(300);
  }

  // screenshots for a few key combos
  if (['iPhone15Pro-portrait','iPad11-landscape','iPadAir-portrait','iPhone15Pro-landscape'].includes(d.name)) {
    await page.click('.lg-tab[data-tab="study"]'); await page.waitForTimeout(400);
    await page.screenshot({ path:`test/shot-${d.name}-${scheme}.png` });
  }
  await ctx.close();
}
await b.close();
fs.writeFileSync('test/results.txt', results.join('\n'));
const failed = results.filter(r=>r.startsWith('FAIL'));
console.log(`TOTAL ${results.length}  PASS ${results.length-failed.length}  FAIL ${failed.length}`);
console.log(failed.slice(0,40).join('\n'));
