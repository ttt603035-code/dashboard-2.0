import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const b = await chromium.launch();
for (const [name,url] of [['orig','file:///home/claude/proj2/src/index.html'],['shell','file:///home/claude/proj2/dist/index.html']]) {
  const ctx = await b.newContext({ viewport:{width:1180,height:820}, colorScheme:'light' });
  const p = await ctx.newPage(); await p.route(/^https?:\/\//, r=>r.abort());
  await p.goto(url); await p.waitForTimeout(1200);
  await p.evaluate(()=>switchStudyResource()); await p.waitForTimeout(400);
  await p.screenshot({ path:`test/edge-${name}.png`, clip:{x:1080,y:0,width:100,height:820} });
  const chips = name==='shell' ? await p.$$eval('#lgSubnav .lg-chip', e=>e.map(x=>x.textContent.trim())) : null;
  console.log(name, chips);
  await ctx.close();
}
await b.close();
