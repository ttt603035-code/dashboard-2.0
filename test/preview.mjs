import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const b = await chromium.launch();
async function shoot(name, w, h, scheme, steps){
  const ctx = await b.newContext({ viewport:{width:w,height:h}, deviceScaleFactor:2, isMobile:true, hasTouch:true, colorScheme:scheme });
  const p = await ctx.newPage(); await p.route(/^https?:\/\//, r=>r.abort());
  await p.goto('file:///home/claude/proj2/dist/index.html'); await p.waitForTimeout(1200);
  await p.addStyleTag({ content:'html:root{--safe-top:24px;--safe-bottom:20px;--safe-left:0px;--safe-right:0px}' });
  await p.evaluate(()=>{ try{ localStorage.setItem('study_sidebar_collapsed_pro','true'); sidebarCollapsed=true; initSidebarState(); }catch(e){} });
  await steps(p); await p.waitForTimeout(600);
  await p.screenshot({ path:`preview/${name}.png` }); await ctx.close();
}
const tab = t => async p => { await p.click(`.lg-tab[data-tab="${t}"]`); };
await shoot('1-portrait-home-light',   820,1180,'light', tab('home'));
await shoot('2-portrait-study-light',  820,1180,'light', tab('study'));
await shoot('3-portrait-practice-dark',820,1180,'dark',  tab('practice'));
await shoot('4-portrait-planner-light',820,1180,'light', tab('planner'));
await shoot('5-landscape-practice-light',1180,820,'light', async p=>{ await p.evaluate(()=>{sidebarCollapsed=false; initSidebarState();}); await tab('practice')(p); });
await shoot('6-landscape-study-dark',  1180,820,'dark',  async p=>{ await p.evaluate(()=>{sidebarCollapsed=false; initSidebarState();}); await tab('study')(p); });
await b.close();
