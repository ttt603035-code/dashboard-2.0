import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const b = await chromium.launch(); const ctx=await b.newContext({viewport:{width:393,height:852},colorScheme:'light'}); const p=await ctx.newPage();
await p.route(/^https?:\/\//,r=>r.abort()); await p.goto('file:///home/claude/proj2/dist/index.html'); await p.waitForTimeout(900);
await p.evaluate(()=>lgSetAccent('purple'));
for (const mode of ['light','dark','system']) {
  await p.evaluate(m=>setThemeMode(m),mode); await p.waitForTimeout(200);
  console.log(mode, await p.evaluate(()=>({theme:document.documentElement.getAttribute('data-theme'), accent:document.documentElement.getAttribute('data-accent'),
    acPurple:getComputedStyle(document.documentElement).getPropertyValue('--ac-purple').trim(), acc:getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    inline:document.documentElement.getAttribute('style')})));
}
await b.close();
