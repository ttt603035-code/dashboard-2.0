import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const src = fs.readFileSync('src/shell/nav-shell.js','utf8');
const m = src.match(/var ICONS = \{([\s\S]*?)\n  \};/)[1];
const icons = eval('({'+m+'})');
const html = `<body style="margin:0;background:#fff;display:flex;gap:46px;padding:40px 60px;align-items:center;font:14px system-ui">
${Object.entries(icons).map(([k,v])=>`<div style="text-align:center">${v.replace('<svg','<svg style="width:96px;height:96px;fill:none;stroke:#000;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"')}<div>${k}</div></div>`).join('')}
<div style="width:2px;height:90px;background:#ddd"></div>
${Object.entries(icons).map(([k,v])=>`<div>${v.replace('<svg','<svg style="width:26px;height:26px;fill:none;stroke:#0A66D8;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"')}</div>`).join('')}
</body>`;
const b = await chromium.launch(); const p = await b.newPage({viewport:{width:1000,height:210},deviceScaleFactor:2});
await p.setContent(html); await p.screenshot({path:'test/icons.png'}); await b.close();
