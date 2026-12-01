import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const b = await chromium.launch(); const ctx=await b.newContext({viewport:{width:393,height:852},deviceScaleFactor:2,isMobile:true,hasTouch:true,colorScheme:'light'}); const p=await ctx.newPage();
await p.route(/^https?:\/\//,r=>r.abort()); await p.goto('file:///home/claude/proj2/dist/index.html'); await p.waitForTimeout(1000);
await p.addStyleTag({content:'html:root{--safe-top:59px;--safe-bottom:34px}'});
await p.evaluate(()=>{ try{ sidebarCollapsed=true; initSidebarState(); }catch(e){} });
await p.click('.lg-tab[data-tab="planner"]'); await p.waitForTimeout(300);
await p.click('#lgMoreBtn'); await p.waitForTimeout(700);
const info=await p.evaluate(()=>{
  const a=document.querySelector('.topbar-actions'); const r=a.getBoundingClientRect(); const cs=getComputedStyle(a); const tb=document.querySelector('.topbar'); const tcs=getComputedStyle(tb);
  const cx=(r.left+r.right)/2, cy=(r.top+r.bottom)/2; const top=document.elementFromPoint(cx,cy);
  return {rect:[r.left,r.top,r.right,r.bottom].map(Math.round), disp:cs.display, vis:cs.visibility, op:cs.opacity, pos:cs.position, z:cs.zIndex, bg:cs.backgroundColor,
    topbar:{overflow:tcs.overflow, pos:tcs.position, z:tcs.zIndex, h:tb.getBoundingClientRect().height}, cls:tb.className,
    hit: top ? (top.id||top.className||top.tagName) : null, within: a.contains(top)};
});
console.log(JSON.stringify(info,null,1));
await p.screenshot({path:'test/dbg4.png'});
await b.close();
