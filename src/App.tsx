import React, { useState, useEffect, useRef } from 'react'
import { Menu, X, Square, Columns2, LayoutGrid, Maximize2, Plus } from 'lucide-react'
import { Button, Tabs, Tooltip } from '@heroui/react'
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window'
import { TOOLS, ToolId } from './types/tools'
import { Sidebar } from './components/Sidebar'
import { AppLogo } from './components/AppLogo'
import {
  MacTrafficLights,
  WindowControls,
  handleWindowDragMouseDown,
  isMacOS,
  isTauriWindowAvailable,
} from './components/WindowControls'
import { TranslatorTool } from './components/tools/TranslatorTool'
import { CalculatorTool } from './components/tools/CalculatorTool'
import { FramesToMsTool } from './components/tools/FramesToMsTool'
import { LottiePreviewTool } from './components/tools/LottiePreviewTool'
import { ImageCompressTool } from './components/tools/ImageCompressTool'
import { ImageConvertTool } from './components/tools/ImageConvertTool'
import { VideoCompressTool } from './components/tools/VideoCompressTool'
import { VideoConvertTool } from './components/tools/VideoConvertTool'
import { initFfmpegOnStartup } from './utils/videoCompress'
import { LifeTimerTool } from './components/tools/LifeTimerTool'
import { useAppUpdater } from './utils/updater'

type ViewMode = 'single' | 'split-2' | 'grid-4'
type PaneSlot = ToolId | null
type ThemeMode = 'dark' | 'light'

const THEME_STORAGE_KEY = 'prism-tools-theme'
const TOOL_ORDER_STORAGE_KEY = 'prism-tools-order'

function readStoredToolOrder(): ToolId[] {
  const defaultOrder = TOOLS.map((t) => t.id)
  try {
    const saved = localStorage.getItem(TOOL_ORDER_STORAGE_KEY)
    if (!saved) return defaultOrder
    const parsed = JSON.parse(saved)
    if (Array.isArray(parsed)) {
      const valid = parsed.filter((id): id is ToolId =>
        TOOLS.some((t) => t.id === id)
      )
      const missing = defaultOrder.filter((id) => !valid.includes(id))
      return [...valid, ...missing]
    }
  } catch {
    // Ignore storage errors
  }
  return defaultOrder
}

function reorderIdList(
  list: ToolId[],
  draggedId: ToolId,
  targetId: ToolId,
  position: 'before' | 'after'
): ToolId[] {
  const withoutDragged = list.filter((id) => id !== draggedId)
  const targetIdx = withoutDragged.indexOf(targetId)
  if (targetIdx === -1) return list
  const insertIdx = position === 'before' ? targetIdx : targetIdx + 1
  return [
    ...withoutDragged.slice(0, insertIdx),
    draggedId,
    ...withoutDragged.slice(insertIdx),
  ]
}

function readStoredTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // Ignore storage errors
  }
  return 'dark'
}

const VIEW_OPTIONS: { id: ViewMode; label: string; icon: typeof Square }[] = [
  { id: 'single', label: '单栏', icon: Square },
  { id: 'split-2', label: '双栏', icon: Columns2 },
  { id: 'grid-4', label: '四格', icon: LayoutGrid },
]

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const initial = readStoredTheme()
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', initial === 'dark')
      document.documentElement.dataset.theme = initial
    }
    return initial
  })
  const [viewMode, setViewMode] = useState<ViewMode>('single')
  const {
    appVersion,
    updateVersion,
    isChecking,
    checkStatus,
    isUpdating,
    updateProgress,
    checkForUpdate,
    installUpdate,
  } = useAppUpdater()
  const [paneTools, setPaneTools] = useState<[PaneSlot, PaneSlot, PaneSlot, PaneSlot]>([
    'translator',
    null,
    null,
    null,
  ])
  const [activePaneIdx, setActivePaneIdx] = useState<number>(0)
  const [pinnedIds, setPinnedIds] = useState<ToolId[]>(() => {
    try {
      const saved = localStorage.getItem('prism-tools-pinned')
      if (!saved) return []
      const parsed = JSON.parse(saved)
      if (Array.isArray(parsed)) {
        return parsed.filter((id): id is ToolId =>
          TOOLS.some((t) => t.id === id)
        )
      }
    } catch {
      // Ignore storage errors
    }
    return []
  })
  const [toolOrder, setToolOrder] = useState<ToolId[]>(() => readStoredToolOrder())
  const orderedTools = React.useMemo(
    () =>
      toolOrder
        .map((id) => TOOLS.find((t) => t.id === id))
        .filter((t): t is (typeof TOOLS)[number] => Boolean(t)),
    [toolOrder]
  )
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false)
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('prism-tools-sidebar-width')
      if (saved) {
        const parsed = Number(saved)
        if (Number.isFinite(parsed) && parsed >= 192 && parsed <= 420) {
          return parsed
        }
      }
    } catch {
      // Ignore storage errors
    }
    return 260
  })
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false)
  const desktopSearchRef = useRef<HTMLInputElement>(null)
  const mobileSearchRef = useRef<HTMLInputElement>(null)
  const [searchTarget, setSearchTarget] = useState<'desktop' | 'mobile' | null>(null)
  const [isTauriWindow] = useState<boolean>(() => isTauriWindowAvailable())
  const [isWindowMaximized, setIsWindowMaximized] = useState<boolean>(false)
  const [isCapsuleFloating, setIsCapsuleFloating] = useState<boolean>(false)
  const prevWindowBoundsRef = useRef<{
    width: number
    height: number
    wasMaximized: boolean
  } | null>(null)
  const [draggingToolId, setDraggingToolId] = useState<ToolId | null>(null)
  const [dragOverPaneIdx, setDragOverPaneIdx] = useState<number | null>(null)
  const [sidebarDropTarget, setSidebarDropTarget] = useState<{
    toolId: ToolId
    group: 'pinned' | 'unpinned'
    position: 'before' | 'after'
  } | null>(null)
  const dragGhostRef = useRef<HTMLDivElement | null>(null)
  const dragCoordsRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const lastDragEndTimeRef = useRef<number>(0)
  const cleanupDragRef = useRef<(() => void) | null>(null)

  useEffect(() => () => cleanupDragRef.current?.(), [])

  const openToolSearch = React.useCallback(() => {
    if (window.matchMedia('(min-width: 48rem)').matches) {
      setIsSidebarCollapsed(false)
      setSearchTarget('desktop')
    } else {
      setMobileMenuOpen(true)
      setSearchTarget('mobile')
    }
  }, [])

  useEffect(() => {
    if (!searchTarget) return
    const input = searchTarget === 'desktop' ? desktopSearchRef.current : mobileSearchRef.current
    input?.focus()
    input?.select()
    setSearchTarget(null)
  }, [searchTarget])

  useEffect(() => {
    if (isCapsuleFloating) return
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        openToolSearch()
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [isCapsuleFloating, openToolSearch])

  useEffect(() => {
    void initFfmpegOnStartup()
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // Ignore storage errors
    }
  }, [theme])

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }

  const updateGhostPosition = (x: number, y: number) => {
    dragCoordsRef.current = { x, y }
    if (dragGhostRef.current) {
      dragGhostRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`
    }
  }

  const resolvePaneIdxAtPoint = (clientX: number, clientY: number): number | null => {
    if (typeof document === 'undefined') return null
    const elements = document.elementsFromPoint(clientX, clientY)
    for (const el of elements) {
      if (el instanceof HTMLElement && el.dataset.paneIdx !== undefined) {
        const parsed = Number(el.dataset.paneIdx)
        if (Number.isInteger(parsed)) return parsed
      }
    }
    return null
  }

  const resolveSidebarDropTargetAtPoint = (
    clientX: number,
    clientY: number,
    draggedId: ToolId,
    draggedGroup: 'pinned' | 'unpinned'
  ): { toolId: ToolId; group: 'pinned' | 'unpinned'; position: 'before' | 'after' } | null => {
    if (typeof document === 'undefined' || searchQuery.trim() !== '') return null
    const elements = document.elementsFromPoint(clientX, clientY)
    for (const el of elements) {
      if (el instanceof HTMLElement && el.dataset.sidebarToolId) {
        const targetId = el.dataset.sidebarToolId as ToolId
        const group = el.dataset.sidebarGroup as 'pinned' | 'unpinned' | undefined
        if (group !== draggedGroup || targetId === draggedId) return null
        const rect = el.getBoundingClientRect()
        const position = clientY < rect.top + rect.height / 2 ? 'before' : 'after'
        return { toolId: targetId, group, position }
      }
    }
    return null
  }

  const applySidebarReorder = (
    draggedId: ToolId,
    target: { toolId: ToolId; group: 'pinned' | 'unpinned'; position: 'before' | 'after' }
  ) => {
    if (target.group === 'pinned') {
      setPinnedIds((prev) => {
        const next = reorderIdList(prev, draggedId, target.toolId, target.position)
        try {
          localStorage.setItem('prism-tools-pinned', JSON.stringify(next))
        } catch {
          // Ignore storage errors
        }
        return next
      })
    } else {
      setToolOrder((prev) => {
        const next = reorderIdList(prev, draggedId, target.toolId, target.position)
        try {
          localStorage.setItem(TOOL_ORDER_STORAGE_KEY, JSON.stringify(next))
        } catch {
          // Ignore storage errors
        }
        return next
      })
    }
  }

  const handleToolPointerDown = (
    toolId: ToolId,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e.button !== 0) return

    cleanupDragRef.current?.()
    const startX = e.clientX
    const startY = e.clientY
    const draggedGroup: 'pinned' | 'unpinned' = pinnedIds.includes(toolId)
      ? 'pinned'
      : 'unpinned'
    let hasMoved = false

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      window.removeEventListener('blur', onPointerCancel)
      window.removeEventListener('keydown', onEscape)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      cleanupDragRef.current = null
    }

    const resetDragState = () => {
      setDraggingToolId(null)
      setDragOverPaneIdx(null)
      setSidebarDropTarget(null)
    }

    const onPointerMove = (moveEvent: PointerEvent) => {
      if (!hasMoved) {
        const dist = Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY)
        if (dist < 6) return
        hasMoved = true
        updateGhostPosition(moveEvent.clientX, moveEvent.clientY)
        setDraggingToolId(toolId)
        document.body.style.cursor = 'grabbing'
        document.body.style.userSelect = 'none'
      } else {
        updateGhostPosition(moveEvent.clientX, moveEvent.clientY)
      }

      const nextSidebarTarget = resolveSidebarDropTargetAtPoint(
        moveEvent.clientX,
        moveEvent.clientY,
        toolId,
        draggedGroup
      )
      if (nextSidebarTarget) {
        setSidebarDropTarget((prev) =>
          prev?.toolId === nextSidebarTarget.toolId &&
          prev?.group === nextSidebarTarget.group &&
          prev?.position === nextSidebarTarget.position
            ? prev
            : nextSidebarTarget
        )
        setDragOverPaneIdx(null)
        return
      }

      setSidebarDropTarget(null)
      if (viewMode !== 'single') {
        const nextPaneIdx = resolvePaneIdxAtPoint(moveEvent.clientX, moveEvent.clientY)
        setDragOverPaneIdx((prev) => (prev === nextPaneIdx ? prev : nextPaneIdx))
      }
    }

    const onPointerUp = (upEvent: PointerEvent) => {
      cleanup()
      if (!hasMoved) return

      lastDragEndTimeRef.current = performance.now()
      const dropSidebarTarget = resolveSidebarDropTargetAtPoint(
        upEvent.clientX,
        upEvent.clientY,
        toolId,
        draggedGroup
      )
      const dropPaneIdx =
        !dropSidebarTarget && viewMode !== 'single'
          ? resolvePaneIdxAtPoint(upEvent.clientX, upEvent.clientY)
          : null

      resetDragState()

      if (dropSidebarTarget) {
        applySidebarReorder(toolId, dropSidebarTarget)
      } else if (dropPaneIdx !== null) {
        setActivePaneIdx(dropPaneIdx)
        updatePaneTool(dropPaneIdx, toolId)
      }
    }

    const onPointerCancel = () => {
      cleanup()
      if (hasMoved) {
        lastDragEndTimeRef.current = performance.now()
      }
      resetDragState()
    }

    const onEscape = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        onPointerCancel()
      }
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('blur', onPointerCancel)
    window.addEventListener('keydown', onEscape)
    cleanupDragRef.current = cleanup
  }

  const handleResizeSidebarWidth = (nextWidth: number) => {
    setSidebarWidth(nextWidth)
    try {
      localStorage.setItem('prism-tools-sidebar-width', String(nextWidth))
    } catch {
      // Ignore storage errors
    }
  }

  const draggingTool = draggingToolId
    ? (TOOLS.find((t) => t.id === draggingToolId) ?? null)
    : null

  const handleTogglePin = (id: ToolId) => {
    setPinnedIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id]
      try {
        localStorage.setItem('prism-tools-pinned', JSON.stringify(next))
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }

  const isIndexVisible = (idx: number, mode: ViewMode) => {
    if (mode === 'single') return idx === 0
    if (mode === 'split-2') return idx < 2
    return idx < 4
  }

  const safeActiveIdx =
    viewMode === 'single'
      ? 0
      : viewMode === 'split-2' && activePaneIdx > 1
        ? 0
        : activePaneIdx

  const activeToolId = paneTools[safeActiveIdx]
  const activeTool = activeToolId ? (TOOLS.find((t) => t.id === activeToolId) ?? null) : null
  const ActiveIcon = activeTool?.icon ?? Plus

  const updatePaneTool = (paneIndex: number, toolId: PaneSlot) => {
    setPaneTools((prev) => {
      const next = [...prev] as [PaneSlot, PaneSlot, PaneSlot, PaneSlot]
      next[paneIndex] = toolId
      return next
    })
  }

  const handleSelectTool = (id: ToolId) => {
    if (performance.now() - lastDragEndTimeRef.current < 120) return
    updatePaneTool(safeActiveIdx, id)
    setMobileMenuOpen(false)
  }

  const handleChangeViewMode = (mode: ViewMode) => {
    if (mode === viewMode) return
    cleanupDragRef.current?.()
    setDraggingToolId(null)
    setDragOverPaneIdx(null)

    if (mode === 'single') {
      const fallbackTool =
        paneTools[safeActiveIdx] ??
        paneTools.find((t): t is ToolId => t !== null) ??
        'translator'
      setPaneTools([fallbackTool, null, null, null])
      setActivePaneIdx(0)
      setViewMode('single')
      return
    }

    if (viewMode === 'single') {
      const currentTool = paneTools[0] ?? 'translator'
      setPaneTools([currentTool, null, null, null])
      setActivePaneIdx(1)
      setViewMode(mode)
      return
    }

    // Switching between split-2 and grid-4
    if (mode === 'split-2') {
      setPaneTools((prev) => [prev[0], prev[1], null, null])
      if (activePaneIdx > 1) {
        setActivePaneIdx(0)
      }
    }
    setViewMode(mode)
  }

  const handleExpandPaneToSingle = (paneIndex: number) => {
    const selected = paneTools[paneIndex]
    if (!selected) return
    setPaneTools([selected, null, null, null])
    setActivePaneIdx(0)
    setViewMode('single')
  }

  const enterFloatingCapsule = async () => {
    document.documentElement.classList.add('capsule-mini')
    setIsCapsuleFloating(true)

    if (!isTauriWindowAvailable()) return
    try {
      const win = getCurrentWindow()
      const wasMaximized = await win.isMaximized()
      const dpr = window.devicePixelRatio || 1
      let width = 1120
      let height = 740
      if (!wasMaximized) {
        const inner = await win.innerSize()
        width = Math.max(720, Math.round(inner.width / dpr))
        height = Math.max(540, Math.round(inner.height / dpr))
      }
      prevWindowBoundsRef.current = { width, height, wasMaximized }

      if (wasMaximized) {
        await win.unmaximize()
      }
      await win.setShadow(false)
      await win.setResizable(false)
      await win.setMinSize(new LogicalSize(320, 102))
      await win.setSize(new LogicalSize(560, 171))
      await win.setAlwaysOnTop(true)
    } catch {
      // Ignore window resize errors in restricted environments
    }
  }

  const exitFloatingCapsule = async () => {
    document.documentElement.classList.remove('capsule-mini')
    setIsCapsuleFloating(false)

    if (!isTauriWindowAvailable()) return
    try {
      const win = getCurrentWindow()
      await win.setAlwaysOnTop(false)
      await win.setShadow(isMacOS())
      await win.setResizable(true)
      await win.setMinSize(new LogicalSize(720, 540))
      const prev = prevWindowBoundsRef.current
      await win.setSize(new LogicalSize(prev?.width ?? 1120, prev?.height ?? 740))
      await win.center()
      if (prev?.wasMaximized) {
        await win.maximize()
      }
    } catch {
      // Ignore window restore errors
    }
  }

  useEffect(() => {
    if (!isTauriWindow) return
    document.documentElement.classList.add('tauri-rounded')
    const appWindow = getCurrentWindow()
    let unlisten: (() => void) | null = null

    const syncMaximized = async () => {
      try {
        setIsWindowMaximized(await appWindow.isMaximized())
      } catch {
        // Ignore window state query errors
      }
    }

    void syncMaximized()
    void appWindow
      .onResized(() => {
        void syncMaximized()
      })
      .then((fn) => {
        unlisten = fn
      })
      .catch(() => {})

    return () => {
      document.documentElement.classList.remove('tauri-rounded')
      unlisten?.()
    }
  }, [isTauriWindow])

  if (isCapsuleFloating) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-transparent p-0 overflow-hidden">
        <div className="w-full h-full flex items-center justify-center">
          <LifeTimerTool
            floatingCapsule
            onExitFloatingCapsule={() => void exitFloatingCapsule()}
          />
        </div>
      </div>
    )
  }

  const sidebarProps = {
    tools: orderedTools,
    activeToolId,
    onSelectTool: handleSelectTool,
    pinnedIds,
    onTogglePin: handleTogglePin,
    searchQuery,
    onSearchChange: setSearchQuery,
    onOpenSearch: openToolSearch,
    isMultiView: viewMode !== 'single',
    draggingToolId,
    sidebarDropTarget,
    onToolPointerDown: handleToolPointerDown,
    theme,
    onToggleTheme: handleToggleTheme,
    appVersion,
    updateVersion,
    isChecking,
    checkStatus,
    isUpdating,
    updateProgress,
    onCheckUpdate: () => void checkForUpdate(),
    onInstallUpdate: () => void installUpdate(),
  } satisfies Omit<React.ComponentProps<typeof Sidebar>, 'searchInputRef'>

  return (
    <div
      className={`h-full w-full flex bg-[var(--ui-background)] text-[var(--ui-text-primary)] dark:bg-[var(--ui-background)] dark:text-[var(--ui-text-primary)] overflow-hidden ${
        isTauriWindow && !isWindowMaximized
          ? 'rounded-xl border border-[var(--ui-border-subtle)]/80 dark:border-white/[0.08]'
          : ''
      }`}
    >
      {/* Permanent Left Vertical Sidebar on Desktop */}
      <div className="hidden md:flex relative z-20 h-full shrink-0">
        <Sidebar
          {...sidebarProps}
          searchInputRef={desktopSearchRef}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((v) => !v)}
          width={sidebarWidth}
          onResizeWidth={handleResizeSidebarWidth}
        />
      </div>

      {/* Compact Viewport Slide-Over Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/35 dark:bg-black/65 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 h-full flex">
            <Sidebar {...sidebarProps} searchInputRef={mobileSearchRef} />
            <Button
              isIconOnly
              size="sm"
              variant="secondary"
              onPress={() => setMobileMenuOpen(false)}
              aria-label="关闭侧边栏"
              className="m-2 h-8 w-8 rounded-lg bg-white border border-[var(--ui-border-subtle)] text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:bg-[var(--ui-surface-tinted)] dark:border-white/[0.10] dark:text-[var(--ui-text-secondary)] dark:hover:text-white shadow"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Right Tool Workspace */}
      <main className="flex-1 min-w-0 h-full flex flex-col bg-[var(--ui-background)] dark:bg-[var(--ui-background)] overflow-hidden">
        {/* Minimal Top Header with Top-Right View Mode Switcher & Custom Window Controls */}
        <header
          data-tauri-drag-region
          onMouseDown={handleWindowDragMouseDown}
          className="h-13 shrink-0 px-5 border-b border-[var(--ui-border-subtle)]/80 bg-[var(--ui-background)]/85 dark:border-white/[0.07] dark:bg-[var(--ui-background)]/85 backdrop-blur-md flex items-center justify-between gap-3 select-none"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <MacTrafficLights className="md:hidden mr-1" />
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              onPress={() => setMobileMenuOpen(true)}
              aria-label="打开侧边栏"
              className="md:hidden w-8 h-8 -ml-1.5 rounded-lg text-[var(--ui-text-secondary)] hover:bg-[var(--ui-surface-selected)]/70 dark:text-[var(--ui-text-placeholder)] dark:hover:bg-white/[0.07]"
            >
              <Menu className="w-4 h-4" />
            </Button>

            <span
              className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
                activeTool
                  ? activeTool.accentClass
                  : 'bg-[var(--ui-surface-tinted)] text-[var(--ui-text-secondary)] ring-1 ring-neutral-200 dark:bg-white/[0.05] dark:text-[var(--ui-text-secondary)] dark:ring-white/[0.08]'
              }`}
            >
              <ActiveIcon className="w-4 h-4" />
            </span>
            <h1 className="text-[14px] font-medium tracking-tight text-[var(--ui-text-primary)] dark:text-[var(--ui-text-primary)] truncate">
              {viewMode === 'single'
                ? (activeTool?.name ?? '翻译')
                : `窗格 ${safeActiveIdx + 1} · ${activeTool ? activeTool.name : '空'}`}
            </h1>
          </div>

          {/* Top-Right Layout Switcher + Custom Window Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <Tabs.Root
              selectedKey={viewMode}
              onSelectionChange={(key) => handleChangeViewMode(key as ViewMode)}
              className="shrink-0"
            >
              <Tabs.List
                aria-label="布局"
                className="inline-flex items-center p-0.5 rounded-lg bg-[var(--ui-surface-selected)]/65 border border-[var(--ui-border-subtle)]/90 dark:bg-[var(--ui-surface-tinted)] dark:border-white/[0.07] gap-0.5"
              >
                {VIEW_OPTIONS.map((option) => {
                  const OptionIcon = option.icon
                  return (
                    <Tabs.Tab
                      key={option.id}
                      id={option.id}
                      aria-label={option.label}
                      className="relative z-10 inline-flex items-center gap-1.5 w-auto whitespace-nowrap shrink-0 h-6 px-2.5 rounded-md text-[12px] font-medium text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] data-[selected=true]:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-secondary)] dark:hover:text-[var(--ui-text-primary)] dark:data-[selected=true]:text-[var(--ui-text-primary)] transition-colors"
                    >
                      <OptionIcon className="w-3.5 h-3.5 relative z-10" />
                      <span className="hidden sm:inline relative z-10">{option.label}</span>
                      <Tabs.Indicator className="rounded-md bg-[var(--ui-surface-selected)] shadow-2xs dark:bg-[var(--ui-surface-selected)]" />
                    </Tabs.Tab>
                  )
                })}
              </Tabs.List>
            </Tabs.Root>
            <WindowControls />
          </div>
        </header>

        {/* Workspace Canvas (Single / Dual Column / 4-Grid) */}
        <section
          className={`flex-1 min-h-0 overflow-y-auto ${
            viewMode === 'single'
              ? 'p-4 sm:p-5'
              : viewMode === 'grid-4'
                ? 'p-2.5 sm:p-3 md:overflow-hidden'
                : 'p-3'
          }`}
        >
          <div
            className={
              viewMode === 'single'
                ? 'max-w-5xl mx-auto h-full grid grid-cols-1'
                : viewMode === 'split-2'
                  ? 'h-full min-h-[500px] md:min-h-0 grid grid-cols-1 md:grid-cols-2 gap-3 auto-rows-fr'
                  : 'h-full min-h-[660px] md:min-h-0 grid grid-cols-1 md:grid-cols-2 md:grid-rows-2 gap-2.5'
            }
          >
            {paneTools.map((toolId, idx) => {
              const visible = isIndexVisible(idx, viewMode)
              const isMulti = viewMode !== 'single'
              const isFocused = idx === safeActiveIdx
              const isCompact = viewMode === 'grid-4'
              const isEmpty = toolId === null
              const paneTool = toolId ? (TOOLS.find((t) => t.id === toolId) ?? null) : null
              const isDropTargetActive = isMulti && draggingTool !== null
              const isEmptyDropActive = isDropTargetActive && isEmpty
              const isDragHovered = isDropTargetActive && dragOverPaneIdx === idx

              return (
                <div
                  key={`slot-${idx}-${toolId ?? 'empty'}`}
                  data-pane-idx={visible ? idx : undefined}
                  onPointerDownCapture={() => setActivePaneIdx(idx)}
                  onFocusCapture={() => setActivePaneIdx(idx)}
                  className={
                    !visible
                      ? 'hidden'
                      : isMulti
                        ? `flex flex-col min-h-0 h-full rounded-xl transition-colors duration-150 overflow-hidden ${
                            isEmpty
                              ? isDragHovered && draggingTool
                                ? draggingTool.theme.dropHoveredEmpty
                                : isEmptyDropActive && draggingTool
                                  ? draggingTool.theme.dropTargetEmpty
                                  : `border border-dashed ${
                                      isFocused
                                        ? 'bg-neutral-900/[0.015] border-[var(--ui-action-focus)] dark:bg-white/[0.015]'
                                        : 'bg-white/60 border-[var(--ui-border-subtle)] hover:border-[var(--ui-border-control)] dark:bg-[var(--ui-surface-card)]/60 dark:border-white/[0.10] dark:hover:border-white/[0.20]'
                                    }`
                              : `bg-white border shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[var(--ui-surface-card)] dark:shadow-none ${
                                  isDragHovered && draggingTool
                                    ? draggingTool.theme.dropHoveredOccupied
                                    : isFocused && paneTool
                                      ? paneTool.theme.paneFocused
                                      : 'border-[var(--ui-border-subtle)]/90 hover:border-[var(--ui-border-control)] dark:border-white/[0.08] dark:hover:border-white/[0.15]'
                                }`
                          }`
                        : 'flex flex-col min-h-0 h-full'
                  }
                >
                  {/* Per-Pane Compact Header Bar (only when pane has a tool in Dual & Quad modes) */}
                  {isMulti && !isEmpty && paneTool && (
                    <div className="h-8 px-2.5 shrink-0 border-b border-[var(--ui-border-subtle)]/80 bg-[var(--ui-background)]/70 dark:border-white/[0.07] dark:bg-[var(--ui-sidebar)] flex items-center justify-between gap-2 select-none">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {(() => {
                          const PaneIcon = paneTool.icon
                          return (
                            <span
                              className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${paneTool.accentClass}`}
                            >
                              <PaneIcon className="w-3 h-3" />
                            </span>
                          )
                        })()}
                        <span className="text-[12px] font-medium text-[var(--ui-text-primary)] dark:text-[var(--ui-text-secondary)] truncate">
                          {paneTool.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Tooltip.Root delay={300}>
                          <Button
                            isIconOnly
                            size="sm"
                            variant="ghost"
                            onPress={() => handleExpandPaneToSingle(idx)}
                            aria-label={`展开窗格 ${idx + 1} · ${paneTool.name}`}
                            className="w-6 h-6 min-w-6 rounded-md text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/60 dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:bg-white/[0.07]"
                          >
                            <Maximize2 className="w-3 h-3" />
                          </Button>
                          <Tooltip.Content placement="bottom" offset={6}>
                            展开
                          </Tooltip.Content>
                        </Tooltip.Root>
                        <Tooltip.Root delay={300}>
                          <Button
                            isIconOnly
                            size="sm"
                            variant="ghost"
                            onPress={() => {
                              setActivePaneIdx(idx)
                              updatePaneTool(idx, null)
                            }}
                            aria-label={`关闭窗格 ${idx + 1} · ${paneTool.name}`}
                            className="w-6 h-6 min-w-6 rounded-md text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/60 dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:bg-white/[0.07]"
                          >
                            <X className="w-3 h-3" />
                          </Button>
                          <Tooltip.Content placement="bottom" offset={6}>
                            关闭
                          </Tooltip.Content>
                        </Tooltip.Root>
                      </div>
                    </div>
                  )}

                  {/* Tool Instance or Empty Pane Placeholder */}
                  <div className="flex-1 min-h-0">
                    {isEmpty ? (
                      isEmptyDropActive && draggingTool ? (
                        <div className="h-full w-full flex flex-col items-center justify-center p-4 select-none pointer-events-none">
                          {(() => {
                            const DragIcon = draggingTool.icon
                            return (
                              <span
                                className={`w-9 h-9 rounded-lg flex items-center justify-center mb-2.5 transition-transform duration-150 ${
                                  isDragHovered ? 'scale-110' : ''
                                } ${draggingTool.accentClass}`}
                              >
                                <DragIcon className="w-4.5 h-4.5" />
                              </span>
                            )
                          })()}
                          <span
                            className={`text-[12.5px] font-medium transition-colors ${
                              isDragHovered
                                ? 'text-[var(--ui-text-primary)] dark:text-white'
                                : 'text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-secondary)]'
                            }`}
                          >
                            {isDragHovered ? `松开打开「${draggingTool.name}」` : draggingTool.name}
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`为窗格 ${idx + 1} 选择工具`}
                          onClick={openToolSearch}
                          className="h-full w-full flex flex-col items-center justify-center rounded-xl p-4 select-none hover:bg-[var(--ui-action-wash)]/40 transition-colors focus-visible:-outline-offset-2"
                        >
                          <AppLogo size={36} className="rounded-lg mb-2.5 opacity-80" />
                          <span className="text-[12px] text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-placeholder)]">
                            选择或拖入工具
                          </span>
                        </button>
                      )
                    ) : toolId === 'translator' ? (
                      <TranslatorTool
                        compact={isCompact}
                        embedded={isMulti}
                        autoFocusInput={viewMode === 'single' && visible}
                      />
                    ) : toolId === 'calculator' ? (
                      <CalculatorTool
                        compact={isCompact}
                        embedded={isMulti}
                        isActivePane={visible && isFocused}
                      />
                    ) : toolId === 'lottie-preview' ? (
                      <LottiePreviewTool
                        compact={isCompact}
                        embedded={isMulti}
                      />
                    ) : toolId === 'image-compress' ? (
                      <ImageCompressTool
                        compact={isCompact}
                        embedded={isMulti}
                        isActivePane={visible && isFocused}
                      />
                    ) : toolId === 'image-convert' ? (
                      <ImageConvertTool
                        compact={isCompact}
                        embedded={isMulti}
                        isActivePane={visible && isFocused}
                      />
                    ) : toolId === 'video-compress' ? (
                      <VideoCompressTool
                        compact={isCompact}
                        embedded={isMulti}
                      />
                    ) : toolId === 'video-convert' ? (
                      <VideoConvertTool
                        compact={isCompact}
                        embedded={isMulti}
                      />
                    ) : toolId === 'life-timer' ? (
                      <LifeTimerTool
                        compact={isCompact}
                        embedded={isMulti}
                        onEnterFloatingCapsule={() => void enterFloatingCapsule()}
                      />
                    ) : (
                      <FramesToMsTool
                        compact={isCompact}
                        embedded={isMulti}
                      />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </main>

      {/* Floating Drag Ghost Preview */}
      {draggingTool && (
        <div
          ref={dragGhostRef}
          style={{
            transform: `translate3d(${dragCoordsRef.current.x}px, ${dragCoordsRef.current.y}px, 0) translate(-50%, -50%)`,
          }}
          className="fixed left-0 top-0 z-50 pointer-events-none select-none will-change-transform flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/95 border border-[var(--ui-border-subtle)] dark:bg-[var(--ui-surface-card)]/95 dark:border-white/[0.16] shadow-xl backdrop-blur-md"
        >
          {(() => {
            const GhostIcon = draggingTool.icon
            return (
              <span
                className={`w-6 h-6 rounded-md flex items-center justify-center ${draggingTool.accentClass}`}
              >
                <GhostIcon className="w-3.5 h-3.5" />
              </span>
            )
          })()}
          <span className="text-[13px] font-medium text-[var(--ui-text-primary)] dark:text-white">
            {draggingTool.name}
          </span>
        </div>
      )}
    </div>
  )
}
