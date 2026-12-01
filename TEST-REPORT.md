# 测试报告 v3（UI 优化 + 强调色 + IPA 兼容）

## 实际跑过的测试：共 1035 项断言，全部通过
环境：Playwright + Chromium（无头）。安全区域用注入 --safe-* 变量模拟。

### 本次新增功能（450 项）
- 顶部（手机：iPhone 15 Pro / SE / Pro Max 竖屏，iPhone 两种尺寸横屏，浅色+深色）
  - 标题和搜索框在同一行，搜索在标题右侧；顺序：菜单｜标题｜搜索｜⋯；无横向溢出。
  - "Translation Journal / Weekly AI Planner / Study Resource" 等长标题下，搜索框仍 ≥96px，不挤压。
  - 顶部整条只占一行（状态栏以下 ≤60px）。
  - ⋯ 菜单：打开后 4 项都在屏幕内、每项 ≥40px 高、中心点真实可点击（防止被裁切/遮挡）。
  - 4 项分别调用原函数各 1 次：__manualSync / refreshDashboard / openTodayPanel / openStudySuggest（用替身函数计数）。
  - 点选项、点菜单外、按 Esc 都会关闭菜单。
  - 全局搜索输入后 appState.searchQuery 正常更新。
- iPad 10 竖屏/横屏、iPad Pro 12.9 横屏：与上一版逐项比对 .topbar / 标题 / 搜索框 / 四按钮的位置，全部一致（误差 <0.6px）；⋯ 隐藏；四按钮直接显示。
- 底部四个图标：使用 Lucide 原版图标（house、book-open、clipboard-check、calendar；ISC 许可），描边宽度、圆头端点/圆角连接、无填充、尺寸完全一致；未选中为深色（深色模式为白色）；选中色=当前强调色。
- 强调色：设置 > Appearance 出现 6 个色块（默认黑/蓝/紫/粉/绿/棕）；逐个点击立即生效，
  data-accent、localStorage（新键 studyhub_accent_color）、选中环标记、底部选中色同步更新；
  刷新后保留，且在 <head> 解析阶段（<body> 出现前）就已应用，不会闪回默认色；
  系统深色下自动换用更亮的变体；主要按钮文字对比度在 6 个颜色 × 浅/深色下均 ≥4.5:1。
  studyhub_theme_mode 与其他已有 localStorage 键未被改动。
- 旋转：竖屏↔横屏、手机↔平板尺寸切换后无溢出，.app 始终等于视口高度。
- 与上一版 HTML 比对：除注入的外壳外，原文件只多 2 行（强调色启动脚本、设置页色块入口）。

### 回归（585 项，全部通过）
四按钮导航、Practice/Planner/Study 子页、侧边栏项目清单改造前后一致、抽屉开关/遮罩/左滑/菜单项收起、
iPad 固定侧边栏与折叠、安全区域、背景色、localStorage 键未变。

### iOS 打包流水线
无外部网络请求、无 JS 报错（www 目录实测）。

## 只做了代码层面检查、没有实测
- 真实 iOS Safari / WKWebView（我只有 Chromium）：真实安全区数值、backdrop-filter 观感、状态栏文字颜色。
- 云端编译、.ipa 本身、全能签重新签名与安装。
- 软键盘：已加入 @capacitor/keyboard（resize: native）并在输入时隐藏底部栏，但真机键盘表现未测。
- 外部链接、文件导入导出、Supabase 同步：沿用上一版方案，本次未重新测。
- 触摸手势手感（左滑关闭用派发的触摸事件模拟）。

## 发现的原版问题（未改动）
设置里强制选"Light / Dark"不会真正切换：Sync 的写入包装把 'dark' 存成 "\"dark\""（带引号），
而 getThemeMode() 不去引号，于是只有"跟随系统"生效。我在你最初上传的原文件上复现了这一点。
强调色只依赖系统/已有的 data-theme，所以不受影响。
