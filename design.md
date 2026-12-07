# Cola tools 设计风格与界面规范

> 基于 **v0.2.9** 的界面实现整理。Cola tools 是一个包含 10 个工具的桌面工具集合，前端使用 React 19 + Tailwind v4 + HeroUI v3，外壳为 Tauri 2。本文描述的是**当前代码实际呈现的视觉语言**，而不是另行设想的一套设计稿。

## 1. 设计定位

Cola tools 接近一款轻量的原生桌面工作台，而不是营销型网页。整体气质温和、克制且精确：结构像开发工具，品牌图标与暖棕色操作强调共同提供亲和感。

- **工具优先**：界面结构为「导航 + 当前工具」，工具内容占据绝大部分视觉重量。
- **低干扰**：大面积使用暖白、炭灰与暖灰阶；暖棕色只承担强调、焦点、进度和主操作，不铺满界面。
- **高密度但有秩序**：11–13.5px 的小字号、24–36px 的紧凑控件、12px 圆角卡片，靠边框和表面明度差分组。
- **多形态共存**：宽侧栏、折叠侧栏、移动抽屉、单栏、双栏、四格，以及 Tauri 无边框窗口和悬浮胶囊，都共用一套视觉规则。
- **容器自适应**：工具内部主要使用 CSS 容器查询（`@container`），按窗格宽度重排，而不是按浏览器视口断点。

设计关键词：**暖中性、紧凑、克制、局部暖棕强调、卡片化、状态可见**。

一句话概括：**用暖中性色界面承载内容，用暖棕色标示当前位置和可执行操作；结构紧凑、边界清楚，Logo 保留轻松的玩具感。**

## 2. 页面骨架

```
┌────────────────────┬──────────────────────────────────────────────┐
│ Sidebar            │ Header（52px，半透明 + 背景模糊）             │
│ 默认 260px         ├──────────────────────────────────────────────┤
│ 200–420px 可调     │ Workspace                                    │
│ 折叠 60 / 68px     │  single：16–20px 内边距，内容最大 1024px      │
│                    │  split-2：两列，12px 间距                     │
│                    │  grid-4：2×2，10px 间距                       │
└────────────────────┴──────────────────────────────────────────────┘
```

| 区域 | 尺寸 / 规则 | 作用 |
| --- | --- | --- |
| 侧边栏 | 默认 260px；可拖拽约 200–420px（受窗口宽度限制）；折叠 60px（macOS 红绿灯时为 68px） | 品牌、搜索、置顶/工具列表、主题、版本更新 |
| 顶部栏 | 52px 高，左右 20px 内边距，底部 1px 分隔 | 当前工具图标与名称、布局切换、窗口控件 |
| 工作区 | 单栏 `p-4 sm:p-5`；双栏 `p-3` + `gap-3`；四格 `p-2.5 sm:p-3` + `gap-2.5` | 承载一个或多个工具窗格 |
| 工具窗格 | 12px 圆角卡片；多窗格时每格有 32px 标题条 | 单窗格内容 / 双栏与四格的分区容器 |
| 移动抽屉 | 侧栏 + 半透明遮罩（黑 35%，深色 65%） | 小于 768px 时的导航替代方案 |

单栏内容不是铺满全宽，而是居中限制在 `max-w-5xl`（1024px）；双栏和四格则尽量利用全部可用面积。窗口默认 **1120×740**，最小 **720×540**。

## 3. 色彩系统

### 3.1 品牌与强调色

App 图标（[public/app-logo.png](public/app-logo.png)）以奶油色和焦糖橙为主。界面使用与品牌协调的暖棕色作为操作强调色，并以暖灰色构建表面、文字与边框。

| 角色 | 浅色 | 深色 | 说明 |
| --- | --- | --- | --- |
| 操作主色 `--ui-action-primary` | `#895432` | `#DAB392` | 主操作、选中图标与进度等强调元素 |
| 操作悬停 `--ui-action-hover` | `#784924` | `#EAD1BA` | 主操作 hover 状态 |
| 焦点 `--ui-action-focus` | `#9A6445` | `#C6A185` | 键盘焦点环、窗格焦点边框 |
| 操作表面 `--ui-action-surface` | `#F5E8DC` | `#4B3D32` | 主操作的柔和底色、HeroUI `--accent` |
| 操作按下 `--ui-action-pressed` | `#F0DDCB` | `#584638` | 按压状态底色 |
| 操作浅染 `--ui-action-wash` | `#F8EEE4` | `#35302C` | 选中项、拖放反馈等低强调背景 |
| 操作表面前景 `--ui-action-on-primary` | `#784924` | `#EAD1BA` | 操作表面上的前景内容 |
| 禁用操作 `--ui-action-disabled` | `#EFEDEA` | `#353430` | 禁用控件底色 |

完整颜色 token 定义在 [`src/index.css`](src/index.css)。Tailwind 的 `brand-clay` 映射到操作主色，`brand-coral` 映射到错误色；HeroUI 的 `--accent` 映射到操作表面，焦点映射到操作焦点色。

工具注册表（[`src/types/tools.ts`](src/types/tools.ts)）中的工具共用 `MONOCHROME_ACCENT_CLASS` 与窗格焦点/拖放主题，不按工具分配不同强调色；工具主要通过 Lucide 图标和名称区分。

### 3.2 中性表面层级

浅色模式采用暖白背景、白色卡片与低对比暖灰边框；深色模式使用炭灰底色和相邻明度的表面，通过明度与边框区分层级。

| 层级 | 浅色 | 深色 | 典型位置 |
| --- | --- | --- | --- |
| 页面底 `--ui-background` | `#F8F8F6` | `#1D1D1C` | 根容器、工作区 |
| 侧栏 `--ui-sidebar` | `#F3F3F0` | `#222220` | 侧边栏、窗格导航 |
| 卡片 `--ui-surface-card` | `#FFFFFF` | `#292927` | 工具窗格、卡片、弹窗 |
| 输出面 `--ui-surface-output` | `#FAFAF8` | `#252524` | 结果与输出区域 |
| 柔和表面 `--ui-surface-tinted` | `#F5F4F1` | `#302F2C` | 工具条、次级分区 |
| 选中表面 `--ui-surface-selected` | `#ECEBE7` | `#373632` | 选中项、悬停反馈 |

### 3.3 文字与边框

| 角色 | Token | 浅色 | 深色 |
| --- | --- | --- | --- |
| 主文字 | `--ui-text-primary` | `#292823` | `#F1EFEB` |
| 次级文字 | `--ui-text-secondary` | `#5B5852` | `#C1BDB5` |
| 占位文字 | `--ui-text-placeholder` | `#6D695F` | `#A9A49A` |
| 禁用文字 | `--ui-text-disabled` | `#706A60` | `#A29C91` |
| 柔和边框 | `--ui-border-subtle` | `#E3E1DC` | `#41403C` |
| 控件边框 | `--ui-border-control` | `#89847B` | `#807C75` |
| 焦点边框 | `--ui-action-focus` | `#9A6445` | `#C6A185` |

### 3.4 语义色

| 语义 | 文字 / 图标色 | 背景色 | 用途 |
| --- | --- | --- | --- |
| 成功 | `--ui-status-success`: `#5B5852` / `#C1BDB5` | `--ui-state-bg-success`: `#F5F4F1` / `#302F2C` | 完成与成功状态，保持中性表达 |
| 警告 | `--ui-status-warning`: `#765522` / `#E0CA9F` | `--ui-state-bg-warning`: `#FAF5EA` / `#363128` | 配置提醒、需要注意的状态 |
| 错误 | `--ui-status-error`: `#8B493B` / `#E4B4A8` | `--ui-state-bg-error`: `#FBF1EE` / `#382D29` | 错误文本与失败状态 |
| 信息 | `--ui-status-info`: `#5B5852` / `#C1BDB5` | `--ui-state-bg-info`: `#F5F4F1` / `#302F2C` | 一般说明与信息提示 |
| 关闭按钮悬停 | `rose-500` | `rose-500` | Windows/Linux 窗口关闭控件的危险操作反馈 |
| macOS 灯 | `#FF5F57` / `#FEBC2E` / `#28C840` | 同左 | 关闭 / 最小化 / 最大化 |

### 3.5 用色规则

1. 暖棕主色用于可操作或当前选中的元素，包括主操作、焦点、进度与拖放目标；避免用于长段正文。
2. 每个区域保持一个明确的主操作。次级操作使用中性色表面与文字层级表达，避免再造一套强调色。
3. 浅色模式用暖白表面和细暖灰边框建立层级；深色模式使用炭灰表面与边框明度，不依赖重阴影。
4. 成功与信息状态采用中性色；警告与错误使用对应语义色。语义色只表达状态，不作为装饰色。

## 4. 字体与排版

### 4.1 字体栈

- 全局使用系统无衬线栈，并优先覆盖中日韩：`system-ui / Segoe UI / PingFang SC / Hiragino Sans GB / Microsoft YaHei / Noto Sans SC`。
- 标题常用 `font-medium` / `font-semibold` + `tracking-tight`；分区标签用 11px、大写、`tracking-wider`。
- 数字大量使用 `font-mono` + `tabular-nums`，保证版本号、尺寸、进度、时间对齐。

> **实现注意**：`--font-mono` 当前与 `--font-sans` 定义为同一套系统字体，所以 `font-mono` 只是语义标记，并不会得到真正的等宽字形；数字对齐主要靠 `tabular-nums`。若未来需要真正的等宽数字，应单独配置 `--font-mono`。

### 4.2 字号层级

| 场景 | 字号 / 字重 | 典型用法 |
| --- | --- | --- |
| 应用名、顶栏标题 | 14px / 500–600，`tracking-tight` | 「Cola tools」、当前工具名 |
| 侧栏工具名 | 13.5px / 400–500 | 选中时 500 |
| 工具内标题 | 12–13.5px / 500–600 | 卡片头、弹窗标题 13.5–14px |
| 正文 / 输入 | 13.5–15px / 400 | 翻译正文 15px，紧凑模式 13.5px |
| 辅助 / 元信息 | 11–12px / 400 | 文件名、尺寸、状态、说明 |
| 微标签 | 10–10.5px / 500–600 | 格式徽标、帧号、额度 |
| 按钮 | 11.5–12px / 500 | 紧凑按钮 11–11.5px |
| 数字展示 | 16–36px / 600–700 | 计算器结果 32–36px，紧凑 21px |
| 版本号 | 11.5px / 400–500 | 侧栏底部，等宽语义 |

正文行高约 1.4–1.6；紧凑模式使用 `leading-snug`，阅读型文本使用 `leading-relaxed`。

### 4.3 图标

- 统一使用 `lucide-react` 线性图标，默认 `strokeWidth=2`。
- 常规控件 12–16px；空状态主图标 20px（放在 40px `--ui-action-wash` 底色方块中）；Logo 24px / 36px。
- 图标不单独承担复杂含义：图标按钮必须有 `aria-label`，需要时配 Tooltip。
- 窗口控件例外：Windows/Linux 使用 12–14px 线性图标；macOS 红绿灯使用平台原生红黄绿圆点，悬停才显示符号。

## 5. 形状、边框、阴影与间距

### 5.1 圆角

| 圆角 | 尺寸 | 用途 |
| --- | --- | --- |
| `rounded-xs` | 2px | 搜索命中标记内部 |
| `rounded-md` | 6px | 小按钮、小图标底座、标签 |
| `rounded-lg` | 8px | 输入框、常规按钮、工具行、图标按钮 |
| `rounded-xl` | 12px | 工具卡片、窗格、拖拽 ghost、空状态块 |
| `rounded-2xl` | 16px | 弹窗、大型模态框 |
| `rounded-full` | 9999px | 胶囊、状态 pill、色点、红绿灯 |

### 5.2 边框、阴影与层级

- 边框统一 1px；空状态和拖放区使用**虚线**，激活拖放时升级为 2px 实线 `--ui-action-primary`。
- 浅色卡片常用 `0 1px 2px rgba(0,0,0,0.03)`；按钮约 `0 1px 1px rgba(0,0,0,0.03)`。
- 深色卡片多数 `shadow-none`；仅拖拽 ghost 用 `shadow-xl`，弹窗用 `shadow-2xl`，悬浮 chip 用 `shadow-md`。
- 焦点环通常 1–2px `--ui-action-focus`；全局 `focus-visible` 使用 2px 焦点色描边 + 1px offset。
- 模糊只用于「浮在内容之上」的界面：顶栏与拖拽 ghost 用 `backdrop-blur-md`，模态遮罩用 `backdrop-blur-sm`，舞台角标用 `backdrop-blur-xs`。

### 5.3 间距与控件高度

- 以 4px 为基准。常用间距：4、6、8、10、12、14、16、20、24px。
- 控件高度：24px（`h-6`）、28px（`h-7`）、32px（`h-8`）、36px（`h-9`）、40px（`h-10`）。
- 顶栏 52px；侧栏底部 48px；多窗格标题条 32px。
- 卡片内边距：表单 14–24px；列表 6–10px；空状态 16–24px；工具条 8–14px。
- 全局滚动条 5px 宽，浅色 thumb 取主文字色 16% 混合，深色取主文字色 14% 混合；hover 改为操作主色 45% / 42% 混合。

## 6. 核心组件模式

### 6.1 侧边栏

- 背景使用 `--ui-sidebar`（浅色 `#F3F3F0`，深色 `#222220`），右侧使用 `--ui-border-subtle` 分隔；宽度变化 200ms `ease-out`。
- 顶部 52px 是品牌区：Logo 24px + 「Cola tools」14px semibold + 折叠按钮；macOS 下先放红绿灯。
- 搜索框 36px 高、8px 圆角，左侧放大镜，右侧 `⌘K` 提示；focus 使用 `--ui-action-focus` 焦点环。
- 工具行：28px 图标底座 + 13.5px 名称，`rounded-lg`，行高约 44px（28px 图标 + 上下各 8px）；选中行使用 `--ui-surface-selected` 与 `--ui-border-subtle`。
- 图标底座选中时使用 `--ui-action-wash` 底色和 `--ui-action-primary` 图标；未选中时使用低强调表面，图标采用中性色。
- 置顶按钮只在 hover / 键盘聚焦时出现；已置顶使用操作主色 Pin。
- 分区标题（「置顶」「工具」）仅在有置顶项时出现，11px 大写、`tracking-wider`、弱文字色。
- 底部 48px：左侧版本号（11.5px 等宽语义），右侧主题切换（深色显示太阳、浅色显示月亮）；有新版本时版本号和 6px 状态点使用操作主色。
- 折叠态只保留 36px 图标按钮，使用 `Tooltip` 右侧弹出名称；macOS 折叠宽度 68px，其他平台 60px。
- 右侧边缘有 8px 命中区的拖拽把手，hover 时出现 2px 指示线；支持双击恢复 260px，左右方向键 ±12px。

### 6.2 顶部栏

- 52px 高，背景为页面色的 85% + `backdrop-blur-md`，底部 1px 分隔线。
- 左侧：当前工具 28px 图标底座（`--ui-action-wash`）+ 14px 名称；多窗格时显示「窗格 2 · 计算器」。
- 右侧：布局切换 + 窗口控件。
- 布局切换是三段式 segmented control：外框 8px 圆角、`p-0.5`、外框使用 `--ui-border-subtle` 与 `--ui-surface-tinted`；每个 tab 24px 高、12px 文字；选中指示块使用卡片表面，不使用操作强调色。
- 窗口控件在 Windows/Linux 是 28px 方形按钮，关闭 hover 为玫红；macOS 使用左侧红黄绿圆点。

### 6.3 工具卡片外壳

大多数工具共享同一层外壳；生活计时器在此之上有自己的舞台处理。

- `rounded-xl`、1px `--ui-border-subtle` 边框、`--ui-surface-card` 表面、`overflow-hidden`、纵向 flex、`p-0`。
- 浅色卡片以白色表面和柔和边框浮起；深色卡片使用炭灰表面和细边框，不添加重阴影。
- **嵌入模式（多窗格）**：`embedded` 为 true 时通常去掉卡片背景、边框、圆角和阴影，由外层窗格提供容器；个别工具有自己的舞台底色，但不再重复卡片外壳。
- **紧凑模式（四格）**：`compact` 为 true 时缩小字号、内边距和控件高度；双栏是 `embedded` 但不 `compact`，四格同时 `embedded + compact`。

### 6.4 工具内工具条与状态条

- 工具条固定在卡片顶部：`border-b`、使用 `--ui-surface-tinted` 背景，`px-3.5 py-2`（紧凑 `px-3 py-1.5`）。
- 工具条内按钮通常 32px 高（`h-8`）、8px 圆角、12px medium；次级按钮 28px（`h-7`）、11.5px。
- 文件队列类工具在工具条下还有一条摘要条：`px-3.5 py-1.5`、11.5px、使用 `--ui-surface-tinted` 弱化底色，显示「已完成 / 总数」「处理中」「总大小 →」「节省比例」。
- 状态文本优先使用颜色 + 图标 + 文案三重表达；处理中用 Spinner / Loader，错误用 `--ui-status-error` 与 AlertCircle，完成状态使用中性的 `--ui-status-success`。

### 6.5 空状态与拖放

- 空状态是居中的虚线卡片：`max-w-sm`、`rounded-xl`、`border-dashed`、浅色使用 `--ui-surface-output`，深色使用低透明度表面。
- 内部结构：40px `--ui-action-wash` 图标底座（`rounded-lg` + ring）→ 13.5px medium 主文案 → 11.5px 弱化格式说明。
- hover 时边框变为 `--ui-action-focus`；部分空状态的图标底座会 `scale-105`，这是少数允许轻微缩放的场景。
- 文件拖入时覆盖一层 `inset-2` 的操作色虚线框：2px 虚线、低透明度 `--ui-action-primary` 背景、`backdrop-blur-[2px]`、上传图标 + 「松开…」。
- 窗格为空时显示 36px Logo + 12px「选择或拖入工具」；开始拖拽后改为拖拽工具的 36px 图标 + 工具名，悬停到该窗格时文案变为「松开打开「X」」。

### 6.6 列表 / 队列

- 队列用 `divide-y` 和 `--ui-border-subtle` 分隔行，行内 `px-2.5 py-2`，hover 时使用 `--ui-surface-tinted`。
- 左：36–44px 缩略图 / 文件图标底座；中：12.5px 文件名 + 10–11px 元信息；右：操作按钮 + 移除 X。
- 元信息使用 10.5–11px：格式徽标、尺寸、`原大小 → 新大小`、中性色节省比例。
- 操作层级：重试/开始处理使用操作主色按钮；下载/保存用反色按钮；预览用 ghost；移除只用图标，不与主操作争夺注意力。
- 行内进度条只有 1px 高，使用 `--ui-action-primary` 填充；处理中才出现。

### 6.7 分段控件（Tabs）

界面里有两种语义不同的分段控件，新增界面时不要混用：

1. **中性指示块**：用于「视图 / 布局 / 角度单位」这类无品牌含义的切换。选中项使用卡片表面，外框使用 `--ui-border-subtle`。
2. **强调指示块**：用于「模式 / 格式 / 画质」这类会改变结果的选择。选中项使用 `--ui-action-surface` 或 `--ui-action-wash`，文字使用对应的 `--ui-action-on-primary` 与主文字 token；外框使用 `--ui-border-subtle`。

尺寸约定：小分段 20–24px 高、11px 文字；常规 28–32px 高、11.5–12px 文字；外框 8–12px 圆角，内部 tab 6–8px 圆角。

### 6.8 按钮层级

| 层级 | 视觉 | 用途 |
| --- | --- | --- |
| 主操作 | 使用操作主色与对应前景色；8px 圆角；28–32px 高 | 添加、开始压缩/转换、导出、验证 |
| 次级强操作 | 使用中性高对比表面与主文字色 | 下载、保存、计算器等号 |
| 次级操作 | 透明或白底 + 1px 边框 | 预览、重压、调整音乐 |
| ghost / 图标 | 无底色，hover 出现浅色 surface | 展开、关闭、复制、朗读、清空 |
| 危险 | 不单独使用实心红按钮；错误多以内联文本/横幅表达 | 移除、失败提示 |

按钮文字通常 11.5–12px medium；图标 3–3.5（12–14px）；圆角 6–8px；同一行最多一个暖棕色主按钮。

### 6.9 输入框

- 常规高度 28–32px；搜索框 36px；大输入 36–40px。
- 8px 圆角；浅色白底 + `--ui-border-control` 边框；深色使用 `--ui-surface-card` + `--ui-border-control`。
- 文字 12–14.5px；占位符使用 `--ui-text-placeholder`。
- 左侧图标用绝对定位，`left-2.5`，输入框 `pl-8`。
- focus 时使用 `--ui-action-focus` 焦点环与边框（`focus-within:ring-1` / `focus:border`），不使用浏览器默认 outline。
- 翻译器正文输入是**无边框、无圆角**的透明 TextArea，直接铺在卡片内；这种「内容优先」的输入只在阅读/写作型工具中使用。

### 6.10 Chip、Alert、Progress

- Chip 高度 20–24px，10.5–11px 文字，`soft` / `secondary`；数字型 chip 用等宽语义 + `tabular-nums`。
- Alert 作为卡片内的通栏提示：无圆角、只保留上下边框、`px-3.5 py-2`，警告与危险状态分别使用 `--ui-state-bg-warning` 和 `--ui-state-bg-error`。
- 进度条 1–1.5px 高，使用 `--ui-action-primary` 填充；百分比用 11px 等宽语义；按钮内加载用 12–14px Spinner，不改变按钮尺寸。

### 6.11 弹窗

- 遮罩：`fixed inset-0 z-50 bg-black/60–75` + `backdrop-blur-xs/sm`；预览/对比类弹窗点击遮罩关闭，设置/导出类弹窗以 Esc 和关闭按钮为主。
- 面板：`rounded-2xl`、`--ui-surface-card` 表面、1px `--ui-border-subtle` 边框、`shadow-2xl`、`max-h-[88vh]`。
- 宽度：设置类 `max-w-lg`；预览/对比类 `max-w-4xl`；追踪编辑器 `max-w-5xl`。
- 结构：标题栏（px-4 py-3，13.5–14px semibold）→ 可滚动内容（p-4）→ 底部操作栏（px-4 py-3，使用 `--ui-surface-tinted`）。
- 支持 Esc 关闭；处理进行中时禁用关闭（或提供明确的取消任务入口）。

### 6.12 拖拽与窗格反馈

- 使用 Pointer Events，不是 HTML5 DnD；拖动超过 6px 才进入拖拽态。
- 跟随指针的是一个固定浮层：`rounded-xl`、`px-3 py-1.5`、使用卡片表面与半透明遮罩、`shadow-xl`、`backdrop-blur-md`，内含 24px 图标 + 13px 工具名。
- 侧栏排序：目标行上方/下方出现 2px `--ui-action-primary` 圆角指示线；只能在置顶组内或工具组内排序，不能跨组。
- 窗格放置：拖拽开始时，空窗格进入虚线待放状态；悬停目标使用 `--ui-action-primary` 2px 实线与浅色光晕；已占用窗格在悬停时显示操作色边框与 ring，未悬停则保持原样。
- 拖拽期间显示 `cursor: grabbing`，隐藏文本选择；`Escape`、`pointercancel`、窗口 blur 都会取消；拖拽结束后 120ms 内抑制点击，避免误打开工具。

### 6.13 窗口控件与拖拽区

- Windows/Linux：右侧自绘最小化 / 最大化 / 关闭，28px 方形按钮；关闭 hover 玫红；与布局切换之间有一条 1px 分隔线。
- macOS：左侧红黄绿 12px 圆点，悬停整组才显示内部符号；展开侧栏时出现在侧栏顶部，窄屏时出现在顶栏左侧。
- 顶栏和侧栏顶部标记 `data-tauri-drag-region`，并绑定 `handleWindowDragMouseDown`；双击拖拽区切换最大化；按钮、输入框、链接等交互元素不触发窗口拖动。

## 7. 工具布局范式

新增工具时，先选一种布局范式，再复用对应组件模式：

| 范式 | 代表工具 | 结构 | 关键点 |
| --- | --- | --- | --- |
| 表单型 | 帧转毫秒 | 标签 + 预设 + 输入 + 结果 | 单栏居中 `max-w-lg`；结果用 16px semibold + 等宽数字；复制按钮悬浮在结果框内 |
| 双栏工作台 | 翻译、计算器 | 顶部语言/模式条 + 左右双栏 | 翻译用 2 栏输入/输出 + 底部历史；计算器用 8/4 栅格（主键盘 + 历史带）；容器宽度不足时上下堆叠 |
| 媒体队列 | 图片压缩 / 转换、视频压缩 / 转换 | 工具条 + 摘要条 + 队列 + 空状态 + 预览弹窗 | 批量任务状态必须逐行可见；图片支持拖入、粘贴（⌘V / Ctrl+V）、添加，视频支持拖入/添加，同一类工具入口保持一致 |
| 画布 / 编辑器 | Lottie 预览 | 顶部工具栏 + 舞台 + 检视器 / 播放控制 | 舞台可深色、可棋盘格；选中用操作色 ring + 控制点；参数面板按分组或标签组织 |
| 时间 / 胶囊 | 生活计时器 | 居中 `max-w-3xl` + 胶囊状态 + WebGL 时间轨道 + 里程碑 pill | 唯一允许明显渐变、bevel、发光点的工具；支持悬浮置顶胶囊 |

### 7.1 代表工具的布局细节

- **翻译**：语言选择器在卡片头（28px 高），中间互换按钮，正文双栏在宽容器下左右分栏、窄容器下上下分栏（`@xl`）；输出栏使用 `--ui-surface-output`；历史卡固定 172px（嵌入 144px，紧凑 76px）。
- **计算器**：单栏时 12 列栅格，主键盘区占 8/12、历史区占 4/12；按键以卡片表面、柔和表面和文字层级区分数字、运算符与功能键，等号使用高对比操作表面；表达式 18px，结果 32–36px，紧凑结果 21px。
- **图片 / 视频队列**：工具条左侧是操作主色「添加」按钮，右侧是 Key / FFmpeg 配置与清空；摘要条显示完成数与节省比例；列表行 hover 才强调；对比/预览用大模态。
- **生活计时器**：内容居中，顶部是圆角状态 pill + 模式切换 + 悬浮按钮；中部是带金属倒角的胶囊外壳，内部是深色 WebGL 时间轨道；底部是 5 个时间里程碑 pill。悬浮胶囊模式把窗口缩到 560×171（最小 320×102），透明、无阴影、置顶、不可缩放，退出时恢复原尺寸并居中。

## 8. 交互与状态

### 8.1 状态表

| 状态 | 视觉 |
| --- | --- |
| hover | 背景加深/变浅一档，或边框提亮；文字向主文字色靠拢 |
| focus-visible | 2px `--ui-action-focus` outline + 1px offset；自定义控件使用焦点色 ring |
| selected | 侧栏使用 `--ui-surface-selected`；工具卡片与分段控件按语义使用操作色或卡片表面 |
| active pane | 使用操作焦点色边框与 ring；空窗格使用低强度操作色提示 |
| disabled | 整体约 35%–70% 透明度；不改变布局尺寸 |
| loading | Spinner / Loader + 文案；按钮保持原尺寸；进度条 1–1.5px |
| error | `--ui-status-error` 文字 + AlertCircle；横幅用 alert 组件；不遮挡主操作 |
| empty | 虚线卡片 + 图标 + 一句主文案 + 一行格式/操作提示 |
| drag | 浮层跟随指针；目标窗格/插入线使用操作主色；取消无副作用 |

### 8.2 键盘

- `Ctrl/Cmd + K`：聚焦侧栏搜索；折叠时先展开再聚焦。
- 搜索结果：`↑` / `↓` 循环选择，`Enter` 打开，`Esc` 清空；无结果时可一键重置。
- 计算器：数字、运算符、`Enter` / `=`、`Backspace`、`Esc` 清空；仅在聚焦窗格时生效。
- 弹窗：`Esc` 关闭；处理中禁用。
- 侧栏宽度：拖拽把手聚焦后 `←` / `→` 每次 12px。

### 8.3 动效

- 颜色/背景/边框：150ms；宽度/高度：200ms `ease-out`；拖拽 ghost 用 `translate3d` + `will-change-transform`。
- 动效只服务于状态变化，不做页面级转场、不做大幅位移。
- 允许的轻微缩放：空状态图标 hover `scale-105`，拖放图标 `scale-110`。
- 更新检查/安装使用 `animate-pulse`；加载使用 Spinner / `animate-spin`。
- 当前未显式处理 `prefers-reduced-motion`；新增动效时应考虑为减少动态效果的用户降级。

### 8.4 可访问性

- 图标按钮普遍提供中文 `aria-label`；Tooltip 作为补充，不替代标签。
- 侧栏拖拽把手使用 `role="separator"` + `aria-valuemin/max/now`；生活计时器轨道使用 `role="slider"`；开关使用 `role="switch"` + `aria-checked`。
- 分段控件使用 `aria-label` 描述组，tab 使用 `data-selected` 状态；布局切换的 tab 有文字标签。
- 焦点必须在浅色和深色下都清晰可见；当前统一使用 `--ui-action-focus`。
- 正文可选中区域（如翻译结果）显式加 `.select-text`，其余界面默认禁止选择。

## 9. 响应式与窗口形态

### 9.1 视口断点

- `md`（768px）是侧栏形态的分界：以上常驻，以下变为抽屉。
- 单栏工作区在窄屏保持单列；双栏和四格在 `md` 以下堆叠，并给最小高度（双栏 500px、四格 660px）保证可用。
- 移动抽屉：全屏固定层 + 黑色半透明遮罩 + 左侧侧栏 + 右上角 32px 关闭按钮。

### 9.2 容器查询

工具内部不依赖视口断点，而是 `@container`：

- 翻译：`@xl` 以上左右分栏，以下上下分栏。
- 计算器：`@md` 以上 12 列（主键盘 + 历史），以下单列。

这意味着新增工具必须在**单栏、双栏半宽、四格四分之一宽**三种容器宽度下检查，而不是只检查桌面窗口。

### 9.3 Tauri 窗口形态

- 窗口无边框、透明、`decorations: false`，默认 1120×740，最小 720×540。
- 非最大化时根容器加 `rounded-xl` + 1px 边框；最大化时去掉圆角与边框。
- `html.tauri-rounded` 与 `html.capsule-mini` 会把根背景强制透明；修改根背景、圆角、阴影前必须先检查这两个类，否则会破坏透明窗口效果。
- 悬浮胶囊：560×171，最小 320×102；`alwaysOnTop`、关闭阴影、不可缩放；内容区可拖动窗口，悬停右上角显示退出按钮，边缘有自定义八向缩放；退出时恢复之前的宽高、居中，并恢复最大化状态。
- `dragDropEnabled: false` 是刻意关闭的，因为拖拽由 Pointer Events 自行实现；不要为了「方便」改回 HTML5 DnD。

## 10. 主题与实现约定

- 默认主题为 **dark**；`index.html` 在 React 首帧前读取 `prism-tools-theme`，给 `<html>` 加 `dark` class 和 `data-theme`，避免闪白。
- 主题由根元素 class 驱动，使用 `@custom-variant dark (&:where(.dark, .dark *))`，不是 `prefers-color-scheme`。
- 主题、工具顺序、置顶、侧栏宽度分别持久化在 `prism-tools-*` 前缀的 localStorage key 中；跨组件同步通过 [`src/utils/storage.ts`](src/utils/storage.ts) 的自定义事件完成。
- 全局 token 在 [`src/index.css`](src/index.css) 的 `@theme` 与 `@layer base`；全局元素样式必须放在 `@layer base`，否则会覆盖 Tailwind 工具类。
- Tailwind v4 通过 `@tailwindcss/vite` 接入，没有 `tailwind.config.*` 或 PostCSS 配置；主题 token 直接写在 CSS 中。
- `html / body / #root` 固定 `overflow: hidden`，滚动交给内部容器；不要引入页面级滚动。
- 全局 `user-select: none`；输入框、TextArea、`contenteditable` 和 `.select-text` 恢复可选。
- HeroUI 负责按钮、Tabs、Tooltip、Alert、Card、Chip、Input、SearchField、Select、TextArea、Spinner、ProgressBar 等交互语义；视觉大多由 Tailwind 类覆盖。

### 10.1 当前实现的已知差异

以下不是「设计规则」，而是维护时需要知道的事实：

1. **颜色基础由语义 token 统一管理**：`--ui-*` token 在 `src/index.css` 定义，Tailwind 的 `brand-clay` / `brand-coral` 映射到操作主色 / 错误色。新增或调整界面时优先复用现有 token，避免再引入一套独立色值。
2. **`--font-mono` 与 `--font-sans` 相同**（见 4.1），`font-mono` 目前只是语义标记。
3. **Logo 与界面强调色相互呼应**：Logo 使用暖橙色，界面操作强调使用暖棕色；错误状态使用 `--ui-status-error`，成功与信息状态保持中性。
4. **深色表面层级已由 token 区分**：页面底、侧栏、卡片、输出、柔和表面与选中表面分别使用 `--ui-background`、`--ui-sidebar`、`--ui-surface-card`、`--ui-surface-output`、`--ui-surface-tinted` 和 `--ui-surface-selected`。新增表面应复用最接近的语义层级。
5. **小字号文字优先使用可读的文字 token**：占位说明使用 `--ui-text-placeholder`，次级信息使用 `--ui-text-secondary`；操作主色留给图标、短标签和交互状态，避免单独承载长句或关键说明。

## 11. 新增界面检查清单

**视觉**

- [ ] 主结构仍由暖中性表面承担，暖棕操作色只用于强调、焦点与主操作。
- [ ] 卡片 12px 圆角、控件 6–8px 圆角；不要新增大面积的其他圆角。
- [ ] 深色模式靠边框和明度分层，没有堆叠重阴影。
- [ ] 常规界面文字落在 10–15px 的既有层级内；数字使用 `tabular-nums`。
- [ ] 空状态、错误、加载、禁用四种状态都有明确视觉。

**布局**

- [ ] 单栏、双栏半宽、四格四分之一宽都能用（优先容器查询）。
- [ ] 长内容在内部滚动，不依赖页面滚动。
- [ ] 工具接受 `compact` / `embedded`，多窗格时不重复画卡片外壳。
- [ ] 窄屏下侧栏变为抽屉，双栏/四格正确堆叠。

**交互**

- [ ] 图标按钮有 `aria-label`，必要时有 Tooltip。
- [ ] 焦点在浅色/深色下都清晰；键盘可完成主要操作。
- [ ] 拖拽有 ghost、目标高亮、取消路径，且不会误触点击。
- [ ] 处理中按钮不禁用整个界面；错误不遮挡重试入口。

**实现**

- [ ] 全局样式写在 `@layer base`。
- [ ] 不破坏 `html.tauri-rounded` / `html.capsule-mini` 的透明背景。
- [ ] 新窗口/插件 API 已加入 Tauri capabilities。
- [ ] 新增媒体/网络能力同时实现 Tauri `invoke` 与浏览器 `/__api/*` 两条通道。

## 12. 代码位置

- 主布局、窗格、主题、拖拽与胶囊：[`src/App.tsx`](src/App.tsx)
- 侧边栏、搜索、置顶、宽度调整、版本入口：[`src/components/Sidebar.tsx`](src/components/Sidebar.tsx)
- 主题 token、全局 base 样式、滚动条：[`src/index.css`](src/index.css)
- 工具注册表（id / 名称 / 图标 / 关键词 / 强调样式）：[`src/types/tools.ts`](src/types/tools.ts)
- 窗口控件与 macOS 红绿灯：[`src/components/WindowControls.tsx`](src/components/WindowControls.tsx)
- 品牌 Logo 组件：[`src/components/AppLogo.tsx`](src/components/AppLogo.tsx)
- 工具实现：[`src/components/tools/`](src/components/tools/)
- Tauri 窗口与打包配置：[`src-tauri/tauri.conf.json`](src-tauri/tauri.conf.json)
- HTML 壳与首帧主题脚本：[`index.html`](index.html)
