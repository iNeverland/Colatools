import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  DotLottieReact,
  setWasmUrl,
  type DotLottie,
  type Mode,
  type Marker,
} from '@lottiefiles/dotlottie-react'
import {
  Clapperboard,
  Play,
  Pause,
  Square,
  Repeat,
  Upload,
  Link2,
  ChevronLeft,
  ChevronRight,
  Trash2,
  AlertCircle,
  Loader2,
  ArrowRightLeft,
} from 'lucide-react'
import dotlottieWasmUrl from '@/assets/dotlottie-player.wasm?url'

setWasmUrl(dotlottieWasmUrl)

interface LottiePreviewToolProps {
  compact?: boolean
  embedded?: boolean
}

type StageBgMode = 'checker' | 'light' | 'dark' | 'custom'

type AnimationSource =
  | {
      key: number
      kind: 'data'
      data: string | ArrayBuffer
      name: string
      format: 'Lottie JSON' | 'dotLottie'
    }
  | {
      key: number
      kind: 'src'
      src: string
      name: string
      format: 'Lottie JSON' | 'dotLottie'
    }

interface AnimationMeta {
  width: number
  height: number
  totalFrames: number
  duration: number
  fps: number | null
  animations: Array<{ id: string }>
  markers: Marker[]
}

const SPEED_OPTIONS = [0.25, 0.5, 1, 1.5, 2] as const

const MODE_OPTIONS: Array<{ value: Mode; label: string }> = [
  { value: 'forward', label: '正向' },
  { value: 'reverse', label: '反向' },
  { value: 'bounce', label: '往返' },
]

const DEFAULT_LAYOUT = { fit: 'contain' as const, align: [0.5, 0.5] as [number, number] }
const DEFAULT_RENDER_CONFIG = { autoResize: true }

function extractUrlFileName(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl)
    const seg = parsed.pathname.split('/').filter(Boolean).pop()
    return seg || parsed.hostname
  } catch {
    return rawUrl
  }
}

export const LottiePreviewTool: React.FC<LottiePreviewToolProps> = ({
  compact = false,
  embedded = false,
}) => {
  const [source, setSource] = useState<AnimationSource | null>(null)
  const [urlInput, setUrlInput] = useState<string>('')
  const [dotLottie, setDotLottie] = useState<DotLottie | null>(null)
  const [isLoaded, setIsLoaded] = useState<boolean>(false)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [isPlaying, setIsPlaying] = useState<boolean>(false)
  const [currentFrame, setCurrentFrame] = useState<number>(0)
  const [speed, setSpeed] = useState<number>(1)
  const [loop, setLoop] = useState<boolean>(true)
  const [mode, setMode] = useState<Mode>('forward')
  const [bgMode, setBgMode] = useState<StageBgMode>('checker')
  const [customBg, setCustomBg] = useState<string>('#18181B')
  const [activeAnimationId, setActiveAnimationId] = useState<string>('')
  const [activeMarker, setActiveMarker] = useState<string>('')
  const [meta, setMeta] = useState<AnimationMeta | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const sourceCounterRef = useRef<number>(0)
  const dragDepthRef = useRef<number>(0)
  const isScrubbingRef = useRef<boolean>(false)
  const wasPlayingBeforeScrubRef = useRef<boolean>(false)
  const jsonFpsHintRef = useRef<number | null>(null)

  const resetPlayerMetrics = useCallback(() => {
    setDotLottie(null)
    setIsLoaded(false)
    setIsPlaying(false)
    setCurrentFrame(0)
    setActiveAnimationId('')
    setActiveMarker('')
    setMeta(null)
  }, [])

  const syncMetadataFromPlayer = useCallback((player: DotLottie) => {
    const size = player.animationSize()
    const totalFrames = player.totalFrames || 0
    const duration = player.duration || 0
    const computedFps =
      jsonFpsHintRef.current ??
      (duration > 0 && totalFrames > 0 ? Math.round((totalFrames / duration) * 100) / 100 : null)

    const manifestAnimations = player.manifest?.animations ?? []
    const markers = player.markers?.() ?? []

    setMeta({
      width: Math.round(size.width || 0),
      height: Math.round(size.height || 0),
      totalFrames,
      duration,
      fps: computedFps,
      animations: manifestAnimations.map((a) => ({ id: a.id })),
      markers,
    })
    setActiveAnimationId(player.activeAnimationId ?? manifestAnimations[0]?.id ?? '')
  }, [])

  useEffect(() => {
    if (!dotLottie) return

    const handleLoad = () => {
      setIsLoaded(true)
      setIsLoading(false)
      setErrorMsg(null)
      setCurrentFrame(dotLottie.currentFrame || 0)
      setIsPlaying(dotLottie.isPlaying)
      syncMetadataFromPlayer(dotLottie)
    }

    const handleLoadError = (e: { error: Error }) => {
      setIsLoading(false)
      setIsLoaded(false)
      setIsPlaying(false)
      setErrorMsg(`动画加载失败：${e.error?.message || '请检查文件格式或链接跨域限制'}`)
    }

    const handleRenderError = (e: { error: Error }) => {
      setIsLoading(false)
      setIsPlaying(false)
      setErrorMsg(`动画渲染异常：${e.error?.message || '不支持的动画特性'}`)
    }

    const handlePlay = () => setIsPlaying(true)
    const handlePause = () => setIsPlaying(false)
    const handleStop = () => {
      setIsPlaying(false)
      setCurrentFrame(0)
    }
    const handleComplete = () => setIsPlaying(false)
    const handleFrame = (e: { currentFrame: number }) => {
      if (!isScrubbingRef.current) {
        setCurrentFrame(e.currentFrame)
      }
    }

    dotLottie.addEventListener('load', handleLoad)
    dotLottie.addEventListener('loadError', handleLoadError)
    dotLottie.addEventListener('renderError', handleRenderError)
    dotLottie.addEventListener('play', handlePlay)
    dotLottie.addEventListener('pause', handlePause)
    dotLottie.addEventListener('stop', handleStop)
    dotLottie.addEventListener('complete', handleComplete)
    dotLottie.addEventListener('frame', handleFrame)

    if (dotLottie.isLoaded) {
      handleLoad()
    }

    return () => {
      dotLottie.removeEventListener('load', handleLoad)
      dotLottie.removeEventListener('loadError', handleLoadError)
      dotLottie.removeEventListener('renderError', handleRenderError)
      dotLottie.removeEventListener('play', handlePlay)
      dotLottie.removeEventListener('pause', handlePause)
      dotLottie.removeEventListener('stop', handleStop)
      dotLottie.removeEventListener('complete', handleComplete)
      dotLottie.removeEventListener('frame', handleFrame)
    }
  }, [dotLottie, syncMetadataFromPlayer])

  const loadFile = useCallback(
    async (file: File) => {
      const lowerName = file.name.toLowerCase()
      const isDotLottie = lowerName.endsWith('.lottie')
      const isJson = lowerName.endsWith('.json') || file.type === 'application/json'

      if (!isDotLottie && !isJson) {
        setErrorMsg('仅支持 .json（Lottie JSON）或 .lottie（dotLottie）格式文件')
        return
      }

      setErrorMsg(null)
      setIsLoading(true)
      resetPlayerMetrics()

      try {
        if (isDotLottie) {
          jsonFpsHintRef.current = null
          const buffer = await file.arrayBuffer()
          sourceCounterRef.current += 1
          setSource({
            key: sourceCounterRef.current,
            kind: 'data',
            data: buffer,
            name: file.name,
            format: 'dotLottie',
          })
        } else {
          const text = await file.text()
          const parsed = JSON.parse(text) as Record<string, unknown>
          if (!parsed || typeof parsed !== 'object' || !('layers' in parsed || 'v' in parsed)) {
            throw new Error('JSON 内容不是有效的 Lottie 动画结构')
          }
          jsonFpsHintRef.current =
            typeof parsed.fr === 'number' && Number.isFinite(parsed.fr) ? parsed.fr : null
          sourceCounterRef.current += 1
          setSource({
            key: sourceCounterRef.current,
            kind: 'data',
            data: text,
            name: file.name,
            format: 'Lottie JSON',
          })
        }
      } catch (err) {
        setIsLoading(false)
        setErrorMsg(err instanceof Error ? `文件解析失败：${err.message}` : '文件解析失败')
      }
    },
    [resetPlayerMetrics]
  )

  const handleLoadUrl = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = urlInput.trim()
    if (!trimmed) {
      setErrorMsg('请输入有效的 Lottie 动画 URL（.json 或 .lottie）')
      return
    }
    if (!/^https?:\/\//i.test(trimmed)) {
      setErrorMsg('URL 需以 http:// 或 https:// 开头')
      return
    }

    setErrorMsg(null)
    setIsLoading(true)
    jsonFpsHintRef.current = null
    resetPlayerMetrics()
    sourceCounterRef.current += 1
    setSource({
      key: sourceCounterRef.current,
      kind: 'src',
      src: trimmed,
      name: extractUrlFileName(trimmed),
      format: trimmed.toLowerCase().split('?')[0].endsWith('.lottie') ? 'dotLottie' : 'Lottie JSON',
    })
  }

  const handleClearSource = () => {
    resetPlayerMetrics()
    setSource(null)
    setIsLoading(false)
    setErrorMsg(null)
    jsonFpsHintRef.current = null
  }

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      void loadFile(file)
    }
    e.target.value = ''
  }

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current += 1
    setIsDraggingFile(true)
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDraggingFile(false)
    }
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current = 0
    setIsDraggingFile(false)
    const file = e.dataTransfer.files?.[0]
    if (file) {
      void loadFile(file)
    }
  }

  const handleTogglePlay = () => {
    if (!dotLottie || !isLoaded) return
    if (isPlaying) {
      dotLottie.pause()
      return
    }
    const maxFrame = Math.max(0, (meta?.totalFrames ?? 1) - 1)
    if (!loop && mode === 'forward' && currentFrame >= maxFrame - 0.5) {
      dotLottie.setFrame(0)
      setCurrentFrame(0)
    }
    dotLottie.play()
  }

  const handleStop = () => {
    if (!dotLottie || !isLoaded) return
    dotLottie.stop()
    setCurrentFrame(0)
  }

  const handleStepFrame = (delta: number) => {
    if (!dotLottie || !isLoaded) return
    const total = meta?.totalFrames ?? 0
    if (total <= 0) return
    if (isPlaying) {
      dotLottie.pause()
    }
    const next = Math.min(total - 1, Math.max(0, Math.round(currentFrame) + delta))
    dotLottie.setFrame(next)
    setCurrentFrame(next)
  }

  const handleScrubEnd = useCallback(() => {
    if (!isScrubbingRef.current) return
    isScrubbingRef.current = false
    window.removeEventListener('pointerup', handleScrubEnd)
    window.removeEventListener('pointercancel', handleScrubEnd)
    if (wasPlayingBeforeScrubRef.current) {
      dotLottie?.play()
    }
  }, [dotLottie])

  useEffect(() => {
    return () => {
      window.removeEventListener('pointerup', handleScrubEnd)
      window.removeEventListener('pointercancel', handleScrubEnd)
    }
  }, [handleScrubEnd])

  const handleScrubStart = () => {
    if (!dotLottie || !isLoaded) return
    isScrubbingRef.current = true
    wasPlayingBeforeScrubRef.current = isPlaying
    if (isPlaying) {
      dotLottie.pause()
    }
    window.addEventListener('pointerup', handleScrubEnd, { once: true })
    window.addEventListener('pointercancel', handleScrubEnd, { once: true })
  }

  const handleScrubChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!dotLottie || !isLoaded) return
    const frame = Number(e.target.value)
    setCurrentFrame(frame)
    dotLottie.setFrame(frame)
  }

  const handleCycleMode = () => {
    const idx = MODE_OPTIONS.findIndex((m) => m.value === mode)
    const next = MODE_OPTIONS[(idx + 1) % MODE_OPTIONS.length]
    setMode(next.value)
  }

  const handleSwitchAnimation = (nextId: string) => {
    if (!dotLottie || !nextId) return
    setActiveAnimationId(nextId)
    setActiveMarker('')
    dotLottie.loadAnimation(nextId)
    window.setTimeout(() => {
      syncMetadataFromPlayer(dotLottie)
    }, 30)
  }

  const totalFrames = meta?.totalFrames ?? 0
  const maxFrame = Math.max(0, totalFrames - 1)
  const duration = meta?.duration ?? 0
  const currentTimeSec = totalFrames > 1 ? (currentFrame / (totalFrames - 1)) * duration : 0
  const currentModeLabel = MODE_OPTIONS.find((m) => m.value === mode)?.label ?? '正向'

  const stageStyle: React.CSSProperties =
    bgMode === 'checker'
      ? {
          backgroundImage:
            'linear-gradient(45deg, rgba(161,161,170,0.16) 25%, transparent 25%), linear-gradient(-45deg, rgba(161,161,170,0.16) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(161,161,170,0.16) 75%), linear-gradient(-45deg, transparent 75%, rgba(161,161,170,0.16) 75%)',
          backgroundSize: '20px 20px',
          backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
        }
      : bgMode === 'light'
        ? { backgroundColor: '#FFFFFF' }
        : bgMode === 'dark'
          ? { backgroundColor: '#0B0B0D' }
          : { backgroundColor: customBg }

  return (
    <div
      className="h-full min-h-0 flex flex-col"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div
        className={`relative flex-1 min-h-0 flex flex-col overflow-hidden ${
          embedded
            ? 'bg-transparent'
            : 'rounded-xl bg-white border border-neutral-200/90 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#111115] dark:border-white/[0.08] dark:shadow-none'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.lottie,application/json"
          onChange={handleFileInputChange}
          className="hidden"
          aria-label="选择 Lottie 文件"
        />

        {/* Top Source Bar: File Picker + URL Loader */}
        <div
          className={`shrink-0 border-b border-neutral-200/80 bg-neutral-50/75 dark:border-white/[0.07] dark:bg-[#0D0D10] flex flex-wrap items-center gap-2 ${
            compact ? 'px-3 py-1.5' : 'px-3.5 py-2'
          }`}
        >
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 rounded-lg font-medium bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-950 transition-colors shrink-0 ${
              compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12px]'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>打开</span>
          </button>

          <form onSubmit={handleLoadUrl} className="flex-1 min-w-[160px] flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0 flex items-center">
              <Link2 className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 absolute left-2.5 pointer-events-none" />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="输入 .json / .lottie 链接…"
                aria-label="动画 URL"
                className={`w-full pl-8 pr-2.5 rounded-lg bg-white border border-neutral-200 text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-[#0891B2] focus:ring-1 focus:ring-[#0891B2]/25 dark:bg-white/[0.04] dark:border-white/[0.08] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-[#22D3EE]/60 dark:focus:ring-[#22D3EE]/20 transition-all ${
                  compact ? 'py-1 text-[12px]' : 'py-1.5 text-[12px]'
                }`}
              />
            </div>
            <button
              type="submit"
              className={`rounded-lg font-medium bg-white hover:bg-neutral-100 text-neutral-700 border border-neutral-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.09] dark:text-neutral-200 dark:border-white/[0.08] transition-colors shrink-0 ${
                compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12px]'
              }`}
            >
              加载
            </button>
          </form>

          {source && (
            <button
              type="button"
              onClick={handleClearSource}
              title="清空"
              aria-label="清空"
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-950 hover:bg-neutral-200/60 dark:text-neutral-500 dark:hover:text-white dark:hover:bg-white/[0.07] transition-colors shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="shrink-0 px-3.5 py-2 bg-[#F43F5E]/10 border-b border-[#F43F5E]/20 flex items-center justify-between gap-2 text-[12px] text-[#BE123C] dark:text-[#FDA4AF]">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-[11.5px] font-medium hover:underline shrink-0"
            >
              关闭
            </button>
          </div>
        )}

        {/* Main Animation Stage */}
        <div
          style={stageStyle}
          className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden select-none"
        >
          {source ? (
            <>
              <div className="w-full h-full p-4 flex items-center justify-center">
                <DotLottieReact
                  key={source.key}
                  src={source.kind === 'src' ? source.src : undefined}
                  data={source.kind === 'data' ? source.data : undefined}
                  autoplay
                  loop={loop}
                  speed={speed}
                  mode={mode}
                  marker={activeMarker || undefined}
                  backgroundColor="transparent"
                  layout={DEFAULT_LAYOUT}
                  renderConfig={DEFAULT_RENDER_CONFIG}
                  dotLottieRefCallback={setDotLottie}
                  className="w-full h-full"
                />
              </div>

              {isLoading && (
                <div className="absolute inset-0 bg-black/20 dark:bg-black/45 backdrop-blur-[1px] flex items-center justify-center pointer-events-none">
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/95 dark:bg-[#16161B]/95 border border-neutral-200 dark:border-white/[0.10] shadow-md text-[12px] font-medium text-neutral-800 dark:text-neutral-100">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0891B2] dark:text-[#22D3EE]" />
                    <span>加载中…</span>
                  </div>
                </div>
              )}

              {/* Floating Metadata Badge */}
              {meta && (
                <div className="absolute top-2.5 left-2.5 max-w-[calc(100%-1.25rem)] pointer-events-none flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-md bg-white/90 border border-neutral-200 text-[11px] font-medium text-neutral-800 backdrop-blur-xs dark:bg-[#111115]/85 dark:border-white/[0.10] dark:text-neutral-200 truncate max-w-[200px]">
                    {source.name}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white/90 border border-neutral-200 text-[11px] font-mono text-neutral-600 backdrop-blur-xs dark:bg-[#111115]/85 dark:border-white/[0.10] dark:text-neutral-300">
                    {meta.width}×{meta.height}
                    {meta.fps ? ` · ${meta.fps}fps` : ''}
                  </span>
                </div>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`group w-full max-w-sm mx-4 rounded-xl border border-dashed border-neutral-300 bg-white/85 hover:border-[#0891B2]/60 hover:bg-white dark:bg-[#111115]/85 dark:border-white/[0.14] dark:hover:border-[#22D3EE]/50 dark:hover:bg-[#16161B] backdrop-blur-xs text-center transition-all ${
                compact ? 'p-4' : 'p-6'
              }`}
            >
              <div className="mx-auto mb-2.5 w-10 h-10 rounded-lg bg-[#0891B2]/[0.08] ring-1 ring-[#0891B2]/20 dark:bg-[#22D3EE]/[0.10] dark:ring-[#22D3EE]/20 flex items-center justify-center text-[#0891B2] dark:text-[#22D3EE] transition-transform group-hover:scale-105">
                <Clapperboard className="w-5 h-5" />
              </div>
              <p className={`font-medium text-neutral-900 dark:text-white ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>
                拖入或选择 .json / .lottie
              </p>
              <p className="mt-1 text-[11.5px] text-neutral-500 dark:text-neutral-400">
                支持逐帧调试与倍速预览
              </p>
            </button>
          )}

          {/* Drag-Over Overlay */}
          {isDraggingFile && (
            <div className="absolute inset-2 z-20 rounded-xl border-2 border-dashed border-[#0891B2] bg-[#0891B2]/8 dark:border-[#22D3EE] dark:bg-[#22D3EE]/8 backdrop-blur-[2px] flex flex-col items-center justify-center pointer-events-none">
              <Upload className="w-6 h-6 text-[#0891B2] dark:text-[#22D3EE] mb-1.5" />
              <span className="text-[13px] font-medium text-neutral-950 dark:text-white">
                松开加载
              </span>
            </div>
          )}
        </div>

        {/* Bottom Playback & Stage Controls */}
        <div
          className={`shrink-0 border-t border-neutral-200/80 bg-neutral-50/75 dark:border-white/[0.07] dark:bg-[#0D0D10] ${
            compact ? 'px-3 py-2 space-y-1.5' : 'px-3.5 py-2 space-y-1.5'
          }`}
        >
          {/* Scrubber Bar */}
          <div className="flex items-center gap-2.5">
            <input
              type="range"
              min={0}
              max={maxFrame}
              step={1}
              value={Math.min(maxFrame, Math.round(currentFrame))}
              disabled={!isLoaded || totalFrames <= 1}
              onPointerDown={handleScrubStart}
              onPointerUp={handleScrubEnd}
              onPointerCancel={handleScrubEnd}
              onChange={handleScrubChange}
              aria-label="动画帧进度条"
              className="flex-1 h-1 accent-[#0891B2] dark:accent-[#22D3EE] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            />
            <span className="text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400 shrink-0 min-w-[96px] text-right">
              {isLoaded
                ? `${Math.round(currentFrame)}/${Math.max(0, totalFrames - 1)} · ${currentTimeSec.toFixed(2)}s`
                : '0/0 · 0.00s'}
            </span>
          </div>

          {/* Transport + Options Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Left Transport Controls */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleTogglePlay}
                disabled={!isLoaded}
                title={isPlaying ? '暂停' : '播放'}
                aria-label={isPlaying ? '暂停' : '播放'}
                className="w-8 h-8 rounded-lg flex items-center justify-center bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-950 transition-colors"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={handleStop}
                disabled={!isLoaded}
                title="停止并回到首帧"
                aria-label="停止并回到首帧"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-neutral-700 hover:bg-neutral-200/80 disabled:opacity-40 disabled:cursor-not-allowed dark:text-neutral-300 dark:hover:bg-white/[0.08] transition-colors"
              >
                <Square className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => handleStepFrame(-1)}
                disabled={!isLoaded || totalFrames <= 1}
                title="上一帧"
                aria-label="上一帧"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-neutral-700 hover:bg-neutral-200/80 disabled:opacity-40 disabled:cursor-not-allowed dark:text-neutral-300 dark:hover:bg-white/[0.08] transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => handleStepFrame(1)}
                disabled={!isLoaded || totalFrames <= 1}
                title="下一帧"
                aria-label="下一帧"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-neutral-700 hover:bg-neutral-200/80 disabled:opacity-40 disabled:cursor-not-allowed dark:text-neutral-300 dark:hover:bg-white/[0.08] transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="w-px h-4 bg-neutral-300 dark:bg-white/[0.10] mx-1" />

              <button
                type="button"
                onClick={() => setLoop((v) => !v)}
                title={loop ? '循环播放：已开启' : '循环播放：已关闭'}
                aria-pressed={loop}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium transition-colors ${
                  loop
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                    : 'text-neutral-600 hover:bg-neutral-200/70 dark:text-neutral-400 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Repeat className={`w-3.5 h-3.5 ${loop ? 'text-[#22D3EE] dark:text-[#0E7490]' : ''}`} />
                {!compact && <span>循环</span>}
              </button>

              <button
                type="button"
                onClick={handleCycleMode}
                title={`播放方向：${currentModeLabel}`}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium text-neutral-700 hover:bg-neutral-200/70 dark:text-neutral-300 dark:hover:bg-white/[0.06] transition-colors"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>{currentModeLabel}</span>
              </button>
            </div>

            {/* Right Speed, Multi-Animation/Markers & Background Controls */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Speed Selector */}
              <select
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                aria-label="播放倍速"
                title="播放倍速"
                className="px-2 py-1 rounded-lg text-[11.5px] font-mono bg-white border border-neutral-300 text-neutral-800 dark:bg-[#16161A] dark:border-white/[0.12] dark:text-neutral-200"
              >
                {SPEED_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>

              {/* Multi-animation switcher for .lottie packages */}
              {meta && meta.animations.length > 1 && (
                <select
                  value={activeAnimationId}
                  onChange={(e) => handleSwitchAnimation(e.target.value)}
                  aria-label="切换动画片段"
                  title="切换 dotLottie 内置动画"
                  className="max-w-[120px] px-2 py-1 rounded-lg text-[11.5px] bg-white border border-neutral-300 text-neutral-800 dark:bg-[#16161A] dark:border-white/[0.12] dark:text-neutral-200"
                >
                  {meta.animations.map((anim) => (
                    <option key={anim.id} value={anim.id}>
                      {anim.id}
                    </option>
                  ))}
                </select>
              )}

              {/* Named Markers switcher */}
              {meta && meta.markers.length > 0 && (
                <select
                  value={activeMarker}
                  onChange={(e) => setActiveMarker(e.target.value)}
                  aria-label="选择动画标记点"
                  title="选择 Marker 片段"
                  className="max-w-[120px] px-2 py-1 rounded-lg text-[11.5px] bg-white border border-neutral-300 text-neutral-800 dark:bg-[#16161A] dark:border-white/[0.12] dark:text-neutral-200"
                >
                  <option value="">全部片段</option>
                  {meta.markers.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              )}

              {/* Stage Background Switcher */}
              <div
                role="group"
                aria-label="画布背景"
                className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white border border-neutral-300 dark:bg-[#16161A] dark:border-white/[0.12]"
              >
                <button
                  type="button"
                  onClick={() => setBgMode('checker')}
                  title="透明棋盘格"
                  aria-label="透明棋盘格背景"
                  className={`w-5 h-5 rounded-md border ${
                    bgMode === 'checker'
                      ? 'border-[#0E7490] ring-1 ring-[#0E7490]/35 dark:border-[#22D3EE] dark:ring-[#22D3EE]/35'
                      : 'border-neutral-300 dark:border-white/[0.15]'
                  }`}
                  style={{
                    backgroundImage:
                      'linear-gradient(45deg, #D4D4D8 25%, transparent 25%), linear-gradient(-45deg, #D4D4D8 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #D4D4D8 75%), linear-gradient(-45deg, transparent 75%, #D4D4D8 75%)',
                    backgroundSize: '8px 8px',
                    backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0px',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setBgMode('light')}
                  title="纯白背景"
                  aria-label="纯白背景"
                  className={`w-5 h-5 rounded-md bg-white border ${
                    bgMode === 'light'
                      ? 'border-[#0E7490] ring-1 ring-[#0E7490]/35 dark:border-[#22D3EE] dark:ring-[#22D3EE]/35'
                      : 'border-neutral-300 dark:border-white/[0.15]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setBgMode('dark')}
                  title="深色背景"
                  aria-label="深色背景"
                  className={`w-5 h-5 rounded-md bg-[#0B0B0D] border ${
                    bgMode === 'dark'
                      ? 'border-[#0E7490] ring-1 ring-[#0E7490]/35 dark:border-[#22D3EE] dark:ring-[#22D3EE]/35'
                      : 'border-neutral-300 dark:border-white/[0.15]'
                  }`}
                />
                <label
                  title="自定义背景颜色"
                  className={`relative w-5 h-5 rounded-md border overflow-hidden cursor-pointer ${
                    bgMode === 'custom'
                      ? 'border-[#0E7490] ring-1 ring-[#0E7490]/35 dark:border-[#22D3EE] dark:ring-[#22D3EE]/35'
                      : 'border-neutral-300 dark:border-white/[0.15]'
                  }`}
                  style={{ backgroundColor: customBg }}
                >
                  <input
                    type="color"
                    value={customBg}
                    onChange={(e) => {
                      setCustomBg(e.target.value)
                      setBgMode('custom')
                    }}
                    aria-label="自定义背景颜色"
                    className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
