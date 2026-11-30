import React, { useState, useEffect, useRef } from 'react'
import { Menu, X, Square, Columns2, LayoutGrid, Maximize2, Plus } from 'lucide-react'
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window'
import { TOOLS, ToolId } from './types/tools'
import { Sidebar } from './components/Sidebar'
import { AppLogo } from './components/AppLogo'
import {
  MacTrafficLights,
  WindowControls,
  handleWindowDragMouseDown,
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
import { LifeTimerTool } from './components/tools/LifeTimerTool'

type ViewMode = 'single' | 'split-2' | 'grid-4'
type PaneSlot = ToolId | null
type ThemeMode = 'dark' | 'light'

const THEME_STORAGE_KEY = 'prism-tools-theme'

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
  const dragGhostRef = useRef<HTMLDivElement | null>(null)
  const dragCoordsRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const lastDragEndTimeRef = useRef<number>(0)
  const cleanupDragRef = useRef<(() => void) | null>(null)

  useEffect(() => () => cleanupDragRef.current?.(), [])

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

  const handleToolPointerDown = (
    toolId: ToolId,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (viewMode === 'single' || e.button !== 0) return

    cleanupDragRef.current?.()
    const startX = e.clientX
    const startY = e.clientY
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

      const nextPaneIdx = resolvePaneIdxAtPoint(moveEvent.clientX, moveEvent.clientY)
      setDragOverPaneIdx((prev) => (prev === nextPaneIdx ? prev : nextPaneIdx))
    }

    const onPointerUp = (upEvent: PointerEvent) => {
      cleanup()
      if (!hasMoved) return

      lastDragEndTimeRef.current = performance.now()
      const dropIdx = resolvePaneIdxAtPoint(upEvent.clientX, upEvent.clientY)
      resetDragState()
      if (dropIdx !== null) {
        setActivePaneIdx(dropIdx)
        updatePaneTool(dropIdx, toolId)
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

  // Global Cmd/Ctrl + 1..2 tool navigation shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) {
        const num = parseInt(e.key, 10)
        if (num >= 1 && num <= TOOLS.length) {
          e.preventDefault()
          updatePaneTool(safeActiveIdx, TOOLS[num - 1].id)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [safeActiveIdx])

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
      await win.setShadow(true)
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

  return (
    <div
      className={`h-full w-full flex bg-[#F7F8FA] text-neutral-900 dark:bg-[#09090B] dark:text-neutral-100 overflow-hidden ${
        isTauriWindow && !isWindowMaximized
          ? 'rounded-xl border border-neutral-200/80 dark:border-white/[0.08]'
          : ''
      }`}
    >
      {/* Permanent Left Vertical Sidebar on Desktop */}
      <div className="hidden md:flex relative z-20 h-full shrink-0">
        <Sidebar
          tools={TOOLS}
          activeToolId={activeToolId}
          onSelectTool={handleSelectTool}
          pinnedIds={pinnedIds}
          onTogglePin={handleTogglePin}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed((v) => !v)}
          width={sidebarWidth}
          onResizeWidth={handleResizeSidebarWidth}
          isMultiView={viewMode !== 'single'}
          draggingToolId={draggingToolId}
          onToolPointerDown={handleToolPointerDown}
          theme={theme}
          onToggleTheme={handleToggleTheme}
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
            <Sidebar
              tools={TOOLS}
              activeToolId={activeToolId}
              onSelectTool={handleSelectTool}
              pinnedIds={pinnedIds}
              onTogglePin={handleTogglePin}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              isMultiView={viewMode !== 'single'}
              draggingToolId={draggingToolId}
              onToolPointerDown={handleToolPointerDown}
              theme={theme}
              onToggleTheme={handleToggleTheme}
            />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="关闭侧边栏"
              className="m-2 h-8 w-8 rounded-lg bg-white border border-neutral-200 text-neutral-700 hover:text-neutral-950 dark:bg-[#121216] dark:border-white/[0.10] dark:text-neutral-200 dark:hover:text-white flex items-center justify-center shadow"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Right Tool Workspace */}
      <main className="flex-1 min-w-0 h-full flex flex-col bg-[#F7F8FA] dark:bg-[#09090B] overflow-hidden">
        {/* Minimal Top Header with Top-Right View Mode Switcher & Custom Window Controls */}
        <header
          data-tauri-drag-region
          onMouseDown={handleWindowDragMouseDown}
          className="h-13 shrink-0 px-5 border-b border-neutral-200/80 bg-[#F7F8FA]/85 dark:border-white/[0.07] dark:bg-[#09090B]/85 backdrop-blur-md flex items-center justify-between gap-3 select-none"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <MacTrafficLights className="md:hidden mr-1" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="打开侧边栏"
              className="md:hidden p-1.5 -ml-1.5 rounded-lg text-neutral-600 hover:bg-neutral-200/70 dark:text-neutral-300 dark:hover:bg-white/[0.07]"
            >
              <Menu className="w-4 h-4" />
            </button>

            <span
              className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
                activeTool
                  ? activeTool.accentClass
                  : 'bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200 dark:bg-white/[0.05] dark:text-neutral-400 dark:ring-white/[0.08]'
              }`}
            >
              <ActiveIcon className="w-4 h-4" />
            </span>
            <h1 className="text-[14px] font-medium tracking-tight text-neutral-900 dark:text-neutral-100 truncate">
              {viewMode === 'single'
                ? (activeTool?.name ?? '翻译')
                : `窗格 ${safeActiveIdx + 1} · ${activeTool ? activeTool.name : '空'}`}
            </h1>
          </div>

          {/* Top-Right Layout Switcher + Custom Window Controls */}
          <div className="flex items-center gap-1 shrink-0">
            <div
              role="group"
              aria-label="布局"
              className="inline-flex items-center p-0.5 rounded-lg bg-neutral-200/65 border border-neutral-200/90 dark:bg-[#121216] dark:border-white/[0.07] shrink-0"
            >
              {VIEW_OPTIONS.map((option) => {
                const OptionIcon = option.icon
                const isSelected = viewMode === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => handleChangeViewMode(option.id)}
                    title={option.label}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium transition-all ${
                      isSelected
                        ? 'bg-white text-neutral-950 shadow-2xs dark:bg-white/[0.12] dark:text-white'
                        : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-neutral-100'
                    }`}
                  >
                    <OptionIcon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{option.label}</span>
                  </button>
                )
              })}
            </div>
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
                  onMouseDown={() => setActivePaneIdx(idx)}
                  className={
                    !visible
                      ? 'hidden'
                      : isMulti
                        ? `flex flex-col min-h-0 h-full rounded-xl transition-all overflow-hidden ${
                            isEmpty
                              ? isDragHovered && draggingTool
                                ? draggingTool.theme.dropHoveredEmpty
                                : isEmptyDropActive && draggingTool
                                  ? draggingTool.theme.dropTargetEmpty
                                  : `border border-dashed ${
                                      isFocused
                                        ? 'bg-neutral-900/[0.015] border-neutral-400 ring-1 ring-[#0891B2]/20 dark:bg-white/[0.015] dark:border-white/25 dark:ring-[#22D3EE]/20'
                                        : 'bg-white/60 border-neutral-200 hover:border-neutral-400 dark:bg-[#111115]/60 dark:border-white/[0.10] dark:hover:border-white/[0.20]'
                                    }`
                              : `bg-white border shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#111115] dark:shadow-none ${
                                  isDragHovered && draggingTool
                                    ? draggingTool.theme.dropHoveredOccupied
                                    : isFocused && paneTool
                                      ? paneTool.theme.paneFocused
                                      : 'border-neutral-200/90 hover:border-neutral-300 dark:border-white/[0.08] dark:hover:border-white/[0.15]'
                                }`
                          }`
                        : 'flex flex-col min-h-0 h-full'
                  }
                >
                  {/* Per-Pane Compact Header Bar (only when pane has a tool in Dual & Quad modes) */}
                  {isMulti && !isEmpty && paneTool && (
                    <div className="h-8 px-2.5 shrink-0 border-b border-neutral-200/80 bg-neutral-50/70 dark:border-white/[0.07] dark:bg-[#0D0D10] flex items-center justify-between gap-2 select-none">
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
                        <span className="text-[12px] font-medium text-neutral-800 dark:text-neutral-200 truncate">
                          {paneTool.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleExpandPaneToSingle(idx)
                          }}
                          title="展开"
                          className="p-1 rounded-md text-neutral-500 hover:text-neutral-950 hover:bg-neutral-200/60 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.07] transition-colors"
                        >
                          <Maximize2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setActivePaneIdx(idx)
                            updatePaneTool(idx, null)
                          }}
                          title="关闭"
                          className="p-1 rounded-md text-neutral-500 hover:text-neutral-950 hover:bg-neutral-200/60 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.07] transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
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
                                ? 'text-neutral-950 dark:text-white'
                                : 'text-neutral-600 dark:text-neutral-400'
                            }`}
                          >
                            {isDragHovered ? `松开打开「${draggingTool.name}」` : draggingTool.name}
                          </span>
                        </div>
                      ) : (
                        <div className="h-full w-full flex flex-col items-center justify-center p-4 select-none">
                          <AppLogo size={36} className="rounded-lg mb-2.5 opacity-80" />
                          <span className="text-[12px] text-neutral-500 dark:text-neutral-500">
                            选择或拖入工具
                          </span>
                        </div>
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
          className="fixed left-0 top-0 z-50 pointer-events-none select-none will-change-transform flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/95 border border-neutral-200 dark:bg-[#18181C]/95 dark:border-white/[0.16] shadow-xl backdrop-blur-md"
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
          <span className="text-[13px] font-medium text-neutral-900 dark:text-white">
            {draggingTool.name}
          </span>
        </div>
      )}
    </div>
  )
}
