import type { LucideIcon } from 'lucide-react'
import {
  Languages,
  Calculator,
  Timer,
  Clapperboard,
  ImageDown,
  ArrowRightLeft,
  FileVideo,
  Repeat,
  Hourglass,
} from 'lucide-react'

export type ToolId =
  | 'translator'
  | 'calculator'
  | 'frames-to-ms'
  | 'lottie-preview'
  | 'image-compress'
  | 'image-convert'
  | 'video-compress'
  | 'video-convert'
  | 'life-timer'

export interface ToolTheme {
  paneFocused: string
  dropHoveredEmpty: string
  dropHoveredOccupied: string
  dropTargetEmpty: string
}

export interface ToolDefinition {
  id: ToolId
  name: string
  icon: LucideIcon
  accentClass: string
  theme: ToolTheme
  keywords: string[]
}

const MONOCHROME_ACCENT_CLASS =
  'text-[var(--ui-action-primary)] bg-[var(--ui-action-wash)] ring-1 ring-[var(--ui-action-focus)]/25 dark:text-[var(--ui-action-primary)] dark:bg-[var(--ui-action-wash)] dark:ring-[var(--ui-action-focus)]/25'

const MONOCHROME_THEME: ToolTheme = {
  paneFocused:
    'border-[var(--ui-action-focus)] ring-2 ring-[var(--ui-action-focus)] dark:border-[var(--ui-action-focus)] dark:ring-[var(--ui-action-focus)]',
  dropHoveredEmpty:
    'border-2 border-[var(--ui-action-primary)] bg-[var(--ui-action-wash)] ring-2 ring-[var(--ui-action-focus)]/40 dark:border-[var(--ui-action-primary)] dark:bg-[var(--ui-action-wash)] dark:ring-[var(--ui-action-focus)]/40',
  dropHoveredOccupied:
    'border-2 border-[var(--ui-action-primary)] ring-2 ring-[var(--ui-action-focus)]/40 dark:border-[var(--ui-action-primary)] dark:ring-[var(--ui-action-focus)]/40',
  dropTargetEmpty:
    'border border-dashed border-[var(--ui-border-control)] bg-neutral-900/[0.02] dark:border-white/25 dark:bg-white/[0.02]',
}

export const TOOLS: ToolDefinition[] = [
  {
    id: 'translator',
    name: '翻译',
    icon: Languages,
    accentClass: MONOCHROME_ACCENT_CLASS,
    theme: MONOCHROME_THEME,
    keywords: ['翻译', '语言', '词典', '中英', '日语', '英语', 'fanyi', 'translator', 'translate'],
  },
  {
    id: 'calculator',
    name: '计算器',
    icon: Calculator,
    accentClass: MONOCHROME_ACCENT_CLASS,
    theme: MONOCHROME_THEME,
    keywords: ['计算器', '计算', '数学', '科学', '算式', 'jisuanqi', 'calculator', 'calc', 'math'],
  },
  {
    id: 'frames-to-ms',
    name: '帧转毫秒',
    icon: Timer,
    accentClass: MONOCHROME_ACCENT_CLASS,
    theme: MONOCHROME_THEME,
    keywords: [
      '帧数',
      '毫秒',
      '帧转毫秒',
      '帧率',
      '帧时间',
      '视频',
      '动画',
      'ms',
      'fps',
      'frame',
      'frames',
      'zhen',
    ],
  },
  {
    id: 'lottie-preview',
    name: 'Lottie 预览',
    icon: Clapperboard,
    accentClass: MONOCHROME_ACCENT_CLASS,
    theme: MONOCHROME_THEME,
    keywords: [
      'lottie',
      'dotlottie',
      'lottiefiles',
      '动画',
      '预览',
      '动效',
      'json',
      'animation',
      'preview',
      'player',
    ],
  },
  {
    id: 'image-compress',
    name: '图片压缩',
    icon: ImageDown,
    accentClass: MONOCHROME_ACCENT_CLASS,
    theme: MONOCHROME_THEME,
    keywords: [
      '图片压缩',
      '压缩',
      '图片',
      'tinypng',
      'tinify',
      'png',
      'jpg',
      'jpeg',
      'webp',
      'avif',
      'image',
      'compress',
      'optimize',
      'yasuo',
      'tupian',
    ],
  },
  {
    id: 'image-convert',
    name: '图片转换',
    icon: ArrowRightLeft,
    accentClass: MONOCHROME_ACCENT_CLASS,
    theme: MONOCHROME_THEME,
    keywords: [
      '图片转换',
      '格式转换',
      '转换',
      '转格式',
      'tinypng',
      'tinify',
      'png',
      'jpg',
      'jpeg',
      'webp',
      'avif',
      'jxl',
      'convert',
      'format',
      'zhuanhuan',
    ],
  },
  {
    id: 'video-compress',
    name: '视频压缩',
    icon: FileVideo,
    accentClass: MONOCHROME_ACCENT_CLASS,
    theme: MONOCHROME_THEME,
    keywords: [
      '视频压缩',
      '压缩视频',
      '视频',
      'ffmpeg',
      'mp4',
      'mov',
      'mkv',
      'webm',
      'video',
      'compress',
      'shipin',
      'yasuo',
    ],
  },
  {
    id: 'video-convert',
    name: '视频转换',
    icon: Repeat,
    accentClass: MONOCHROME_ACCENT_CLASS,
    theme: MONOCHROME_THEME,
    keywords: [
      '视频转换',
      '格式转换',
      '转格式',
      '视频',
      'ffmpeg',
      'mp4',
      'mov',
      'mkv',
      'webm',
      'gif',
      'mp3',
      'video',
      'convert',
      'zhuanhuan',
    ],
  },
  {
    id: 'life-timer',
    name: '生活计时器',
    icon: Hourglass,
    accentClass: MONOCHROME_ACCENT_CLASS,
    theme: MONOCHROME_THEME,
    keywords: [
      '生活计时器',
      '计时器',
      '作息',
      '日程',
      '打工人',
      '起床',
      '上班',
      '下班',
      '睡觉',
      'supermatafly',
      'life',
      'timer',
      'workday',
      'shenghuo',
    ],
  },
]
