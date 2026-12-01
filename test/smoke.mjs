import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const b = await chromium.launch();
const ctx = await b.newContext({ viewport:{width:393,height:852}, deviceScaleFactor:2, isMobile:true, hasTouch:true, colorScheme:'light' });
const page = await ctx.newPage();
const errs=[]; page.on('pageerror',e=>errs.push('PAGEERROR '+e.message)); 
page.on('console',m=>{ if(m.type()==='error') errs.push('CONSOLE '+m.text().slice(0,160)); });
await page.route(/^https?:\/\//, r=>r.abort());   // offline like the app bundle
await page.goto('file:///home/claude/proj2/dist/index.html');
await page.waitForTimeout(1500);
const info = await page.evaluate(()=>({
  mod: appState.currentModule, nav: !!document.getElementById('lgNav'),
  tabs: document.querySelectorAll('.lg-tab').length, subnav: !!document.getElementById('lgSubnav'),
  wrapped: !!window.render.__lgWrapped, vw: innerWidth, vh: innerHeight, appH: document.querySelector('.app').getBoundingClientRect().height
}));
console.log(JSON.stringify(info), '\nerrors:', errs.slice(0,8));
await page.screenshot({path:'test/smoke.png'});
await b.close();
