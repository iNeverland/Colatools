import type { LucideIcon } from 'lucide-react'
import { Languages, Calculator, Timer } from 'lucide-react'

export type ToolId = 'translator' | 'calculator' | 'frames-to-ms'

export interface ToolTheme {
  paneFocused: string
  dropHoveredEmpty: string
  dropHoveredOccupied: string
  dropTargetEmpty: string
  pickerHover: string
  switcherActive: string
}

export interface ToolDefinition {
  id: ToolId
  name: string
  icon: LucideIcon
  accentClass: string
  theme: ToolTheme
  keywords: string[]
  shortcutHint: string
}

export const TOOLS: ToolDefinition[] = [
  {
    id: 'translator',
    name: '翻译',
    icon: Languages,
    accentClass:
      'text-[#155E75] bg-[#06B6D4]/12 ring-1 ring-[#0E7490]/35 dark:text-[#22D3EE] dark:bg-[#06B6D4]/16 dark:ring-[#06B6D4]/35',
    theme: {
      paneFocused:
        'border-[#0E7490] ring-2 ring-[#06B6D4]/20 dark:border-[#22D3EE]/60 dark:ring-[#06B6D4]/15',
      dropHoveredEmpty:
        'border-2 border-[#0E7490] bg-[#06B6D4]/[0.08] ring-2 ring-[#06B6D4]/20 dark:border-[#22D3EE] dark:bg-[#06B6D4]/[0.09] dark:ring-[#06B6D4]/25',
      dropHoveredOccupied:
        'border-2 border-[#0E7490] ring-2 ring-[#06B6D4]/20 dark:border-[#22D3EE] dark:ring-[#06B6D4]/25',
      dropTargetEmpty:
        'border border-dashed border-[#0E7490]/75 bg-[#06B6D4]/[0.04] dark:border-[#22D3EE]/55 dark:bg-[#06B6D4]/[0.03]',
      pickerHover:
        'hover:border-[#0E7490] hover:bg-[#06B6D4]/[0.06] dark:hover:border-[#22D3EE]/60 dark:hover:bg-[#06B6D4]/[0.08]',
      switcherActive:
        'bg-[#06B6D4]/12 text-[#155E75] ring-1 ring-inset ring-[#0E7490]/40 dark:bg-[#06B6D4]/16 dark:text-[#22D3EE] dark:ring-[#06B6D4]/35',
    },
    keywords: ['翻译', '语言', '词典', '中英', '日语', '英语', 'fanyi', 'translator', 'translate'],
    shortcutHint: '⌘1',
  },
  {
    id: 'calculator',
    name: '计算器',
    icon: Calculator,
    accentClass:
      'text-[#BE123C] bg-[#F43F5E]/12 ring-1 ring-[#BE123C]/35 dark:text-[#FB7185] dark:bg-[#F43F5E]/16 dark:ring-[#F43F5E]/35',
    theme: {
      paneFocused:
        'border-[#BE123C] ring-2 ring-[#F43F5E]/15 dark:border-[#FB7185]/60 dark:ring-[#F43F5E]/15',
      dropHoveredEmpty:
        'border-2 border-[#BE123C] bg-[#F43F5E]/[0.08] ring-2 ring-[#F43F5E]/20 dark:border-[#FB7185] dark:bg-[#F43F5E]/[0.09] dark:ring-[#F43F5E]/25',
      dropHoveredOccupied:
        'border-2 border-[#BE123C] ring-2 ring-[#F43F5E]/20 dark:border-[#FB7185] dark:ring-[#F43F5E]/25',
      dropTargetEmpty:
        'border border-dashed border-[#BE123C]/75 bg-[#F43F5E]/[0.04] dark:border-[#FB7185]/55 dark:bg-[#F43F5E]/[0.03]',
      pickerHover:
        'hover:border-[#BE123C] hover:bg-[#F43F5E]/[0.06] dark:hover:border-[#FB7185]/60 dark:hover:bg-[#F43F5E]/[0.08]',
      switcherActive:
        'bg-[#F43F5E]/12 text-[#BE123C] ring-1 ring-inset ring-[#BE123C]/40 dark:bg-[#F43F5E]/16 dark:text-[#FDA4AF] dark:ring-[#F43F5E]/35',
    },
    keywords: ['计算器', '计算', '数学', '科学', '算式', 'jisuanqi', 'calculator', 'calc', 'math'],
    shortcutHint: '⌘2',
  },
  {
    id: 'frames-to-ms',
    name: '帧转毫秒',
    icon: Timer,
    accentClass:
      'text-[#92400E] bg-[#F59E0B]/14 ring-1 ring-[#B45309]/40 dark:text-[#FBBF24] dark:bg-[#F59E0B]/16 dark:ring-[#F59E0B]/35',
    theme: {
      paneFocused:
        'border-[#B45309] ring-2 ring-[#F59E0B]/18 dark:border-[#FBBF24]/60 dark:ring-[#F59E0B]/15',
      dropHoveredEmpty:
        'border-2 border-[#B45309] bg-[#F59E0B]/[0.08] ring-2 ring-[#F59E0B]/20 dark:border-[#FBBF24] dark:bg-[#F59E0B]/[0.09] dark:ring-[#F59E0B]/25',
      dropHoveredOccupied:
        'border-2 border-[#B45309] ring-2 ring-[#F59E0B]/20 dark:border-[#FBBF24] dark:ring-[#F59E0B]/25',
      dropTargetEmpty:
        'border border-dashed border-[#B45309]/75 bg-[#F59E0B]/[0.04] dark:border-[#FBBF24]/55 dark:bg-[#F59E0B]/[0.03]',
      pickerHover:
        'hover:border-[#B45309] hover:bg-[#F59E0B]/[0.07] dark:hover:border-[#FBBF24]/60 dark:hover:bg-[#F59E0B]/[0.08]',
      switcherActive:
        'bg-[#F59E0B]/14 text-[#92400E] ring-1 ring-inset ring-[#B45309]/40 dark:bg-[#F59E0B]/16 dark:text-[#FCD34D] dark:ring-[#F59E0B]/35',
    },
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
    shortcutHint: '⌘3',
  },
]
