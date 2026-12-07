# Cola tools

工具合集桌面应用。前端 React 19 + Vite 8 + Tailwind v4，外壳 Tauri 2（Rust）。
同一份前端有两种运行形态：浏览器预览（Vite dev，默认 :8443），以及 Tauri 打包的 Windows / macOS 桌面端。

当前版本 **0.2.9**，需要同时改三处：`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`。

## 运行与构建

包管理器固定用 pnpm（`pnpm-lock.yaml`），Node 22（见 `.mise.toml`）。

| 命令 | 作用 |
|---|---|
| `pnpm dev` | 浏览器预览，`http://localhost:8443`（端口可用 `PORT` 覆盖，`strictPort` 不自动换端口） |
| `pnpm tauri dev` | 桌面端开发：先跑 `pnpm dev`，再由 Tauri 挂窗口加载 8443 |
| `pnpm build` | 前端构建到 `dist/` |
| `pnpm tauri build` | 打包安装包 |
| `pnpm format` | oxfmt 格式化 |

`.figma/make/` 下是 Figma Make 的 dev / build / deploy 脚本，跟 Tauri 无关，不要改动它来修业务问题。

## 目录结构

只列需要动的文件。顺着 import 走，别全仓库乱翻。

- `index.html` — HTML 壳；内联脚本先按 localStorage 里的主题给 `<html>` 加 `dark`，避免首帧闪白
- `src/main.tsx` — 挂载 `App`，导入 `index.css`
- `src/App.tsx`（约 970 行）— 布局与窗格中枢：`paneTools` 四槽位、`single / split-2 / grid-4` 切换、拖拽、主题、悬浮胶囊窗口
- `src/components/Sidebar.tsx` — 工具检索、置顶、拖拽排序、宽度调节、版本与更新入口
- `src/components/WindowControls.tsx` — 无边框窗口控件；`isTauriWindowAvailable()` 是运行时分流入口
- `src/components/tools/*.tsx` — 10 个工具组件
- `src/types/tools.ts` — **工具注册表**：`ToolId` 联合类型 + `TOOLS` 元数据（icon / accentClass / theme / keywords）
- `src/utils/` — 业务能力：`tinypng`、`videoCompress`、`lifeTimer*`、`networkBeijingTime`、`updater`、`storage`、`zip`
- `src/index.css` — Tailwind 入口 + 主题 token + 全局 base 样式
- `src-tauri/src/lib.rs` — 图片 / 时间 / 节假日命令
- `src-tauri/src/video.rs` — ffmpeg 探测安装、分片上传、压缩转换、保存到下载
- `vite.config.ts` — Figma 插件 + **dev 代理**（浏览器端的后端替身）
- `src-tauri/capabilities/default.json` — 窗口与插件权限白名单

`dist/`、`prism-target/` 是构建产物，已被 gitignore；`prism-target/` 是遗留的游离 cargo target，可安全删除。

## 双运行时约定（最重要的约束）

所有媒体与网络能力都写成两条通道，用 `isTauri()` / `isTauriWindowAvailable()` 分流：

- 桌面端：`invoke('<command>')` → `src-tauri/src/lib.rs` 或 `video.rs`
- 浏览器端：`fetch('/__api/...')` → `vite.config.ts` 里注册的 dev 代理

**新增这类能力时必须两条都写**，否则网页预览直接报错。现有命令：

```
tinypng_compress / tinypng_convert / tinypng_verify_key
video_check_ffmpeg / video_install_ffmpeg / video_upload_init / video_upload_chunk
video_compress_start / video_convert_start / video_save_to_downloads
video_reveal_file / video_read_output_chunk / video_cleanup_task
fetch_network_beijing_time / fetch_china_holidays
```

对应代理前缀：`/__api/tinypng/*`、`/__api/video/*`、`/__api/calendar/cn-holidays`、`/__api/time/beijing`。

## 新增一个工具

1. `src/types/tools.ts`：把 id 加进 `ToolId`，再往 `TOOLS` 加一条元数据（含中英文 `keywords`，侧边栏搜索依赖它）
2. `src/components/tools/XxxTool.tsx`：接受 `compact` / `embedded`（多窗格时），需要感知焦点的再加 `isActivePane`
3. `src/App.tsx`：在窗格分发链里加一个分支

注意：分发是一条 `toolId === 'xxx' ? <XxxTool/> : ...` 三元链，漏改 `App.tsx` 的症状是「侧边栏能点、窗格空白」。要重构成 `Record<ToolId, ComponentType>` 映射请单独提交。

## 窗格与持久化

- `paneTools` 是固定长度 4 的数组，`single / split-2 / grid-4` 只决定哪几个可见
- 拖拽用 Pointer Events + `document.elementsFromPoint` 命中检测 + 固定层拖影，**不是** HTML5 DnD；`tauri.conf.json` 的 `dragDropEnabled: false` 是为此有意关掉的
- localStorage key 统一 `prism-tools-` 前缀（主题、工具顺序、置顶、侧边栏宽度）。跨组件同步走 `storage` 模块的自定义 sync 事件，没有引入状态库
- 主题默认 dark，class 策略（`@custom-variant dark`），不是 media query

## 样式

Tailwind v4 经 `@tailwindcss/vite`，**没有** `tailwind.config.*` 和 PostCSS 配置。主题 token 写在 `src/index.css` 的 `@theme` 与 `@layer base`；交互组件用 HeroUI v3（`Button` / `Tabs` / `Tooltip` / `Alert` / `Card` / `Chip` / `Input`），图标用 lucide-react。

- 全局元素样式必须放 `@layer base { ... }`，否则会盖掉同元素上的工具类
- `html / body / #root` 固定 `overflow: hidden`，滚动交给内部容器
- 桌面端无边框 + 透明：`html.tauri-rounded`、`html.capsule-mini` 会把根背景强制透明，改窗口外观前先看这两条
- `user-select: none` 是全局默认，可选中的文本需显式加 `.select-text`
- `index.html` 里 `figma:head-start` / `figma:body-start` 注释被构建插件用作注入锚点，不要删

## Tauri 侧

- Rust edition 2024，`rust-version = 1.90`
- 新增窗口 / 插件 API 必须在 `src-tauri/capabilities/default.json` 加权限，否则运行时静默失败
- 自更新用 `tauri-plugin-updater`，endpoints 在 `tauri.conf.json`（Cloudflare Worker + GitHub Releases 的 `latest.json`），前端入口是 `src/utils/updater.ts`
- 发版：打 `v*` tag 触发 `.github/workflows/release.yml`，macOS（arm64 / x64，dmg + app）与 Windows（NSIS）并行
