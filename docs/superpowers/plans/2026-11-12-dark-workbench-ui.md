# Dark Workbench UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 按用户选定的 B 暗色效果图完成 Windows/增强网页共享界面改版，保留全部既有转换能力和安全边界。

**Architecture:** 沿用静态 HTML、原生 JavaScript 和 Electron。将共享样式放入 `lib/workbench-ui.css`，界面导航/阶段/设置弹窗放入 `lib/workbench-ui.js`，让 `lib/conversion-workbench.js` 继续负责预检、字体、目录和真实预览。`index.html` 只重排界面、接入状态，不重写转换引擎。

**Tech Stack:** HTML/CSS/JavaScript、现有本地运行库、Playwright 1.65.0、Electron 45.3.0。

**Spec:** `docs/superpowers/specs/2026-11-12-dark-workbench-ui-design.md`

## Global Constraints

- 视觉基准是 `docs/superpowers/specs/assets/dark-workbench-concept.png`（1487×1058），不是 A 浅色图。
- 顶部三功能导航、左侧转换控制、右侧真实结果；移除原营销首屏和 WebGL 背景。
- 不增加 React、CDN、OCR、云服务、账户、批量转换和格式承诺；全局 Blob 接口保持兼容。
- 所有现有设置、字体、参考 PDF、安全保存和目录权限继续有效；网页不假装能访问任意本地路径。
- 不覆盖 master 的独立首页/Office 引擎，不 reset 用户改动，不提交已有删除的 PPTX 样本或调试产物。

## Review Focus

- 1366×768 小笔记本展开高级选项后仍能触达主操作，390×844 无横向溢出。
- 切换三个功能后再返回，已有文件、真实结果和预览不得变成空白或叠加重复工具条。
- 输出目录在主区和设置间同步；不支持目录授权的网页有可见说明。
- 转换中更换文件/取消/失败后，按钮、状态和预览不残留旧任务。
- 极长中文文件名、长目录、图片/Word/ZIP 非 PDF 结果不撑破布局、不伪造 PDF 预览。

---

## Files and interfaces

- `index.html`：共享应用壳、三个双栏功能面板、阶段事件接入；保留既有输入、格式和转换函数的 ID/接口。
- `lib/workbench-ui.css`：暗色 tokens、表单/按钮/警告/结果、双栏和手机布局；不再注入分散的暗色样式。
- `lib/workbench-ui.js`：`window.WorkbenchUI = {selectScreen(id), setStage(stage, id='cv'), openSettings(), closeSettings(), sync()}`。`id` 为 `cv|mg|im`；`stage` 为 `empty|ready|converting|completed|error|cancelled`。只管理界面，不处理文件字节或新增原生权限。
- 静态插槽：`qualitySettingsSlot`、`advancedSettingsSlot`、`outputDirectorySlot`、`directorySettingsSlot`、`preflightSlot`，由 ConversionWorkbench.init 填充。设置弹窗 ID 为 `appSettings`，入口为 `openSettings`。
- 结果容器保留 `res|resM|resI`；每个右栏有 `[data-preview-empty]` 空态。转换工作台在输出/预览变化后通知 `WorkbenchUI.sync()`，只在确实产生结果时隐藏空态。
- `lib/conversion-workbench.js`：保留公开方法；调整控件分组、目录同步和预览所有权，增加 `refreshPreview(host)` 供返回功能面板时激活已有结果。每个 host 记录自身 Blob/文件名；切页/换文件仍释放渲染任务和 URL。
- `tests/e2e/verify-ui.mjs`：新增 UI 行为与响应式回归；截图/临时脚本输出到系统临时目录，不提交。
- 更新受布局影响的现有 UI/桌面测试、package.json 命令及版本、desktop/main.cjs 背景色、README/发布记录；其他引擎代码不重构。

### Task 1: 暗色应用壳与无障碍导航

- [x] 写 `verify-ui.mjs` 的 shell 用例：三个命名 tab、设置入口、两个明确区域、没有 WebGL canvas；1487×1058 和 1366×768 的主按钮在视口内。
- [x] 运行 `node tests/e2e/verify-ui.mjs`，确认旧页面失败于缺少新应用壳/布局，而非浏览器启动错误。
- [x] 新建 CSS/UI 模块，重排 index.html；导航改为 WorkbenchUI 管理，保留三个输入与结果容器。主按钮在尚未选择格式时禁用且有明确状态。
- [x] 运行上述测试和 `npm test`；用原图与实际截图核对导航、两栏比例、字体、颜色、图标和 CTA。
- [x] 只提交应用壳与对应测试。

### Task 2: 设置分组、目录同步与真实预览

- [x] 增加失败用例：主区输出目录和设置同步；设置弹窗 Escape/焦点返回；字体/参考控件可达；非 PDF 输出不显示假 PDF；转换后右侧预览，切换功能后回来不空白/重复。
- [x] 运行 `node tests/e2e/verify-ui.mjs` 确认新增断言失败。
- [x] 改 ConversionWorkbench.init 使用静态插槽：画质、折叠高级设置、输出目录、全局目录弹窗。目录状态采用同一来源，状态提示在当前操作处可见。
- [x] 实现按 host 记录结果与 refreshPreview；保留一个活跃 PDF 渲染器，返回旧面板按 Blob 重建，不保留失效画布。不改变文件读写授权和同名另存策略。
- [x] 运行 `npm run test:workbench`、`npm run test:desktop` 及新增 UI 测试；仅因合理布局变化更新旧定位器，保留内容/安全断言。
- [x] 提交设置/预览及回归测试。

### Task 3: 转换状态与两个合并流程

- [ ] 增加失败用例：阶段指示、长中文文件名、条件模式在主操作前、转换中取消/换文件、PDF 合并和图片合并实际结果。
- [ ] 运行 UI 用例确认失败，再将现有 handle/go/show/rst 和两个合并流程接到 WorkbenchUI.setStage；错误/取消不能假报完成。
- [ ] 转换时冻结冲突控件；阶段/警告使用可访问状态。支持真实百分比的阶段才显示百分比。
- [ ] 运行 `npm run test:regressions`、UI 测试和两个合并流程；验证警告、手动保存、PDF 翻页与参考比较入口。
- [ ] 提交转换状态集成与对应测试。

### Task 4: 响应式与完整视觉核对

- [ ] 增加小屏断言：390×844 无溢出；高级设置长内容不会使桌面 CTA 丢失；长目录折行；键盘可操作格式、设置和翻页。
- [ ] 运行确认失败后完善 CSS、小窗口滚动边界与控件尺寸；保持暗色视觉基准，不用缩小到不可读来塞入内容。
- [ ] 对照原图与原生尺寸截图，记录至少六项匹配检查及必要的响应式/系统标题栏差异。核对所有首屏文案，没有虚构功能或数字。
- [ ] 运行 `npm run test:all`，所有转换质量、安全、媒体和 25/25/40 页压测仍通过；独立审查后修复发现的问题并重跑对应测试。
- [ ] 提交通过验收的界面、文档和运行库校验和。

### Task 5: Windows 与公开网页交付

- [ ] 版本更新为 1.2.0，保留 v1.1.0 资产；先构建便携包，再执行 `npm run test:packaged` 验证 app.asar 完整转换保存和便携 EXE 实际启动。
- [ ] 校验现有桌面快捷方式目标确属本项目后，改指向已验证的新 EXE；不替换用户其他快捷方式。
- [ ] 构建新的静态产物目录，保留 master 首页/vendor，只更新 /workbench/；在现有发布分支上正常追加提交，不 force、不覆盖独立源码。
- [ ] 新版资产上传后核对服务器 SHA-256；公网重新跑 UI/转换/翻页/手动下载。网站、软件和下载入口版本一致，记录未覆盖的真实文件风险。
- [ ] 更新 README、PR/发布记录并推送明确范围；不合并有冲突的 master，不提交用户文件、调试输出和本地目录设置。

## Self-review

已将设计中的三功能、字体/目录/参考比较、共享网页和 Windows、安全边界、响应式、完整状态与两种验收都映射到任务。五项 Review Focus 分别由 Task 1/4、Task 2、Task 2、Task 3、Task 3/4 的测试固定。界面方法、插槽 ID 和结果容器名称在各任务中一致。未引入新的转换引擎或外部依赖。
