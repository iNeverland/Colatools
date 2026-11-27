import type { LucideIcon } from 'lucide-react'
import { Languages, Calculator } from 'lucide-react'

export type ToolId = 'translator' | 'calculator'

export interface ToolDefinition {
  id: ToolId
  name: string
  icon: LucideIcon
  accentClass: string
  keywords: string[]
  shortcutHint: string
}

export const TOOLS: ToolDefinition[] = [
  {
    id: 'translator',
    name: '翻译',
    icon: Languages,
    accentClass: 'text-[#22D3EE] bg-[#06B6D4]/16 ring-1 ring-[#06B6D4]/35',
    keywords: ['翻译', '语言', '词典', '中英', '日语', '英语', 'fanyi', 'translator', 'translate'],
    shortcutHint: '⌘1',
  },
  {
    id: 'calculator',
    name: '计算器',
    icon: Calculator,
    accentClass: 'text-[#FB7185] bg-[#F43F5E]/16 ring-1 ring-[#F43F5E]/35',
    keywords: ['计算器', '计算', '数学', '科学', '算式', 'jisuanqi', 'calculator', 'calc', 'math'],
    shortcutHint: '⌘2',
  },
]
