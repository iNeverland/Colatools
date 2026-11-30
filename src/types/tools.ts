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
  PenTool,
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
  | 'signature-generator'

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
  'text-[#0891B2] bg-[#0891B2]/[0.08] ring-1 ring-[#0891B2]/20 dark:text-[#22D3EE] dark:bg-[#22D3EE]/[0.10] dark:ring-[#22D3EE]/20'

const MONOCHROME_THEME: ToolTheme = {
  paneFocused:
    'border-neutral-300 ring-1 ring-[#0891B2]/25 dark:border-white/[0.20] dark:ring-[#22D3EE]/25',
  dropHoveredEmpty:
    'border-2 border-[#0891B2] bg-[#0891B2]/[0.04] ring-2 ring-[#0891B2]/15 dark:border-[#22D3EE] dark:bg-[#22D3EE]/[0.05] dark:ring-[#22D3EE]/20',
  dropHoveredOccupied:
    'border-2 border-[#0891B2] ring-2 ring-[#0891B2]/15 dark:border-[#22D3EE] dark:ring-[#22D3EE]/20',
  dropTargetEmpty:
    'border border-dashed border-neutral-400 bg-neutral-900/[0.02] dark:border-white/25 dark:bg-white/[0.02]',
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
  {
    id: 'signature-generator',
    name: '签名生成器',
    icon: PenTool,
    accentClass: MONOCHROME_ACCENT_CLASS,
    theme: MONOCHROME_THEME,
    keywords: [
      '签名生成器',
      '签名',
      '手写签名',
      '电子签名',
      'signature',
      'sign',
      'qianming',
    ],
  },
]
