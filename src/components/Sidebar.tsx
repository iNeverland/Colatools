import React, { useRef, useEffect, useState } from 'react'
import {
  Search,
  Command,
  Pin,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
} from 'lucide-react'
import { Button, Kbd, SearchField, Separator, Tooltip } from '@heroui/react'
import { ToolDefinition, ToolId } from '../types/tools'
import type { UpdateCheckStatus } from '../utils/updater'
import { AppLogo } from './AppLogo'
import {
  MacTrafficLights,
  handleWindowDragMouseDown,
  usesMacNativeTrafficLights,
} from './WindowControls'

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
  sidebarDropTarget?: {
    toolId: ToolId
    group: 'pinned' | 'unpinned'
    position: 'before' | 'after'
  } | null
  onToolPointerDown?: (id: ToolId, e: React.PointerEvent<HTMLButtonElement>) => void
  theme?: 'dark' | 'light'
  onToggleTheme?: () => void
  appVersion?: string
  updateVersion?: string | null
  isChecking?: boolean
  checkStatus?: UpdateCheckStatus
  isUpdating?: boolean
  updateProgress?: number | null
  onCheckUpdate?: () => void
  onInstallUpdate?: () => void
}

const DEFAULT_SIDEBAR_WIDTH = 260
const MIN_SIDEBAR_WIDTH = 200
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
            className="bg-[var(--ui-action-hover)]/14 text-[var(--ui-action-hover)] dark:bg-[var(--ui-action-primary)]/20 dark:text-[var(--ui-action-hover)] rounded-xs px-0.5 font-semibold"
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
  sidebarDropTarget = null,
  onToolPointerDown,
  theme = 'dark',
  onToggleTheme,
  appVersion,
  updateVersion = null,
  isChecking = false,
  checkStatus = 'idle',
  isUpdating = false,
  updateProgress = null,
  onCheckUpdate,
  onInstallUpdate,
}) => {
  const themeToggleLabel = theme === 'dark' ? '浅色模式' : '深色模式'
  const ThemeIcon = theme === 'dark' ? Sun : Moon
  const hasMacTrafficLights = usesMacNativeTrafficLights()
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [highlightedIdx, setHighlightedIdx] = useState<number>(0)
  const [isResizing, setIsResizing] = useState<boolean>(false)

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
    const group: 'pinned' | 'unpinned' = isPinned ? 'pinned' : 'unpinned'
    const dropPos =
      sidebarDropTarget?.toolId === tool.id && sidebarDropTarget.group === group
        ? sidebarDropTarget.position
        : null

    return (
      <div
        key={tool.id}
        data-sidebar-tool-id={tool.id}
        data-sidebar-group={group}
        className="group relative flex items-center"
      >
        {dropPos === 'before' && (
          <span className="pointer-events-none absolute -top-1 left-2 right-2 h-0.5 rounded-full bg-[var(--ui-action-primary)] dark:bg-[var(--ui-action-primary)] z-20" />
        )}
        <button
          type="button"
          onPointerDown={(e) => {
            onToolPointerDown?.(tool.id, e)
          }}
          onClick={() => onSelectTool(tool.id)}
          title={isMultiView ? `${tool.name}（可拖动排序或拖入右侧窗格）` : `${tool.name}（可拖动排序）`}
          className={`w-full flex items-center gap-3 pl-2.5 pr-10 py-2 rounded-lg text-left transition-all duration-150 touch-none ${
            draggingToolId ? 'cursor-grabbing ' : ''
          }${
            isBeingDragged ? 'opacity-50 ring-1 ring-neutral-900/30 dark:ring-white/30 ' : ''
          }${
            isActive
              ? 'bg-[var(--ui-surface-selected)] text-[var(--ui-text-primary)] font-medium dark:bg-[var(--ui-surface-selected)] dark:text-[var(--ui-text-primary)]'
              : isKeyboardFocused
                ? 'bg-[var(--ui-surface-selected)] text-[var(--ui-text-primary)] ring-2 ring-[var(--ui-action-focus)] dark:bg-[var(--ui-surface-selected)] dark:text-[var(--ui-text-primary)] dark:ring-[var(--ui-action-focus)]'
                : 'text-[var(--ui-text-secondary)] hover:bg-[var(--ui-surface-selected)]/60 hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-secondary)] dark:hover:bg-white/[0.05] dark:hover:text-[var(--ui-text-primary)]'
          }`}
        >
          <span
            className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 transition-colors ${
              isActive
                ? tool.accentClass
                : 'bg-white/90 text-[var(--ui-text-placeholder)] ring-1 ring-black/[0.06] dark:bg-white/[0.04] dark:text-[var(--ui-text-secondary)] dark:ring-white/[0.07]'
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
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onTogglePin(tool.id)
          }}
          title={isPinned ? '取消置顶' : '置顶'}
          aria-label={isPinned ? `取消置顶${tool.name}` : `置顶${tool.name}`}
          className={`absolute right-2 p-1.5 rounded-md transition-all opacity-0 pointer-events-none group-hover:opacity-90 group-hover:pointer-events-auto hover:!opacity-100 focus-visible:opacity-100 focus-visible:pointer-events-auto ${
            isPinned
              ? 'text-[var(--ui-action-primary)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/70 dark:text-[var(--ui-action-primary)] dark:hover:text-white dark:hover:bg-white/[0.08]'
              : 'text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/70 dark:text-[var(--ui-text-placeholder)] dark:hover:text-white dark:hover:bg-white/[0.08]'
          }`}
        >
          <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
        </button>
        {dropPos === 'after' && (
          <span className="pointer-events-none absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-[var(--ui-action-primary)] dark:bg-[var(--ui-action-primary)] z-20" />
        )}
      </div>
    )
  }

  const renderCollapsedToolIcon = (tool: ToolDefinition, isPinned: boolean) => {
    const Icon = tool.icon
    const isActive = tool.id === activeToolId
    const isBeingDragged = draggingToolId === tool.id
    const group: 'pinned' | 'unpinned' = isPinned ? 'pinned' : 'unpinned'
    const dropPos =
      sidebarDropTarget?.toolId === tool.id && sidebarDropTarget.group === group
        ? sidebarDropTarget.position
        : null

    return (
      <div
        key={tool.id}
        data-sidebar-tool-id={tool.id}
        data-sidebar-group={group}
        className="relative flex items-center justify-center"
      >
        {dropPos === 'before' && (
          <span className="pointer-events-none absolute -top-1.5 left-1 right-1 h-0.5 rounded-full bg-[var(--ui-action-primary)] dark:bg-[var(--ui-action-primary)] z-20" />
        )}
        <Tooltip.Root delay={300}>
          <Button
            isIconOnly
            size="sm"
            variant={isActive ? 'secondary' : 'ghost'}
            onPointerDown={(e) => {
              onToolPointerDown?.(tool.id, e)
            }}
            onPress={() => onSelectTool(tool.id)}
            aria-label={tool.name}
            className={`w-9 h-9 shrink-0 rounded-lg transition-all duration-150 touch-none ${
              draggingToolId ? 'cursor-grabbing ' : ''
            }${
              isBeingDragged ? 'opacity-50 ring-1 ring-neutral-900/30 dark:ring-white/30 ' : ''
            }${
              isActive
                ? `${tool.accentClass}`
                : 'text-[var(--ui-text-secondary)] hover:bg-[var(--ui-surface-selected)]/70 hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-secondary)] dark:hover:bg-white/[0.07] dark:hover:text-white'
            }`}
          >
            <Icon className="w-4 h-4" strokeWidth={2} />
          </Button>
          <Tooltip.Content placement="right" offset={10} showArrow>
            <Tooltip.Arrow />
            {tool.name}
          </Tooltip.Content>
        </Tooltip.Root>
        {dropPos === 'after' && (
          <span className="pointer-events-none absolute -bottom-1.5 left-1 right-1 h-0.5 rounded-full bg-[var(--ui-action-primary)] dark:bg-[var(--ui-action-primary)] z-20" />
        )}
      </div>
    )
  }

  if (isCollapsed) {
    const allPinned = pinnedIds
      .map((id) => tools.find((t) => t.id === id))
      .filter((t): t is ToolDefinition => Boolean(t))
    const allUnpinned = tools.filter((t) => !pinnedIds.includes(t.id))

    const expandButton = onToggleCollapse ? (
      <Tooltip.Root delay={300}>
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          onPress={onToggleCollapse}
          aria-label="展开侧边栏"
          className="w-9 h-9 rounded-lg text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/70 dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:bg-white/[0.07]"
        >
          <PanelLeftOpen className="w-4 h-4" />
        </Button>
        <Tooltip.Content placement="right" offset={10} showArrow>
          <Tooltip.Arrow />
          展开侧边栏
        </Tooltip.Content>
      </Tooltip.Root>
    ) : null

    return (
      <aside
        className={`${
          hasMacTrafficLights ? 'w-[68px]' : 'w-[60px]'
        } shrink-0 h-full flex flex-col items-center bg-[var(--ui-sidebar)] dark:bg-[var(--ui-sidebar)] border-r border-[var(--ui-border-subtle)]/80 dark:border-white/[0.07] select-none transition-[width] duration-200 ease-out`}
      >
        {/* Collapsed Top Bar: macOS Traffic Lights or Expand Button */}
        <div
          data-tauri-drag-region
          onMouseDown={handleWindowDragMouseDown}
          className="h-13 w-full flex items-center justify-center shrink-0"
        >
          {hasMacTrafficLights ? (
            <MacTrafficLights />
          ) : (
            expandButton ?? <AppLogo size={24} className="rounded-md" />
          )}
        </div>

        {/* Expand Button below traffic lights on macOS */}
        {hasMacTrafficLights && expandButton && (
          <div className="pb-2 flex justify-center w-full">{expandButton}</div>
        )}

        {/* Quick Search Trigger */}
        <div className="pt-0.5 pb-3.5 flex justify-center w-full">
          <Tooltip.Root delay={300}>
            <Button
              isIconOnly
              size="sm"
              variant="outline"
              onPress={() => {
                onToggleCollapse?.()
                window.setTimeout(() => {
                  searchInputRef.current?.focus()
                }, 80)
              }}
              aria-label="搜索工具"
              className="w-9 h-9 rounded-lg bg-white border border-[var(--ui-border-subtle)]/90 text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:border-[var(--ui-border-control)] dark:bg-white/[0.04] dark:border-white/[0.08] dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:border-white/20"
            >
              <Search className="w-4 h-4" />
            </Button>
            <Tooltip.Content placement="right" offset={10} showArrow>
              <Tooltip.Arrow />
              搜索 (⌘K)
            </Tooltip.Content>
          </Tooltip.Root>
        </div>

        <Separator isDecorative className="w-6 mb-2.5 shrink-0 bg-[var(--ui-surface-selected)]/80 dark:bg-white/[0.07]" />

        {/* Compact Tool Icons */}
        <nav
          className="flex-1 w-full overflow-y-auto pt-1 px-2 pb-4 flex flex-col items-center gap-2.5"
          aria-label="工具导航"
        >
          {allPinned.map((tool) => renderCollapsedToolIcon(tool, true))}
          {allPinned.length > 0 && allUnpinned.length > 0 && (
            <Separator isDecorative className="w-5 my-1 shrink-0 bg-[var(--ui-surface-selected)]/80 dark:bg-white/[0.07]" />
          )}
          {allUnpinned.map((tool) => renderCollapsedToolIcon(tool, false))}
        </nav>

        {/* Bottom Theme Toggle (Collapsed) */}
        {onToggleTheme && (
          <div className="w-full py-2.5 border-t border-[var(--ui-border-subtle)]/80 dark:border-white/[0.07] flex justify-center shrink-0">
            <Tooltip.Root delay={300}>
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                onPress={onToggleTheme}
                aria-label={themeToggleLabel}
                className="w-9 h-9 rounded-lg text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/70 dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:bg-white/[0.07]"
              >
                <ThemeIcon className="w-4 h-4" />
              </Button>
              <Tooltip.Content placement="right" offset={10} showArrow>
                <Tooltip.Arrow />
                {themeToggleLabel}
              </Tooltip.Content>
            </Tooltip.Root>
          </div>
        )}
      </aside>
    )
  }

  return (
    <aside
      style={{ width }}
      className={`relative shrink-0 h-full flex flex-col bg-[var(--ui-sidebar)] dark:bg-[var(--ui-sidebar)] border-r border-[var(--ui-border-subtle)]/80 dark:border-white/[0.07] select-none ${
        isResizing ? '' : 'transition-[width] duration-200 ease-out'
      }`}
    >
      {/* Desktop Window Header + App Identity */}
      <div
        data-tauri-drag-region
        onMouseDown={handleWindowDragMouseDown}
        className={`h-13 shrink-0 flex items-center justify-between gap-2.5 ${
          hasMacTrafficLights ? 'pl-3.5 pr-3' : 'px-4'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {hasMacTrafficLights && <MacTrafficLights className="mr-0.5" />}
          <AppLogo size={24} className="rounded-md" />
          <span className="text-[14px] font-semibold tracking-tight text-[var(--ui-text-primary)] dark:text-[var(--ui-text-primary)] truncate">
            Cola tools
          </span>
        </div>

        {onToggleCollapse && (
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            onPress={onToggleCollapse}
            aria-label="收起侧边栏"
            className="w-7 h-7 rounded-lg text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/70 dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:bg-white/[0.07] shrink-0"
          >
            <PanelLeftClose className="w-4 h-4" />
          </Button>
        )}
      </div>

      {/* Top Search Bar */}
      <div className="px-3.5 pt-1 pb-3.5">
        <SearchField.Root
          value={searchQuery}
          onChange={onSearchChange}
          aria-label="搜索工具"
          fullWidth
          variant="secondary"
        >
          <SearchField.Group className="h-9 rounded-lg bg-white border border-[var(--ui-border-subtle)]/90 dark:bg-white/[0.04] dark:border-white/[0.08] px-2.5 flex items-center gap-2 focus-within:ring-1 focus-within:ring-[var(--ui-action-focus)]/35 focus-within:border-[var(--ui-action-focus)] dark:focus-within:ring-[var(--ui-action-focus)]/30 dark:focus-within:border-[var(--ui-action-focus)]/60">
            <SearchField.SearchIcon className="w-3.5 h-3.5 text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)] shrink-0" />
            <SearchField.Input
              ref={searchInputRef}
              onKeyDown={handleSearchKeyDown}
              placeholder="搜索…"
              className="flex-1 min-w-0 text-[13px] bg-transparent text-[var(--ui-text-primary)] placeholder:text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-primary)] dark:placeholder:text-[var(--ui-text-placeholder)] focus:outline-none"
            />
            {searchQuery ? (
              <SearchField.ClearButton
                onPress={() => searchInputRef.current?.focus()}
                aria-label="清空搜索"
                className="text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:hover:text-white"
              />
            ) : (
              <Kbd.Root className="pointer-events-none shrink-0 p-0 bg-transparent border-0 shadow-none text-[11px] text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">
                <Kbd.Content className="inline-flex items-center gap-0.5 font-mono">
                  <Command className="w-2.5 h-2.5" />K
                </Kbd.Content>
              </Kbd.Root>
            )}
          </SearchField.Group>
        </SearchField.Root>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-4" aria-label="工具导航">
        {orderedTools.length > 0 ? (
          <>
            {/* 置顶 Section */}
            {pinnedTools.length > 0 && (
              <div>
                <div className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wider uppercase text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">
                  置顶
                </div>
                <div className="space-y-1.5">
                  {pinnedTools.map((tool, idx) => renderToolRow(tool, idx, true))}
                </div>
              </div>
            )}

            {/* 工具 Section */}
            {unpinnedTools.length > 0 && (
              <div>
                {pinnedTools.length > 0 && (
                  <div className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wider uppercase text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">
                    工具
                  </div>
                )}
                <div className="space-y-1.5">
                  {unpinnedTools.map((tool, idx) =>
                    renderToolRow(tool, pinnedTools.length + idx, false)
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="px-3 py-10 text-center">
            <p className="text-[12.5px] text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)]">无匹配结果</p>
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="mt-2 text-[12.5px] font-medium text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] hover:underline"
            >
              重置
            </button>
          </div>
        )}
      </nav>

      {/* Bottom Bar: Left Version (with silent update dot) & Right Icon-Only Theme Toggle */}
      {(appVersion || onToggleTheme) && (
        <div className="shrink-0 h-12 px-3.5 border-t border-[var(--ui-border-subtle)]/80 dark:border-white/[0.07] flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center">
            {appVersion &&
              (updateVersion ? (
                <Tooltip.Root delay={300}>
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => onInstallUpdate?.()}
                    aria-label={
                      isUpdating
                        ? '正在安装更新'
                        : `当前版本 v${appVersion}，发现新版本 v${updateVersion}，点击安装更新`
                    }
                    className="relative inline-flex items-center px-1.5 py-1 rounded-md font-mono text-[11.5px] font-medium text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] hover:bg-[var(--ui-action-wash)] dark:hover:bg-[var(--ui-action-wash)] transition-colors disabled:opacity-70"
                  >
                    <span>
                      {isUpdating
                        ? updateProgress !== null
                          ? `更新中 ${updateProgress}%`
                          : '更新中…'
                        : `v${appVersion}`}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`absolute top-0.5 right-0 w-1.5 h-1.5 rounded-full bg-[var(--ui-action-primary)] dark:bg-[var(--ui-action-primary)] ${
                        isUpdating ? 'animate-pulse' : ''
                      }`}
                    />
                  </button>
                  <Tooltip.Content placement="top" offset={8} showArrow>
                    <Tooltip.Arrow />
                    {isUpdating
                      ? '正在下载并安装更新…'
                      : `发现新版本 v${updateVersion}，点击立即更新`}
                  </Tooltip.Content>
                </Tooltip.Root>
              ) : (
                <Tooltip.Root delay={300}>
                  <button
                    type="button"
                    disabled={isChecking}
                    onClick={() => onCheckUpdate?.()}
                    aria-label={
                      isChecking
                        ? '正在检查更新'
                        : checkStatus === 'up-to-date'
                          ? `当前版本 v${appVersion} 已是最新版本`
                          : checkStatus === 'error'
                            ? '检查更新失败，点击重试'
                            : `当前版本 v${appVersion}，点击检查更新`
                    }
                    className="inline-flex items-center px-1.5 py-1 rounded-md font-mono text-[11.5px] text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-secondary)] dark:hover:text-[var(--ui-text-secondary)] hover:bg-[var(--ui-surface-selected)]/60 dark:hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                  >
                    <span className={isChecking ? 'animate-pulse' : ''}>
                      {isChecking
                        ? '检查中…'
                        : checkStatus === 'up-to-date'
                          ? '已是最新'
                          : checkStatus === 'error'
                            ? '检查失败'
                            : `v${appVersion}`}
                    </span>
                  </button>
                  <Tooltip.Content placement="top" offset={8} showArrow>
                    <Tooltip.Arrow />
                    {isChecking
                      ? '正在检查更新…'
                      : checkStatus === 'up-to-date'
                        ? `当前 v${appVersion} 已是最新版本`
                        : checkStatus === 'error'
                          ? '检查更新失败，点击重试'
                          : `当前版本 v${appVersion}，点击检查更新`}
                  </Tooltip.Content>
                </Tooltip.Root>
              ))}
          </div>

          {onToggleTheme && (
            <Tooltip.Root delay={300}>
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                onPress={onToggleTheme}
                aria-label={themeToggleLabel}
                className="w-8 h-8 rounded-lg text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/60 dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:bg-white/[0.06]"
              >
                <ThemeIcon className="w-4 h-4" />
              </Button>
              <Tooltip.Content placement="top" offset={8} showArrow>
                <Tooltip.Arrow />
                {themeToggleLabel}
              </Tooltip.Content>
            </Tooltip.Root>
          )}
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
                ? 'bg-[var(--ui-action-hover)]/55 dark:bg-[var(--ui-action-primary)]/45'
                : 'bg-transparent group-hover/resizer:bg-neutral-400/50 dark:group-hover/resizer:bg-white/20 group-focus-visible/resizer:bg-[var(--ui-action-hover)]/75 dark:group-focus-visible/resizer:bg-[var(--ui-action-primary)]/60'
            }`}
          />
        </div>
      )}
    </aside>
  )
}
