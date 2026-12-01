import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const b = await chromium.launch();
for (const [name,url] of [['original','file:///home/claude/proj2/src/index.html'],['v3','file:///home/claude/proj2/dist/index.html']]) {
  const ctx=await b.newContext({viewport:{width:393,height:852},colorScheme:'light'}); const p=await ctx.newPage();
  await p.route(/^https?:\/\//,r=>r.abort()); await p.goto(url); await p.waitForTimeout(900);
  const r=await p.evaluate(()=>{ const out={}; out.fn=String(setThemeMode).slice(0,200); setThemeMode('dark'); out.after=document.documentElement.getAttribute('data-theme'); out.ls=localStorage.getItem('studyhub_theme_mode'); return out; });
  console.log(name, JSON.stringify(r));
  await ctx.close();
}
await b.close();
