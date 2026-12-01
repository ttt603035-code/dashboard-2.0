import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const b = await chromium.launch();
const ctx = await b.newContext({ viewport:{width:393,height:852}, isMobile:true, hasTouch:true });
const p = await ctx.newPage(); const errs=[]; const reqs=[];
p.on('pageerror',e=>errs.push(e.message));
p.on('request',r=>{ if(/^https?:/.test(r.url())) reqs.push(r.url()); });
await p.route(/^https?:\/\//, r=>r.abort());
await p.goto('file:///home/claude/proj2/www/index.html'); await p.waitForTimeout(1200);
const info = await p.evaluate(()=>({ nav:!!document.getElementById('lgNav'), tabs:document.querySelectorAll('.lg-tab').length,
  shellScripts:[...document.scripts].filter(s=>/native-shim/.test(s.src)).length, cf:document.documentElement.innerHTML.includes('cloudflareinsights'),
  vp:document.querySelector('meta[name=viewport]').content,
  metas:[...document.querySelectorAll('meta[name^="apple-mobile"],meta[name="mobile-web-app-capable"]')].map(m=>m.name+'='+m.content) }));
console.log(JSON.stringify(info,null,1)); console.log('external requests attempted:', reqs); console.log('page errors:', errs);
await b.close();
