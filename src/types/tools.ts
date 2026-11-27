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
    accentClass: 'text-[#22D3EE] bg-[#06B6D4]/16 ring-1 ring-[#06B6D4]/35',
    theme: {
      paneFocused: 'border-[#22D3EE]/60 ring-2 ring-[#06B6D4]/15',
      dropHoveredEmpty: 'border-2 border-[#22D3EE] bg-[#06B6D4]/[0.09] ring-2 ring-[#06B6D4]/25',
      dropHoveredOccupied: 'border-2 border-[#22D3EE] ring-2 ring-[#06B6D4]/25',
      dropTargetEmpty: 'border border-dashed border-[#22D3EE]/55 bg-[#06B6D4]/[0.03]',
      pickerHover: 'hover:border-[#22D3EE]/60 hover:bg-[#06B6D4]/[0.08]',
      switcherActive: 'bg-[#06B6D4]/16 text-[#22D3EE] ring-1 ring-inset ring-[#06B6D4]/35',
    },
    keywords: ['翻译', '语言', '词典', '中英', '日语', '英语', 'fanyi', 'translator', 'translate'],
    shortcutHint: '⌘1',
  },
  {
    id: 'calculator',
    name: '计算器',
    icon: Calculator,
    accentClass: 'text-[#FB7185] bg-[#F43F5E]/16 ring-1 ring-[#F43F5E]/35',
    theme: {
      paneFocused: 'border-[#FB7185]/60 ring-2 ring-[#F43F5E]/15',
      dropHoveredEmpty: 'border-2 border-[#FB7185] bg-[#F43F5E]/[0.09] ring-2 ring-[#F43F5E]/25',
      dropHoveredOccupied: 'border-2 border-[#FB7185] ring-2 ring-[#F43F5E]/25',
      dropTargetEmpty: 'border border-dashed border-[#FB7185]/55 bg-[#F43F5E]/[0.03]',
      pickerHover: 'hover:border-[#FB7185]/60 hover:bg-[#F43F5E]/[0.08]',
      switcherActive: 'bg-[#F43F5E]/16 text-[#FDA4AF] ring-1 ring-inset ring-[#F43F5E]/35',
    },
    keywords: ['计算器', '计算', '数学', '科学', '算式', 'jisuanqi', 'calculator', 'calc', 'math'],
    shortcutHint: '⌘2',
  },
  {
    id: 'frames-to-ms',
    name: '帧转毫秒',
    icon: Timer,
    accentClass: 'text-[#FBBF24] bg-[#F59E0B]/16 ring-1 ring-[#F59E0B]/35',
    theme: {
      paneFocused: 'border-[#FBBF24]/60 ring-2 ring-[#F59E0B]/15',
      dropHoveredEmpty: 'border-2 border-[#FBBF24] bg-[#F59E0B]/[0.09] ring-2 ring-[#F59E0B]/25',
      dropHoveredOccupied: 'border-2 border-[#FBBF24] ring-2 ring-[#F59E0B]/25',
      dropTargetEmpty: 'border border-dashed border-[#FBBF24]/55 bg-[#F59E0B]/[0.03]',
      pickerHover: 'hover:border-[#FBBF24]/60 hover:bg-[#F59E0B]/[0.08]',
      switcherActive: 'bg-[#F59E0B]/16 text-[#FCD34D] ring-1 ring-inset ring-[#F59E0B]/35',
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
