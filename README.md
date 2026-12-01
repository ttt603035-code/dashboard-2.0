# Study Hub — iOS 封装 + 新导航 + 强调色（v3）

## 本次改了什么
1. 底部四个图标改为 Lucide 图标（house / book-open / clipboard-check / calendar），默认深色，选中为强调色。
2. 手机端顶部：标题+搜索同一行，Sync / Refresh / Today / Study Suggest 收进 ⋯ 菜单（沿用原按钮和原函数）。
   iPad/桌面：完全不变。
3. 设置 > Appearance 新增「强调色」6 个色块，存到新键 studyhub_accent_color。
4. IPA：新增 @capacitor/keyboard（软键盘）。

## 如果你已经装了上一版（v3）：只需更新这 2 个文件（update-files-lucide.zip）
src/shell/nav-shell.css、src/shell/nav-shell.js

## 如果你还停在 v2：更新这 5 个文件（update-files-v3.zip）
src/shell/nav-shell.css、src/shell/nav-shell.js、scripts/apply-shell.mjs、package.json、capacitor.config.json
src/index.html 不用动（原文件一字未改，新功能在构建时注入）。

## 重新编译
Actions → Build iOS IPA (unsigned) → Run workflow → 下载 IPA → 全能签重新签名。
Bundle ID 不变、覆盖安装，数据保留。

## Safari 主屏幕版
index-safari-web.html（已含全部改动）。先删旧图标再重新添加。
