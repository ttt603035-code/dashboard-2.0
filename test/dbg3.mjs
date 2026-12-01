import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const b = await chromium.launch(); const ctx=await b.newContext({viewport:{width:393,height:852},colorScheme:'light'}); const p=await ctx.newPage();
await p.route(/^https?:\/\//,r=>r.abort()); await p.goto('file:///home/claude/proj2/src/index.html'); await p.waitForTimeout(900);   // ORIGINAL upload, untouched
await p.evaluate(()=>openQuizSettings()); await p.waitForTimeout(500);
const btn=p.locator("button[onclick=\"setThemeMode('dark')\"]"); await btn.scrollIntoViewIfNeeded(); await btn.click(); await p.waitForTimeout(300);
console.log(JSON.stringify(await p.evaluate(()=>({dataTheme:document.documentElement.getAttribute('data-theme'), stored:localStorage.getItem('studyhub_theme_mode'), bg:getComputedStyle(document.body).backgroundColor}))));
await b.close();
