import React, { useRef, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Search,
  X,
  Command,
  Pin,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
} from 'lucide-react'
import { ToolDefinition, ToolId } from '../types/tools'
import { AppLogo } from './AppLogo'

interface SidebarProps {
  tools: ToolDefinition[]
  activeToolId: ToolId | null
  onSelectTool: (id: ToolId) => void
  pinnedIds: ToolId[]
  onTogglePin: (id: ToolId) => void
  searchQuery: string
  onSearchChange: (q: string) => void
  isCollapsed?: boolean
  onToggleCollapse?: () => void
  width?: number
  onResizeWidth?: (nextWidth: number) => void
  isMultiView?: boolean
  draggingToolId?: ToolId | null
  onToolPointerDown?: (id: ToolId, e: React.PointerEvent<HTMLButtonElement>) => void
  theme?: 'dark' | 'light'
  onToggleTheme?: () => void
}

const DEFAULT_SIDEBAR_WIDTH = 240
const MIN_SIDEBAR_WIDTH = 192
const MAX_SIDEBAR_WIDTH = 420

function HighlightedText({ text, query }: { text: string; query: string }) {
  const trimmed = query.trim()
  if (!trimmed) return <>{text}</>

  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`(${escaped})`, 'gi')
  const parts = text.split(regex)

  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === trimmed.toLowerCase() ? (
          <mark
            key={idx}
            className="bg-[#0E7490]/14 text-[#0E7490] dark:bg-[#22D3EE]/20 dark:text-[#67E8F9] rounded-xs px-0.5 font-semibold"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  )
}

export const Sidebar: React.FC<SidebarProps> = ({
  tools,
  activeToolId,
  onSelectTool,
  pinnedIds,
  onTogglePin,
  searchQuery,
  onSearchChange,
  isCollapsed = false,
  onToggleCollapse,
  width = DEFAULT_SIDEBAR_WIDTH,
  onResizeWidth,
  isMultiView = false,
  draggingToolId = null,
  onToolPointerDown,
  theme = 'dark',
  onToggleTheme,
}) => {
  const themeToggleLabel = theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'
  const ThemeIcon = theme === 'dark' ? Sun : Moon
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [highlightedIdx, setHighlightedIdx] = useState<number>(0)
  const [isResizing, setIsResizing] = useState<boolean>(false)
  const [collapsedTooltip, setCollapsedTooltip] = useState<{
    label: string
    top: number
    left: number
  } | null>(null)

  const clampWidth = React.useCallback((raw: number) => {
    const viewportMax =
      typeof window !== 'undefined'
        ? Math.max(DEFAULT_SIDEBAR_WIDTH, window.innerWidth - 360)
        : MAX_SIDEBAR_WIDTH
    const maxAllowed = Math.min(MAX_SIDEBAR_WIDTH, viewportMax)
    return Math.round(Math.min(maxAllowed, Math.max(MIN_SIDEBAR_WIDTH, raw)))
  }, [])

  const handleResizeMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onResizeWidth) return
    e.preventDefault()
    const startX = e.clientX
    const startWidth = width
    setIsResizing(true)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    const onMouseMove = (moveEvent: MouseEvent) => {
      const next = clampWidth(startWidth + (moveEvent.clientX - startX))
      onResizeWidth(next)
    }

    const onMouseUp = () => {
      setIsResizing(false)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }

    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
  }

  useEffect(() => {
    if (!isCollapsed) {
      setCollapsedTooltip(null)
    }
  }, [isCollapsed])

  const normalizedQuery = searchQuery.trim().toLowerCase()

  const filteredTools = React.useMemo(() => {
    if (!normalizedQuery) return tools
    return tools.filter((tool) => {
      const inName = tool.name.toLowerCase().includes(normalizedQuery)
      const inKeywords = tool.keywords.some((k) => k.toLowerCase().includes(normalizedQuery))
      return inName || inKeywords
    })
  }, [tools, normalizedQuery])

  const pinnedTools = React.useMemo(
    () =>
      pinnedIds
        .map((id) => filteredTools.find((t) => t.id === id))
        .filter((t): t is ToolDefinition => Boolean(t)),
    [pinnedIds, filteredTools]
  )

  const unpinnedTools = React.useMemo(
    () => filteredTools.filter((t) => !pinnedIds.includes(t.id)),
    [filteredTools, pinnedIds]
  )

  const orderedTools = React.useMemo(
    () => [...pinnedTools, ...unpinnedTools],
    [pinnedTools, unpinnedTools]
  )

  useEffect(() => {
    setHighlightedIdx(0)
  }, [normalizedQuery])

  // Global Cmd/Ctrl+K shortcut to focus sidebar search
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (isCollapsed && onToggleCollapse) {
          onToggleCollapse()
          window.setTimeout(() => {
            searchInputRef.current?.focus()
            searchInputRef.current?.select()
          }, 80)
        } else {
          searchInputRef.current?.focus()
          searchInputRef.current?.select()
        }
      }
    }
    window.addEventListener('keydown', handleGlobalKeyDown)
    return () => window.removeEventListener('keydown', handleGlobalKeyDown)
  }, [isCollapsed, onToggleCollapse])

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (orderedTools.length > 0) {
        setHighlightedIdx((prev) => (prev + 1) % orderedTools.length)
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (orderedTools.length > 0) {
        setHighlightedIdx((prev) => (prev - 1 + orderedTools.length) % orderedTools.length)
      }
    } else if (e.key === 'Enter') {
      const target = orderedTools[highlightedIdx]
      if (target) {
        onSelectTool(target.id)
      }
    } else if (e.key === 'Escape') {
      if (searchQuery) {
        onSearchChange('')
      } else {
        searchInputRef.current?.blur()
      }
    }
  }

  const renderToolRow = (tool: ToolDefinition, orderIndex: number, isPinned: boolean) => {
    const Icon = tool.icon
    const isActive = tool.id === activeToolId
    const isKeyboardFocused = Boolean(normalizedQuery) && orderIndex === highlightedIdx
    const isBeingDragged = draggingToolId === tool.id

    return (
      <div key={tool.id} className="group relative flex items-center">
        <button
          type="button"
          onPointerDown={(e) => {
            if (!isMultiView) return
            onToolPointerDown?.(tool.id, e)
          }}
          onClick={() => onSelectTool(tool.id)}
          title={isMultiView ? `${tool.name}（可拖入右侧栏位）` : tool.name}
          className={`w-full flex items-center gap-2.5 pl-2.5 pr-9 py-2 rounded-lg text-left transition-all duration-150 ${
            isMultiView ? 'cursor-grab active:cursor-grabbing touch-none' : ''
          } ${
            isBeingDragged ? 'opacity-65 ring-1 ring-neutral-900/40 dark:ring-white/40 ' : ''
          }${
            isActive
              ? 'bg-white text-neutral-950 shadow-xs ring-1 ring-neutral-300 font-medium dark:bg-[#18181C] dark:text-white dark:shadow-2xs dark:ring-white/[0.14]'
              : isKeyboardFocused
                ? 'bg-white/90 text-neutral-950 ring-1 ring-[#0E7490]/60 dark:bg-[#151519] dark:text-neutral-100 dark:ring-[#22D3EE]/45'
                : 'text-neutral-700 hover:bg-neutral-200/65 hover:text-neutral-950 dark:text-neutral-300 dark:hover:bg-white/[0.05] dark:hover:text-white'
          }`}
        >
          <span
            className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
              isActive
                ? tool.accentClass
                : 'bg-white text-neutral-600 ring-1 ring-neutral-300/90 dark:bg-[#141417] dark:text-neutral-400 dark:ring-white/[0.08]'
            }`}
          >
            <Icon className="w-4 h-4" strokeWidth={2} />
          </span>

          <span className="flex-1 text-[13.5px] truncate">
            <HighlightedText text={tool.name} query={searchQuery} />
          </span>
        </button>

        <button
          type="button"
          draggable={false}
          onClick={(e) => {
            e.stopPropagation()
            onTogglePin(tool.id)
          }}
          title={isPinned ? '取消顶置' : '顶置'}
          aria-label={isPinned ? `取消顶置${tool.name}` : `顶置${tool.name}`}
          className={`absolute right-1.5 p-1.5 rounded-md transition-all opacity-0 pointer-events-none group-hover:opacity-85 group-hover:pointer-events-auto hover:!opacity-100 focus-visible:opacity-100 focus-visible:pointer-events-auto ${
            isPinned
              ? 'text-[#0E7490] hover:text-neutral-900 hover:bg-neutral-200/70 dark:text-[#22D3EE] dark:hover:text-white dark:hover:bg-white/[0.08]'
              : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/70 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.08]'
          }`}
        >
          <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
        </button>
      </div>
    )
  }

  const renderCollapsedToolIcon = (tool: ToolDefinition) => {
    const Icon = tool.icon
    const isActive = tool.id === activeToolId
    const isBeingDragged = draggingToolId === tool.id
    const showTooltip = (el: HTMLElement) => {
      const rect = el.getBoundingClientRect()
      setCollapsedTooltip({
        label: tool.name,
        top: rect.top + rect.height / 2,
        left: rect.right + 10,
      })
    }

    return (
      <button
        key={tool.id}
        type="button"
        onMouseEnter={(e) => showTooltip(e.currentTarget)}
        onMouseLeave={() => setCollapsedTooltip(null)}
        onFocus={(e) => showTooltip(e.currentTarget)}
        onBlur={() => setCollapsedTooltip(null)}
        onPointerDown={(e) => {
          setCollapsedTooltip(null)
          if (!isMultiView) return
          onToolPointerDown?.(tool.id, e)
        }}
        onClick={() => onSelectTool(tool.id)}
        aria-label={tool.name}
        className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center transition-all duration-150 ${
          isMultiView ? 'cursor-grab active:cursor-grabbing touch-none' : ''
        } ${
          isBeingDragged ? 'opacity-65 ring-1 ring-neutral-900/40 dark:ring-white/40 ' : ''
        }${
          isActive
            ? `${tool.accentClass} shadow-2xs`
            : 'bg-white text-neutral-700 ring-1 ring-neutral-300/90 hover:bg-neutral-50 hover:text-neutral-950 dark:bg-[#141417] dark:text-neutral-300 dark:ring-white/[0.08] dark:hover:bg-white/[0.07] dark:hover:text-white'
        }`}
      >
        <Icon className="w-4 h-4" strokeWidth={2} />
      </button>
    )
  }

  if (isCollapsed) {
    const allPinned = pinnedIds
      .map((id) => tools.find((t) => t.id === id))
      .filter((t): t is ToolDefinition => Boolean(t))
    const allUnpinned = tools.filter((t) => !pinnedIds.includes(t.id))

    const showCollapsedButtonTooltip = (el: HTMLElement, label: string) => {
      const rect = el.getBoundingClientRect()
      setCollapsedTooltip({
        label,
        top: rect.top + rect.height / 2,
        left: rect.right + 10,
      })
    }

    return (
      <aside className="w-[60px] shrink-0 h-full flex flex-col items-center bg-[#F4F4F5] dark:bg-[#09090B] border-r border-neutral-200 dark:border-white/[0.08] select-none transition-[width] duration-200 ease-out">
        {/* Collapsed Top Bar: Expand Button */}
        <div className="h-12 w-full flex items-center justify-center shrink-0">
          {onToggleCollapse ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="展开侧边栏"
              aria-label="展开侧边栏"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-600 hover:text-neutral-950 hover:bg-neutral-200/70 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.06] transition-colors"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          ) : (
            <AppLogo size={26} className="rounded-md" />
          )}
        </div>

        {/* Quick Search Trigger */}
        <div className="pb-3 flex justify-center w-full">
          <button
            type="button"
            onClick={() => {
              onToggleCollapse?.()
              window.setTimeout(() => {
                searchInputRef.current?.focus()
              }, 80)
            }}
            title="搜索工具 (⌘K)"
            aria-label="展开并搜索工具"
            className="w-9 h-9 rounded-lg bg-white border border-neutral-300 text-neutral-600 hover:text-neutral-950 hover:border-neutral-500 dark:bg-[#141417] dark:border-white/[0.12] dark:text-neutral-400 dark:hover:text-white dark:hover:border-white/30 flex items-center justify-center transition-colors shadow-2xs dark:shadow-none"
          >
            <Search className="w-4 h-4" />
          </button>
        </div>

        <div className="w-7 h-px bg-neutral-200 dark:bg-white/[0.08] mb-1.5 shrink-0" />

        {/* Compact Tool Icons */}
        <nav
          className="flex-1 w-full overflow-y-auto pt-1.5 px-2 pb-4 flex flex-col items-center gap-2"
          onScroll={() => setCollapsedTooltip(null)}
          aria-label="工具导航"
        >
          {allPinned.map((tool) => renderCollapsedToolIcon(tool))}
          {allPinned.length > 0 && allUnpinned.length > 0 && (
            <div className="w-5 h-px bg-neutral-200 dark:bg-white/[0.08] my-0.5 shrink-0" />
          )}
          {allUnpinned.map((tool) => renderCollapsedToolIcon(tool))}
        </nav>

        {/* Bottom Theme Toggle (Collapsed) */}
        {onToggleTheme && (
          <div className="w-full py-2.5 border-t border-neutral-200 dark:border-white/[0.08] flex justify-center shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              onMouseEnter={(e) => showCollapsedButtonTooltip(e.currentTarget, themeToggleLabel)}
              onMouseLeave={() => setCollapsedTooltip(null)}
              onFocus={(e) => showCollapsedButtonTooltip(e.currentTarget, themeToggleLabel)}
              onBlur={() => setCollapsedTooltip(null)}
              title={themeToggleLabel}
              aria-label={themeToggleLabel}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-600 hover:text-neutral-950 hover:bg-neutral-200/70 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.06] transition-colors"
            >
              <ThemeIcon className="w-4 h-4" />
            </button>
          </div>
        )}

        {collapsedTooltip &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              role="tooltip"
              style={{ top: collapsedTooltip.top, left: collapsedTooltip.left }}
              className="fixed z-50 -translate-y-1/2 pointer-events-none select-none flex items-center"
            >
              <span className="w-2 h-2 -mr-1 rotate-45 bg-white border-l border-b border-neutral-300 dark:bg-[#18181C] dark:border-white/[0.14]" />
              <span className="relative px-2.5 py-1 rounded-md bg-white border border-neutral-300 text-[12px] font-medium text-neutral-900 shadow-lg dark:bg-[#18181C] dark:border-white/[0.14] dark:text-neutral-100 whitespace-nowrap">
                {collapsedTooltip.label}
              </span>
            </div>,
            document.body
          )}
      </aside>
    )
  }

  return (
    <aside
      style={{ width }}
      className={`relative shrink-0 h-full flex flex-col bg-[#F4F4F5] dark:bg-[#09090B] border-r border-neutral-200 dark:border-white/[0.08] select-none ${
        isResizing ? '' : 'transition-[width] duration-200 ease-out'
      }`}
    >
      {/* Desktop Window Header + App Identity */}
      <div className="h-12 px-3 shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <AppLogo size={24} className="rounded-md" />
          <span className="text-[13.5px] font-semibold tracking-tight text-neutral-950 dark:text-neutral-100 truncate">
            棱镜工具集
          </span>
        </div>

        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="收起侧边栏"
            aria-label="收起侧边栏"
            className="p-1.5 rounded-lg text-neutral-600 hover:text-neutral-950 hover:bg-neutral-200/70 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.06] transition-colors shrink-0"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Top Search Bar */}
      <div className="px-3 pb-3">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 absolute left-2.5 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="搜索…"
            aria-label="搜索工具"
            className="w-full pl-8 pr-11 py-1.5 text-[13px] rounded-lg bg-white text-neutral-900 placeholder:text-neutral-500 border border-neutral-300 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#0E7490]/20 focus:border-[#0E7490] dark:bg-[#141417] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:border-white/[0.12] dark:shadow-none dark:focus:ring-[#22D3EE]/25 dark:focus:border-[#22D3EE]/70 transition-all"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => {
                onSearchChange('')
                searchInputRef.current?.focus()
              }}
              aria-label="清空搜索"
              className="absolute right-2 p-0.5 rounded text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="absolute right-2 inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono text-neutral-600 bg-neutral-100 rounded border border-neutral-300 dark:text-neutral-400 dark:bg-[#1C1C21] dark:border-white/[0.10] pointer-events-none">
              <Command className="w-2.5 h-2.5" />K
            </kbd>
          )}
        </div>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-4" aria-label="工具导航">
        {orderedTools.length > 0 ? (
          <>
            {/* 顶置 Section */}
            {(!normalizedQuery || pinnedTools.length > 0) && (
              <div>
                <div className="px-2 pb-1.5 flex items-center justify-between text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  <span>顶置</span>
                  {pinnedTools.length > 0 && (
                    <span className="font-mono text-[10.5px] text-neutral-500 dark:text-neutral-400">
                      {pinnedTools.length}
                    </span>
                  )}
                </div>
                {pinnedTools.length > 0 ? (
                  <div className="space-y-1">
                    {pinnedTools.map((tool, idx) => renderToolRow(tool, idx, true))}
                  </div>
                ) : (
                  <div className="px-2.5 py-2 rounded-lg border border-dashed border-neutral-300 dark:border-white/[0.10] text-[11.5px] text-neutral-500 dark:text-neutral-400 text-center">
                    暂无顶置
                  </div>
                )}
              </div>
            )}

            {/* 全部 Section */}
            {(!normalizedQuery || unpinnedTools.length > 0) && (
              <div>
                <div className="px-2 pb-1.5 flex items-center justify-between text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  <span>全部</span>
                  {unpinnedTools.length > 0 && (
                    <span className="font-mono text-[10.5px] text-neutral-500 dark:text-neutral-400">
                      {unpinnedTools.length}
                    </span>
                  )}
                </div>
                {unpinnedTools.length > 0 ? (
                  <div className="space-y-1">
                    {unpinnedTools.map((tool, idx) =>
                      renderToolRow(tool, pinnedTools.length + idx, false)
                    )}
                  </div>
                ) : (
                  <div className="px-2.5 py-2 rounded-lg border border-dashed border-neutral-300 dark:border-white/[0.10] text-[11.5px] text-neutral-500 dark:text-neutral-400 text-center">
                    已全部顶置
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="px-3 py-8 text-center">
            <p className="text-[12.5px] text-neutral-600 dark:text-neutral-400">无匹配工具</p>
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="mt-2 text-[12px] font-medium text-[#0E7490] dark:text-[#22D3EE] hover:underline"
            >
              清除搜索
            </button>
          </div>
        )}
      </nav>

      {/* Bottom-Left Theme Mode Toggle */}
      {onToggleTheme && (
        <div className="shrink-0 px-2.5 py-2 border-t border-neutral-200 dark:border-white/[0.08] flex items-center justify-start">
          <button
            type="button"
            onClick={onToggleTheme}
            title={themeToggleLabel}
            aria-label={themeToggleLabel}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-600 hover:text-neutral-950 hover:bg-neutral-200/70 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.06] transition-colors"
          >
            <ThemeIcon className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Right-Edge Real-Time Resize Handle */}
      {onResizeWidth && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="拖动调整侧边栏宽度"
          aria-valuemin={MIN_SIDEBAR_WIDTH}
          aria-valuemax={MAX_SIDEBAR_WIDTH}
          aria-valuenow={width}
          tabIndex={0}
          title="拖动调整宽度（双击恢复默认）"
          onMouseDown={handleResizeMouseDown}
          onDoubleClick={() => onResizeWidth(DEFAULT_SIDEBAR_WIDTH)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault()
              onResizeWidth(clampWidth(width - 12))
            } else if (e.key === 'ArrowRight') {
              e.preventDefault()
              onResizeWidth(clampWidth(width + 12))
            }
          }}
          className="group/resizer absolute top-0 -right-1 bottom-0 w-2 cursor-col-resize z-30 focus:outline-none"
        >
          <span
            className={`absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] transition-colors duration-150 ${
              isResizing
                ? 'bg-[#0E7490]/55 dark:bg-[#22D3EE]/45'
                : 'bg-transparent group-hover/resizer:bg-neutral-400/50 dark:group-hover/resizer:bg-white/20 group-focus-visible/resizer:bg-[#0E7490]/75 dark:group-focus-visible/resizer:bg-[#22D3EE]/60'
            }`}
          />
        </div>
      )}
    </aside>
  )
}
