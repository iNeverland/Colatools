import { useState, useEffect } from 'react'
import { Menu, X, Square, Columns2, LayoutGrid, Maximize2, Plus } from 'lucide-react'
import { TOOLS, ToolId } from './types/tools'
import { Sidebar } from './components/Sidebar'
import { AppLogo } from './components/AppLogo'
import { TranslatorTool } from './components/tools/TranslatorTool'
import { CalculatorTool } from './components/tools/CalculatorTool'

type ViewMode = 'single' | 'split-2' | 'grid-4'
type PaneSlot = ToolId | null

const VIEW_OPTIONS: { id: ViewMode; label: string; icon: typeof Square }[] = [
  { id: 'single', label: '单视图', icon: Square },
  { id: 'split-2', label: '双栏', icon: Columns2 },
  { id: 'grid-4', label: '四宫格', icon: LayoutGrid },
]

export default function App() {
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
    return 240
  })
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false)
  const [draggingToolId, setDraggingToolId] = useState<ToolId | null>(null)
  const [dragOverPaneIdx, setDragOverPaneIdx] = useState<number | null>(null)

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
    updatePaneTool(safeActiveIdx, id)
    setMobileMenuOpen(false)
  }

  const handleChangeViewMode = (mode: ViewMode) => {
    if (mode === viewMode) return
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

  return (
    <div className="h-full w-full flex bg-[#0F1115] text-slate-100 overflow-hidden">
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
          onDragToolStart={(id) => setDraggingToolId(id)}
          onDragToolEnd={() => {
            setDraggingToolId(null)
            setDragOverPaneIdx(null)
          }}
        />
      </div>

      {/* Compact Viewport Slide-Over Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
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
              onDragToolStart={(id) => setDraggingToolId(id)}
              onDragToolEnd={() => {
                setDraggingToolId(null)
                setDragOverPaneIdx(null)
              }}
            />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="关闭侧边栏"
              className="m-2 h-8 w-8 rounded-lg bg-[#161922] border border-white/[0.12] text-slate-200 hover:text-[#FB7185] flex items-center justify-center shadow"
            >
              <X className="w-4 h-4" />
            </button>
        </div>
        </div>
      )}

      {/* Right Tool Workspace */}
      <main className="flex-1 min-w-0 h-full flex flex-col bg-[#0F1115] overflow-hidden">
        {/* Minimal Top Header with Top-Right View Mode Switcher */}
        <header className="h-12 shrink-0 px-5 border-b border-white/[0.08] bg-[#0F1115]/90 backdrop-blur-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="打开侧边栏"
              className="md:hidden p-1.5 -ml-1.5 rounded-lg text-slate-200 hover:bg-white/[0.08]"
            >
              <Menu className="w-4 h-4" />
            </button>

            <span
              className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                activeTool
                  ? activeTool.accentClass
                  : 'bg-[#171B24] text-slate-300 ring-1 ring-white/[0.10]'
              }`}
            >
              <ActiveIcon className="w-3.5 h-3.5" />
            </span>
            <h1 className="text-[14px] font-semibold tracking-tight text-white truncate">
              {viewMode === 'single'
                ? (activeTool?.name ?? '翻译')
                : `窗格 ${safeActiveIdx + 1} · ${activeTool ? activeTool.name : '未选择'}`}
            </h1>
          </div>

          {/* Top-Right Layout Switcher: Single / Dual / Quad */}
          <div
            role="group"
            aria-label="视图分栏模式"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#151820] border border-white/[0.10] shrink-0"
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
                      ? 'bg-[#06B6D4]/18 text-[#22D3EE] ring-1 ring-[#06B6D4]/40 shadow-2xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <OptionIcon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{option.label}</span>
                </button>
              )
            })}
          </div>
        </header>

        {/* Workspace Canvas (Single / Dual Column / 4-Grid) */}
        <section
          className={`flex-1 min-h-0 overflow-y-auto ${
            viewMode === 'single' ? 'p-5 sm:p-6' : 'p-3.5 sm:p-4'
          }`}
        >
          <div
            className={
              viewMode === 'single'
                ? 'max-w-5xl mx-auto h-full grid grid-cols-1'
                : viewMode === 'split-2'
                  ? 'h-full min-h-[500px] grid grid-cols-1 md:grid-cols-2 gap-3.5 auto-rows-fr'
                  : 'h-full min-h-[560px] grid grid-cols-1 md:grid-cols-2 md:grid-rows-2 gap-3'
            }
          >
            {paneTools.map((toolId, idx) => {
              const visible = isIndexVisible(idx, viewMode)
              const isMulti = viewMode !== 'single'
              const isFocused = idx === safeActiveIdx
              const isCompact = viewMode === 'grid-4'
              const isEmpty = toolId === null
              const isCalc = toolId === 'calculator'
              const isDropTargetActive = isMulti && isEmpty && draggingTool !== null
              const isDragHovered = isDropTargetActive && dragOverPaneIdx === idx
              const isDraggingCalc = draggingTool?.id === 'calculator'

              return (
                <div
                  key={`slot-${idx}-${toolId ?? 'empty'}`}
                  onMouseDown={() => setActivePaneIdx(idx)}
                  onDragEnter={(e) => {
                    if (!isMulti || !isEmpty) return
                    e.preventDefault()
                    setDragOverPaneIdx(idx)
                  }}
                  onDragOver={(e) => {
                    if (!isMulti || !isEmpty) return
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'copy'
                    if (dragOverPaneIdx !== idx) {
                      setDragOverPaneIdx(idx)
                    }
                  }}
                  onDragLeave={(e) => {
                    if (!isMulti || !isEmpty) return
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDragOverPaneIdx((prev) => (prev === idx ? null : prev))
                    }
                  }}
                  onDrop={(e) => {
                    if (!isMulti || !isEmpty) return
                    e.preventDefault()
                    const raw = e.dataTransfer.getData('application/x-prism-tool') as ToolId
                    const resolved = TOOLS.some((t) => t.id === raw)
                      ? raw
                      : draggingToolId
                    setDragOverPaneIdx(null)
                    setDraggingToolId(null)
                    if (resolved) {
                      setActivePaneIdx(idx)
                      updatePaneTool(idx, resolved)
                    }
                  }}
                  className={
                    !visible
                      ? 'hidden'
                      : isMulti
                        ? `flex flex-col min-h-0 h-full rounded-2xl transition-all overflow-hidden ${
                            isEmpty
                              ? isDragHovered
                                ? isDraggingCalc
                                  ? 'border-2 border-[#FB7185] bg-[#F43F5E]/[0.09] ring-2 ring-[#F43F5E]/25'
                                  : 'border-2 border-[#22D3EE] bg-[#06B6D4]/[0.09] ring-2 ring-[#06B6D4]/25'
                                : isDropTargetActive
                                  ? isDraggingCalc
                                    ? 'border border-dashed border-[#FB7185]/55 bg-[#F43F5E]/[0.03]'
                                    : 'border border-dashed border-[#22D3EE]/55 bg-[#06B6D4]/[0.03]'
                                  : `border border-dashed ${
                                      isFocused
                                        ? 'bg-[#06B6D4]/[0.03] border-[#22D3EE]/60 ring-2 ring-[#06B6D4]/15'
                                        : 'bg-[#13161D]/70 border-white/[0.15] hover:border-white/[0.24]'
                                    }`
                              : `bg-[#151820] border shadow-2xs ${
                                  isFocused
                                    ? isCalc
                                      ? 'border-[#FB7185]/60 ring-2 ring-[#F43F5E]/15'
                                      : 'border-[#22D3EE]/60 ring-2 ring-[#06B6D4]/15'
                                    : 'border-white/[0.10] hover:border-white/[0.18]'
                                }`
                          }`
                        : 'flex flex-col min-h-0 h-full'
                  }
                >
                  {/* Per-Pane Compact Tool Switcher Bar (only when pane has a tool in Dual & Quad modes) */}
                  {isMulti && !isEmpty && (
                    <div className="h-9 px-2.5 shrink-0 border-b border-white/[0.08] bg-[#11141B] flex items-center justify-between gap-2 select-none">
                      <div className="flex items-center gap-1">
                        {TOOLS.map((t) => {
                          const TIcon = t.icon
                          const activeInPane = t.id === toolId
                          const activeColor =
                            t.id === 'calculator'
                              ? 'bg-[#F43F5E]/16 text-[#FDA4AF] ring-1 ring-[#F43F5E]/35'
                              : 'bg-[#06B6D4]/16 text-[#22D3EE] ring-1 ring-[#06B6D4]/35'
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setActivePaneIdx(idx)
                                updatePaneTool(idx, t.id)
                              }}
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11.5px] font-medium transition-all ${
                                activeInPane
                                  ? activeColor
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              <TIcon className="w-3 h-3" />
                              <span>{t.name}</span>
                            </button>
                          )
                        })}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleExpandPaneToSingle(idx)
                          }}
                          title="单视图展开"
                          className="p-1 rounded-md text-[#8695AC] hover:text-[#22D3EE] hover:bg-white/[0.06] transition-colors"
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
                          title="移除工具"
                          className="p-1 rounded-md text-[#8695AC] hover:text-[#FB7185] hover:bg-[#F43F5E]/12 transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Tool Instance or Empty Pane Picker */}
                  <div className="flex-1 min-h-0">
                    {isEmpty ? (
                      isDropTargetActive && draggingTool ? (
                        <div className="h-full w-full flex flex-col items-center justify-center p-4 select-none pointer-events-none">
                          {(() => {
                            const DragIcon = draggingTool.icon
                            return (
                              <span
                                className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 transition-transform duration-150 ${
                                  isDragHovered ? 'scale-110' : ''
                                } ${draggingTool.accentClass}`}
                              >
                                <DragIcon className="w-5 h-5" />
                              </span>
                            )
                          })()}
                          <span
                            className={`text-[13px] font-medium transition-colors ${
                              isDragHovered ? 'text-white' : 'text-slate-300'
                            }`}
                          >
                            {isDragHovered
                              ? `松开打开「${draggingTool.name}」`
                              : `拖入打开「${draggingTool.name}」`}
                          </span>
                        </div>
                      ) : (
                        <div className="h-full w-full flex flex-col items-center justify-center p-4 select-none">
                          <AppLogo size={42} className="rounded-xl mb-3" />
                          <span className="text-[12px] font-medium text-slate-400 mb-3">
                            选择或拖入工具
                          </span>
                          <div className="flex flex-wrap items-center justify-center gap-2.5">
                            {TOOLS.map((tool) => {
                              const Icon = tool.icon
                              const hoverBorder =
                                tool.id === 'calculator'
                                  ? 'hover:border-[#FB7185]/60 hover:bg-[#F43F5E]/[0.08]'
                                  : 'hover:border-[#22D3EE]/60 hover:bg-[#06B6D4]/[0.08]'
                              return (
                                <button
                                  key={tool.id}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setActivePaneIdx(idx)
                                    updatePaneTool(idx, tool.id)
                                  }}
                                  className={`group flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#161922] border border-white/[0.12] ${hoverBorder} shadow-2xs transition-all active:scale-[0.98]`}
                                >
                                  <span
                                    className={`w-6 h-6 rounded-md flex items-center justify-center ${tool.accentClass}`}
                                  >
                                    <Icon className="w-3.5 h-3.5" />
                                  </span>
                                  <span className="text-[13px] font-medium text-slate-200 group-hover:text-white">
                                    {tool.name}
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )
                    ) : toolId === 'translator' ? (
                      <TranslatorTool
                        compact={isCompact}
                        embedded={isMulti}
                        autoFocusInput={viewMode === 'single' && visible}
                      />
                    ) : (
                      <CalculatorTool
                        compact={isCompact}
                        embedded={isMulti}
                        isActivePane={visible && isFocused}
                      />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </main>
    </div>
  )
}
