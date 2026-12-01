import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const b = await chromium.launch();
async function shot(name,w,h,scheme,accent,safe,steps){
  const ctx=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:2,isMobile:w<900,hasTouch:true,colorScheme:scheme});
  const p=await ctx.newPage(); await p.route(/^https?:\/\//,r=>r.abort());
  await p.addInitScript(a=>{ try{ localStorage.setItem('studyhub_accent_color',a);}catch(e){} },accent);
  await p.goto('file:///home/claude/proj2/dist/index.html'); await p.waitForTimeout(1100);
  await p.addStyleTag({content:`html:root{--safe-top:${safe.top}px;--safe-bottom:${safe.bottom}px;--safe-left:0px;--safe-right:0px}`});
  await p.evaluate(()=>{ try{ sidebarCollapsed=true; initSidebarState(); }catch(e){} });
  await steps(p); await p.waitForTimeout(700); await p.screenshot({path:`preview3/${name}.png`}); await ctx.close();
}
const S={top:59,bottom:34}, T={top:24,bottom:20};
await shot('1-iPhone-practice-light-blue',393,852,'light','blue',S,async p=>{ await p.click('.lg-tab[data-tab="practice"]'); });
await shot('2-iPhone-more-menu-light-blue',393,852,'light','blue',S,async p=>{ await p.click('.lg-tab[data-tab="planner"]'); await p.waitForTimeout(300); await p.click('#lgMoreBtn'); });
await shot('3-iPhone-settings-accent-dark-green',393,852,'dark','green',S,async p=>{ await p.evaluate(()=>openQuizSettings()); await p.waitForTimeout(500); await p.evaluate(()=>{ const r=document.querySelector('.lg-accent-row'); r.scrollIntoView({block:'center'}); }); });
await shot('4-iPad10-portrait-pink-light',820,1180,'light','pink',T,async p=>{ await p.click('.lg-tab[data-tab="practice"]'); });
await shot('5-iPad10-landscape-purple-dark',1180,820,'dark','purple',T,async p=>{ await p.evaluate(()=>{sidebarCollapsed=false; initSidebarState();}); await p.click('.lg-tab[data-tab="study"]'); });
await b.close();
