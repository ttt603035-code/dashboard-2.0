import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const NEW = 'file:///home/claude/proj2/dist/index.html';
const OLD = 'file:///home/claude/proj2/test/v2-baseline.html';
const results=[]; let fails=0;
const check=(t,ok,m)=>{ results.push((ok?'PASS ':'FAIL ')+t+' :: '+m); if(!ok) fails++; };
const lum=(r,g,b)=>{const f=c=>{c/=255;return c<=.03928?c/12.92:Math.pow((c+.055)/1.055,2.4)};return .2126*f(r)+.7152*f(g)+.0722*f(b)};
const parse=c=>{const m=c.match(/[\d.]+/g).map(Number);return m.slice(0,3)};
const contrast=(a,b)=>{const la=lum(...a),lb=lum(...b);return (Math.max(la,lb)+.05)/(Math.min(la,lb)+.05)};
const b = await chromium.launch();
async function open(url,w,h,scheme,safe={top:0,bottom:0,left:0,right:0},touch=true){
  const ctx=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:2,isMobile:w<900,hasTouch:touch,colorScheme:scheme});
  const p=await ctx.newPage(); p._errs=[]; p.on('pageerror',e=>p._errs.push(e.message));
  await p.route(/^https?:\/\//,r=>r.abort()); await p.goto(url); await p.waitForTimeout(1100);
  await p.addStyleTag({content:`html:root{--safe-top:${safe.top}px;--safe-bottom:${safe.bottom}px;--safe-left:${safe.left}px;--safe-right:${safe.right}px}`});
  await p.waitForTimeout(120); return {ctx,p};
}
const R = (p,sel)=>p.evaluate(s=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); const cs=getComputedStyle(e); return {l:r.left,r:r.right,t:r.top,b:r.bottom,w:r.width,h:r.height,disp:cs.display,vis:cs.visibility}},sel);

/* ---------- PHONE: top bar, search row, more menu ---------- */
const PHONES=[
 {n:'iPhone15Pro',w:393,h:852,s:{top:59,bottom:34,left:0,right:0}},
 {n:'iPhoneSE',w:375,h:667,s:{top:20,bottom:0,left:0,right:0}},
 {n:'iPhone15ProMax',w:430,h:932,s:{top:59,bottom:34,left:0,right:0}},
 {n:'iPhone-landscape',w:852,h:393,s:{top:0,bottom:21,left:59,right:59}},
 {n:'iPhone-landscape-SE',w:667,h:375,s:{top:0,bottom:0,left:0,right:0}},
];
for(const d of PHONES) for(const scheme of ['light','dark']){
  const t=`${d.n}/${scheme}`; const {ctx,p}=await open(NEW,d.w,d.h,scheme,d.s);
  const tb=await R(p,'.topbar'), ti=await R(p,'#topbarTitle'), se=await R(p,'.topbar-search'), mo=await R(p,'#lgMoreBtn'), tg=await R(p,'#topbarSidebarToggle');
  check(t, mo && mo.disp!=='none', '⋯ button visible');
  const act=await R(p,'.topbar-actions'); check(t, act.disp==='none', 'four action buttons are NOT shown in the bar');
  const rowH = tb.h - d.s.top;
  check(t, rowH<=60, `top bar is one compact row (${rowH.toFixed(0)}px below the status bar)`);
  check(t, Math.abs((ti.t+ti.b)/2-(se.t+se.b)/2)<6 && se.l>=ti.r-0.5, `title and search on the same row, search right of title (title ${ti.l.toFixed(0)}-${ti.r.toFixed(0)}, search ${se.l.toFixed(0)}-${se.r.toFixed(0)})`);
  check(t, se.r<=mo.l+0.5 && mo.r<=d.w-d.s.right+0.5, 'order: menu | title | search | ⋯ , nothing past the screen edge');
  check(t, tg.r<=ti.l+0.5, 'menu button left of title');
  const ov=await p.evaluate(()=>({sw:document.documentElement.scrollWidth,vw:innerWidth}));
  check(t, ov.sw<=ov.vw+1, `no horizontal overflow (${ov.sw}/${ov.vw})`);
  // long titles
  for(const [fn,arg] of [['switchModule','translation_journal'],['switchModule','weekly_planner'],['switchStudyResource',null]]){
    await p.evaluate(([f,a])=>window[f](a),[fn,arg]); await p.waitForTimeout(300);
    const ti2=await R(p,'#topbarTitle'), se2=await R(p,'.topbar-search'), tb2=await R(p,'.topbar');
    check(t, se2.w>=96 && ti2.r<=se2.l+0.5, `long title handled: "${await p.evaluate(()=>document.getElementById('topbarTitle').textContent)}" (title ${ti2.w.toFixed(0)}px, search ${se2.w.toFixed(0)}px)`);
    check(t, tb2.h-d.s.top<=60, 'bar stays one row with long title');
  }
  // open menu
  await p.evaluate(()=>switchModule('quiz')); await p.waitForTimeout(250);
  await p.click('#lgMoreBtn'); await p.waitForTimeout(260);
  const m=await R(p,'.topbar-actions'); const items=await p.$$eval('.topbar-actions .apple-btn',els=>els.map(e=>({t:e.textContent.trim(),vis:e.getBoundingClientRect().height>=40})));
  check(t, m.disp==='flex' && items.length===4 && items.every(i=>i.vis), 'menu opens with 4 tappable (>=40px) items: '+items.map(i=>i.t).join(' | '));
  const hits=await p.evaluate(()=>[...document.querySelectorAll('.topbar-actions .apple-btn')].map(b=>{const r=b.getBoundingClientRect(); const e=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2); return !!e && b.contains(e);}));
  check(t, hits.length===4 && hits.every(Boolean), 'every menu item is really hit-testable at its centre (not clipped/covered): '+hits.join(','));
  check(t, m.l>=d.s.left && m.r<=d.w-d.s.right+0.5 && m.b<=d.h-d.s.bottom, `menu inside screen (x ${m.l.toFixed(0)}-${m.r.toFixed(0)}, bottom ${m.b.toFixed(0)}/${d.h})`);
  check(t, await p.evaluate(()=>document.getElementById('lgMoreBtn').getAttribute('aria-expanded'))==='true','aria-expanded=true');
  // each action calls the ORIGINAL function
  const spies=await p.evaluate(()=>{window.__calls={}; const wrap=(n)=>{const o=window[n]; window[n]=function(){window.__calls[n]=(window.__calls[n]||0)+1; return undefined;}; return !!o;};
    return {sync:wrap('__manualSync'),refresh:wrap('refreshDashboard'),today:wrap('openTodayPanel'),suggest:wrap('openStudySuggest')};});
  check(t, Object.values(spies).every(Boolean), 'all four original functions exist: '+JSON.stringify(spies));
  const names=['Sync','Refresh','Today','Study Suggest'], fnn=['__manualSync','refreshDashboard','openTodayPanel','openStudySuggest'];
  for(let i=0;i<4;i++){
    if(!(await R(p,'.topbar-actions')).disp.includes('flex')){ await p.click('#lgMoreBtn'); await p.waitForTimeout(200); }
    const btns=await p.$$('.topbar-actions .apple-btn'); await btns[i].click(); await p.waitForTimeout(200);
    const calls=await p.evaluate(()=>window.__calls);
    check(t, calls[fnn[i]]===1, `"${names[i]}" -> ${fnn[i]}() called once`);
    check(t, (await R(p,'.topbar-actions')).disp==='none', `menu closes after "${names[i]}"`);
  }
  // outside tap + Escape close
  await p.click('#lgMoreBtn'); await p.waitForTimeout(150); { const tr=await R(p,'#topbarTitle'); await p.mouse.click((tr.l+tr.r)/2,(tr.t+tr.b)/2); } await p.waitForTimeout(200);
  check(t,(await R(p,'.topbar-actions')).disp==='none','tap outside closes menu');
  await p.click('#lgMoreBtn'); await p.waitForTimeout(150); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  check(t,(await R(p,'.topbar-actions')).disp==='none','Escape closes menu');
  // search still works
  await p.click('#globalSearch'); await p.keyboard.type('a'); await p.waitForTimeout(500);
  const q=await p.evaluate(()=>({q:appState.searchQuery, has:!!document.querySelector('#mainContent')?.textContent}));
  check(t, q.q==='a', 'global search accepts input and updates appState.searchQuery');
  await p.fill('#globalSearch',''); await p.evaluate(()=>onGlobalSearch('')); await p.waitForTimeout(250);
  check(t, p._errs.length===0, 'no JS errors'+(p._errs[0]?': '+p._errs[0]:''));
  await ctx.close();
}

/* ---------- TABLET/DESKTOP: top bar identical to previous build ---------- */
for(const d of [{n:'iPad10-portrait',w:820,h:1180},{n:'iPad10-landscape',w:1180,h:820},{n:'iPadPro13-landscape',w:1366,h:1024}]) for(const scheme of ['light','dark']){
  const t=`${d.n}/${scheme}`; const safe={top:24,bottom:20,left:0,right:0};
  const A=await open(OLD,d.w,d.h,scheme,safe), N=await open(NEW,d.w,d.h,scheme,safe);
  for(const mod of ['quiz','home']){ await A.p.evaluate(m=>switchModule(m),mod); await N.p.evaluate(m=>switchModule(m),mod); await A.p.waitForTimeout(250); await N.p.waitForTimeout(250);
    for(const sel of ['.topbar','#topbarTitle','.topbar-search','.topbar-actions','#sync-top-btn','.topbar-actions .apple-btn:nth-child(4)']){
      const a=await R(A.p,sel), n=await R(N.p,sel);
      const same=a&&n&&['l','r','t','b'].every(k=>Math.abs(a[k]-n[k])<0.6);
      check(t, same, `${mod}: ${sel} geometry identical to previous build`+(same?'':` (${JSON.stringify(a)} vs ${JSON.stringify(n)})`));
    }}
  const more=await R(N.p,'#lgMoreBtn'); check(t, more && more.disp==='none','⋯ hidden');
  const four=await N.p.$$eval('.topbar-actions .apple-btn',els=>els.map(e=>e.getBoundingClientRect().height>0 && getComputedStyle(e).display!=='none'));
  check(t, four.length===4 && four.every(Boolean), 'four action buttons shown directly');
  await A.ctx.close(); await N.ctx.close();
}

/* ---------- ICONS ---------- */
for(const scheme of ['light','dark']){
  const t=`icons/${scheme}`; const {ctx,p}=await open(NEW,393,852,scheme,{top:59,bottom:34,left:0,right:0});
  const ic=await p.evaluate(()=>[...document.querySelectorAll('.lg-tab svg')].map(s=>{const c=getComputedStyle(s);const r=s.getBoundingClientRect();return {sw:c.strokeWidth,cap:c.strokeLinecap,join:c.strokeLinejoin,fill:c.fill,w:r.width,h:r.height,color:c.color}}));
  check(t, ic.length===4 && ic.every(i=>i.sw===ic[0].sw&&i.cap==='round'&&i.join==='round'&&i.fill==='none'&&i.w===ic[0].w&&i.h===ic[0].h), `4 icons: same stroke (${ic[0].sw}), round caps+joins, no fill, same size ${ic[0].w}px`);
  const inkRGB=await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--ink').trim());
  const inactive=await p.evaluate(()=>{const s=[...document.querySelectorAll('.lg-tab')].filter(t=>t.getAttribute('aria-current')!=='page')[0].querySelector('svg'); return getComputedStyle(s).color});
  const want= scheme==='dark'?'rgb(255, 255, 255)':'rgb(29, 29, 31)';
  check(t, inactive===want, `inactive icon stroke is ${scheme==='dark'?'white':'dark'} (${inactive})`);
  await ctx.close();
}

/* ---------- ACCENT ---------- */
const ACC=['default','blue','purple','pink','green','brown'];
for(const scheme of ['light','dark']){
  const t=`accent/${scheme}`; const {ctx,p}=await open(NEW,393,852,scheme,{top:59,bottom:34,left:0,right:0});
  const keysBefore=await p.evaluate(()=>Object.keys(localStorage).sort());
  await p.evaluate(()=>openQuizSettings()); await p.waitForTimeout(500);
  const sw=await p.$$eval('.lg-sw',els=>els.map(e=>({k:e.dataset.k,chk:e.getAttribute('aria-checked'),w:e.getBoundingClientRect().width})));
  check(t, sw.length>=6 && ACC.every(k=>sw.some(s=>s.k===k)), `settings shows 6 swatches: ${sw.slice(0,6).map(s=>s.k).join(',')}`);
  check(t, sw[0].chk==='true' && sw.slice(1,6).every(s=>s.chk==='false'), 'default selected initially');
  check(t, sw.slice(0,6).every(s=>s.w>=28), 'swatches >=28px (tappable)');
  const ap=await p.evaluate(()=>{const row=document.querySelector('.lg-accent-row'); const card=row&&row.parentElement; return {inCard:!!card&&!!card.querySelector("button[onclick*=\"setThemeMode('dark')\"]"), title:row?.querySelector('.lg-accent-title')?.textContent}});
  check(t, ap.inCard, `accent row sits in the Appearance card (title "${ap.title}")`);
  // theme mode logic still works
  await p.evaluate(()=>setThemeMode(document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark')); await p.evaluate(()=>setThemeMode('system'));
  for(const k of ACC){
    await p.click(`.lg-sw[data-k="${k}"]`); await p.waitForTimeout(420);
    const s=await p.evaluate(()=>({attr:document.documentElement.getAttribute('data-accent'),ls:localStorage.getItem('studyhub_accent_color'),
      acc:getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), checked:[...document.querySelectorAll('.lg-sw')].filter(e=>e.getAttribute('aria-checked')==='true').map(e=>e.dataset.k),
      tab:getComputedStyle(document.querySelector('.lg-tab[aria-current="page"]')).color}));
    check(t, (k==='default'?s.attr===null:s.attr===k) && s.ls===k && s.checked.length>=1 && s.checked.every(c=>c===k), `click ${k}: data-accent=${s.attr}, stored=${s.ls}, marker only on ${k}`);
    // active tab uses the accent
    const accRGB=await p.evaluate(()=>{const d=document.createElement('div');d.style.color=getComputedStyle(document.documentElement).getPropertyValue('--accent');document.body.appendChild(d);const c=getComputedStyle(d).color;d.remove();return c});
    check(t, s.tab===accRGB, `${k}: selected tab colour follows --accent (${s.tab})`);
    // contrast of primary button text on accent
    const pb=await p.evaluate(()=>{const e=document.querySelector('.apple-btn.primary'); if(!e) return null; const c=getComputedStyle(e); return {bg:c.backgroundColor,fg:c.color}});
    if(pb){ const cr=contrast(parse(pb.bg),parse(pb.fg)); check(t, cr>=4.5, `${k}: primary button text contrast ${cr.toFixed(2)}:1 (${pb.bg} / ${pb.fg})`); }
    if(k!=='default'){ const ac=parse(accRGB); const bg= scheme==='dark'?[0,0,0]:[255,255,255]; const cr2=contrast(ac,bg); check(t, cr2>=3, `${k}: accent vs page background ${cr2.toFixed(2)}:1 (>=3 for UI)`); }
  }
  // persist across reload; applied before first paint
  await p.click('.lg-sw[data-k="blue"]'); await p.waitForTimeout(100);
  const ctx2=await b.newContext({viewport:{width:393,height:852},colorScheme:scheme});
  await ctx.close(); await ctx2.close();
}
{ // reload persistence + no flash, in a context that keeps localStorage across navigations
  const ctx=await b.newContext({viewport:{width:393,height:852},colorScheme:'light'}); const p=await ctx.newPage(); await p.route(/^https?:\/\//,r=>r.abort());
  await p.addInitScript(()=>{ window.__accentLog=[]; new MutationObserver(()=>{window.__accentLog.push({v:document.documentElement.getAttribute('data-accent'),bodyExists:!!document.body});}).observe(document,{attributes:true,subtree:true,attributeFilter:['data-accent']}); });
  await p.goto(NEW); await p.waitForTimeout(900);
  await p.evaluate(()=>lgSetAccent('purple')); await p.waitForTimeout(100);
  await p.reload(); await p.waitForTimeout(900);
  const s=await p.evaluate(()=>({attr:document.documentElement.getAttribute('data-accent'),log:window.__accentLog,keys:Object.keys(localStorage)}));
  check('accent/reload', s.attr==='purple', 'accent still purple after reload');
  check('accent/reload', s.log.length>0 && s.log[0].bodyExists===false && s.log[0].v==='purple', 'applied while <head> is parsing, before <body> exists (no flash): '+JSON.stringify(s.log[0]));
  check('accent/reload', s.keys.includes('studyhub_accent_color') && !s.keys.some(k=>k!=='studyhub_accent_color' && /accent/i.test(k)), 'one new independent key: studyhub_accent_color');
  await ctx.close();
}
{ const ctx=await b.newContext({viewport:{width:393,height:852},colorScheme:'dark'}); const p=await ctx.newPage(); await p.route(/^https?:\/\//,r=>r.abort());
  await p.addInitScript(()=>{ try{ if(!localStorage.getItem('studyhub_accent_color')) localStorage.setItem('studyhub_accent_color','purple'); }catch(e){} });
  await p.goto(NEW); await p.waitForTimeout(900);
  const dk=await p.evaluate(()=>({acc:getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), attr:document.documentElement.getAttribute('data-accent')}));
  check('accent/theme', dk.attr==='purple' && /#B58CFF/i.test(dk.acc), 'system dark picks the lighter purple variant ('+dk.acc+')'); await ctx.close(); }

/* ---------- orientation change keeps layout valid ---------- */
{ const {ctx,p}=await open(NEW,393,852,'light',{top:59,bottom:34,left:0,right:0});
  for(const [w,h] of [[852,393],[393,852],[1180,820],[820,1180]]){ await p.setViewportSize({width:w,height:h}); await p.waitForTimeout(350);
    const o=await p.evaluate(()=>({sw:document.documentElement.scrollWidth,vw:innerWidth,sh:document.documentElement.scrollHeight,vh:innerHeight,appH:document.querySelector('.app').getBoundingClientRect().height}));
    check('rotate', o.sw<=o.vw+1 && o.sh<=o.vh+1 && Math.abs(o.appH-o.vh)<1.5, `${w}x${h}: no overflow, .app fills viewport`); }
  await ctx.close(); }

await b.close();
fs.writeFileSync('test/results-v3.txt',results.join('\n'));
const failed=results.filter(r=>r.startsWith('FAIL'));
console.log(`TOTAL ${results.length} PASS ${results.length-failed.length} FAIL ${failed.length}`); console.log(failed.slice(0,40).join('\n'));
