import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  DotLottieReact,
  setWasmUrl,
  type DotLottie,
  type Mode,
  type Marker,
} from '@lottiefiles/dotlottie-react'
import dotlottieWasmUrl from '@lottiefiles/dotlottie-web/dotlottie-player.wasm?url'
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
  ArrowRightLeft,
} from 'lucide-react'
import { Alert, Button, Card, Chip, Input, ListBox, Select, Separator, Spinner } from '@heroui/react'
import { formatBytes } from '../../utils/tinypng'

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
      fileSizeBytes?: number
    }
  | {
      key: number
      kind: 'src'
      src: string
      name: string
      format: 'Lottie JSON' | 'dotLottie'
      fileSizeBytes?: number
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
            fileSizeBytes: file.size,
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
            fileSizeBytes: file.size,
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
      <Card.Root
        className={`relative flex-1 min-h-0 flex flex-col overflow-hidden p-0 ${
          embedded
            ? 'bg-transparent border-0 shadow-none rounded-none'
            : 'rounded-xl bg-white border border-[var(--ui-border-subtle)]/90 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[var(--ui-surface-card)] dark:border-white/[0.08] dark:shadow-none'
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
          className={`shrink-0 border-b border-[var(--ui-border-subtle)]/80 bg-[var(--ui-background)]/75 dark:border-white/[0.07] dark:bg-[var(--ui-sidebar)] flex flex-wrap items-center gap-2 ${
            compact ? 'px-3 py-1.5' : 'px-3.5 py-2'
          }`}
        >
          <Button
            size="sm"
            variant="primary"
            onPress={() => fileInputRef.current?.click()}
            className="h-8 px-3 rounded-lg text-[12px] font-medium shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>打开</span>
          </Button>

          <form onSubmit={handleLoadUrl} className="flex-1 min-w-[160px] flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0 flex items-center">
              <Link2 className="w-3.5 h-3.5 text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)] absolute left-2.5 z-10 pointer-events-none" />
              <Input
                type="url"
                fullWidth
                variant="secondary"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="输入 .json / .lottie 链接…"
                aria-label="动画 URL"
                className="h-8 pl-8 pr-2.5 rounded-lg bg-white border border-[var(--ui-border-subtle)] text-[12px] text-[var(--ui-text-primary)] placeholder:text-[var(--ui-text-secondary)] dark:bg-white/[0.04] dark:border-white/[0.08] dark:text-[var(--ui-text-primary)] dark:placeholder:text-[var(--ui-text-placeholder)]"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              className="h-8 px-3 rounded-lg text-[12px] font-medium shrink-0"
            >
              加载
            </Button>
          </form>

          {source && (
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              onPress={handleClearSource}
              aria-label="清空"
              className="w-7 h-7 min-w-7 rounded-lg text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <Alert.Root
            status="danger"
            className="shrink-0 rounded-none border-x-0 border-t-0 border-b border-[#F43F5E]/20 px-3.5 py-2"
          >
            <Alert.Indicator />
            <Alert.Content className="flex-row items-center justify-between gap-2 min-w-0">
              <Alert.Description className="truncate text-[12px]">{errorMsg}</Alert.Description>
              <Button
                size="sm"
                variant="ghost"
                onPress={() => setErrorMsg(null)}
                className="h-6 px-2 text-[11.5px] font-medium shrink-0"
              >
                关闭
              </Button>
            </Alert.Content>
          </Alert.Root>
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
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/95 dark:bg-[var(--ui-surface-tinted)]/95 border border-[var(--ui-border-subtle)] dark:border-white/[0.10] shadow-md text-[12px] font-medium text-[var(--ui-text-primary)] dark:text-[var(--ui-text-primary)]">
                    <Spinner size="sm" color="accent" />
                    <span>加载中…</span>
                  </div>
                </div>
              )}

              {/* Floating Metadata Badge */}
              {meta && (
                <div className="absolute top-2.5 left-2.5 max-w-[calc(100%-1.25rem)] pointer-events-none flex flex-wrap items-center gap-1.5">
                  <Chip
                    size="sm"
                    variant="secondary"
                    className="bg-white/90 border border-[var(--ui-border-subtle)] text-[11px] font-medium text-[var(--ui-text-primary)] backdrop-blur-xs dark:bg-[var(--ui-surface-card)]/85 dark:border-white/[0.10] dark:text-[var(--ui-text-secondary)] max-w-[200px]"
                  >
                    <Chip.Label className="truncate">{source.name}</Chip.Label>
                  </Chip>
                  <Chip
                    size="sm"
                    variant="secondary"
                    className="bg-white/90 border border-[var(--ui-border-subtle)] text-[11px] font-mono text-[var(--ui-text-secondary)] backdrop-blur-xs dark:bg-[var(--ui-surface-card)]/85 dark:border-white/[0.10] dark:text-[var(--ui-text-placeholder)]"
                  >
                    <Chip.Label>
                      {meta.width}×{meta.height}
                      {meta.fps ? ` · ${meta.fps}fps` : ''}
                    </Chip.Label>
                  </Chip>
                  {typeof source.fileSizeBytes === 'number' && (
                    <Chip
                      size="sm"
                      variant="secondary"
                      className="bg-white/90 border border-[var(--ui-border-subtle)] text-[11px] font-mono text-[var(--ui-text-secondary)] backdrop-blur-xs dark:bg-[var(--ui-surface-card)]/85 dark:border-white/[0.10] dark:text-[var(--ui-text-placeholder)] tabular-nums"
                    >
                      <Chip.Label>{formatBytes(source.fileSizeBytes)}</Chip.Label>
                    </Chip>
                  )}
                </div>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`group w-full max-w-sm mx-4 rounded-xl border border-dashed border-[var(--ui-border-control)] bg-white/85 hover:border-[var(--ui-action-primary)]/60 hover:bg-white dark:bg-[var(--ui-surface-card)]/85 dark:border-white/[0.14] dark:hover:border-[var(--ui-action-primary)]/50 dark:hover:bg-[var(--ui-surface-tinted)] backdrop-blur-xs text-center transition-all ${
                compact ? 'p-4' : 'p-6'
              }`}
            >
              <div className="mx-auto mb-2.5 w-10 h-10 rounded-lg bg-[var(--ui-action-wash)] ring-1 ring-[var(--ui-action-primary)]/20 dark:bg-[var(--ui-action-wash)] dark:ring-[var(--ui-action-primary)]/20 flex items-center justify-center text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] transition-transform group-hover:scale-105">
                <Clapperboard className="w-5 h-5" />
              </div>
              <p className={`font-medium text-[var(--ui-text-primary)] dark:text-white ${compact ? 'text-[12.5px]' : 'text-[13.5px]'}`}>
                拖入或选择 .json / .lottie
              </p>
              <p className="mt-1 text-[11.5px] text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)]">
                支持逐帧调试与倍速预览
              </p>
            </button>
          )}

          {/* Drag-Over Overlay */}
          {isDraggingFile && (
            <div className="absolute inset-2 z-20 rounded-xl border-2 border-dashed border-[var(--ui-action-primary)] bg-[var(--ui-action-wash)] dark:border-[var(--ui-action-primary)] dark:bg-[var(--ui-action-wash)] backdrop-blur-[2px] flex flex-col items-center justify-center pointer-events-none">
              <Upload className="w-6 h-6 text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] mb-1.5" />
              <span className="text-[13px] font-medium text-[var(--ui-text-primary)] dark:text-white">
                松开加载
              </span>
            </div>
          )}
        </div>

        {/* Bottom Playback & Stage Controls */}
        <div
          className={`shrink-0 border-t border-[var(--ui-border-subtle)]/80 bg-[var(--ui-background)]/75 dark:border-white/[0.07] dark:bg-[var(--ui-sidebar)] ${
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
              className="flex-1 h-1 accent-[var(--ui-action-primary)] dark:accent-[var(--ui-action-primary)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            />
            <span className="text-[11px] font-mono tabular-nums text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] shrink-0 min-w-[96px] text-right">
              {isLoaded
                ? `${Math.round(currentFrame)}/${Math.max(0, totalFrames - 1)} · ${currentTimeSec.toFixed(2)}s`
                : '0/0 · 0.00s'}
            </span>
          </div>

          {/* Transport + Options Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Left Transport Controls */}
            <div className="flex items-center gap-1">
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                onPress={handleTogglePlay}
                isDisabled={!isLoaded}
                aria-label={isPlaying ? '暂停' : '播放'}
                className="w-7 h-7 min-w-7 p-0 rounded-lg text-[var(--ui-text-primary)] dark:text-[var(--ui-text-secondary)]"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)]" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
              </Button>

              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                onPress={handleStop}
                isDisabled={!isLoaded}
                aria-label="停止并回到首帧"
                className="w-7 h-7 min-w-7 rounded-lg text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]"
              >
                <Square className="w-3.5 h-3.5" />
              </Button>

              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                onPress={() => handleStepFrame(-1)}
                isDisabled={!isLoaded || totalFrames <= 1}
                aria-label="上一帧"
                className="w-7 h-7 min-w-7 rounded-lg text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>

              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                onPress={() => handleStepFrame(1)}
                isDisabled={!isLoaded || totalFrames <= 1}
                aria-label="下一帧"
                className="w-7 h-7 min-w-7 rounded-lg text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>

              <Separator orientation="vertical" isDecorative className="self-center h-4 mx-1 bg-[var(--ui-surface-selected)] dark:bg-white/[0.10]" />

              <Button
                size="sm"
                variant="ghost"
                onPress={() => setLoop((v) => !v)}
                aria-pressed={loop}
                className={`h-7 px-2 gap-1 rounded-lg text-[11.5px] font-medium ${
                  loop
                    ? 'text-[var(--ui-text-primary)] dark:text-white'
                    : 'text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)]'
                }`}
              >
                <Repeat
                  className={`w-3.5 h-3.5 transition-colors ${
                    loop ? 'text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)]' : ''
                  }`}
                />
                {!compact && <span>循环</span>}
              </Button>

              <Button
                size="sm"
                variant="ghost"
                onPress={handleCycleMode}
                className="h-7 px-2 gap-1 rounded-lg text-[11.5px] font-medium text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>{currentModeLabel}</span>
              </Button>
            </div>

            {/* Right Speed, Multi-Animation/Markers & Background Controls */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Speed Selector */}
              <Select.Root
                aria-label="播放倍速"
                selectedKey={String(speed)}
                onSelectionChange={(key) => {
                  if (key) setSpeed(Number(key))
                }}
                className="w-[72px]"
              >
                <Select.Trigger className="min-h-7 h-7 py-0 pl-2 pr-6 items-center leading-none rounded-lg text-[11px] font-mono bg-white border border-[var(--ui-border-control)] text-[var(--ui-text-primary)] dark:bg-[var(--ui-surface-tinted)] dark:border-white/[0.12] dark:text-[var(--ui-text-secondary)]">
                  <Select.Value className="text-[11px] leading-none" />
                  <Select.Indicator className="w-3 h-3" />
                </Select.Trigger>
                <Select.Popover>
                  <ListBox.Root>
                    {SPEED_OPTIONS.map((s) => (
                      <ListBox.Item key={String(s)} id={String(s)} textValue={`${s}×`}>
                        {s}×
                      </ListBox.Item>
                    ))}
                  </ListBox.Root>
                </Select.Popover>
              </Select.Root>

              {/* Multi-animation switcher for .lottie packages */}
              {meta && meta.animations.length > 1 && (
                <select
                  value={activeAnimationId}
                  onChange={(e) => handleSwitchAnimation(e.target.value)}
                  aria-label="切换动画片段"
                  title="切换 dotLottie 内置动画"
                  className="max-w-[120px] px-2 py-1 rounded-lg text-[11.5px] bg-white border border-[var(--ui-border-control)] text-[var(--ui-text-primary)] dark:bg-[var(--ui-surface-tinted)] dark:border-white/[0.12] dark:text-[var(--ui-text-secondary)]"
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
                  className="max-w-[120px] px-2 py-1 rounded-lg text-[11.5px] bg-white border border-[var(--ui-border-control)] text-[var(--ui-text-primary)] dark:bg-[var(--ui-surface-tinted)] dark:border-white/[0.12] dark:text-[var(--ui-text-secondary)]"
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
                className="inline-flex items-center gap-1 h-7 px-1 rounded-lg bg-white border border-[var(--ui-border-control)] dark:bg-[var(--ui-surface-tinted)] dark:border-white/[0.12]"
              >
                <button
                  type="button"
                  onClick={() => setBgMode('checker')}
                  title="透明棋盘格"
                  aria-label="透明棋盘格背景"
                  className={`w-5 h-5 rounded-md border ${
                    bgMode === 'checker'
                      ? 'border-[var(--ui-action-hover)] ring-1 ring-[var(--ui-action-hover)]/35 dark:border-[var(--ui-action-primary)] dark:ring-[var(--ui-action-primary)]/35'
                      : 'border-[var(--ui-border-control)] dark:border-white/[0.15]'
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
                      ? 'border-[var(--ui-action-hover)] ring-1 ring-[var(--ui-action-hover)]/35 dark:border-[var(--ui-action-primary)] dark:ring-[var(--ui-action-primary)]/35'
                      : 'border-[var(--ui-border-control)] dark:border-white/[0.15]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setBgMode('dark')}
                  title="深色背景"
                  aria-label="深色背景"
                  className={`w-5 h-5 rounded-md bg-[#0B0B0D] border ${
                    bgMode === 'dark'
                      ? 'border-[var(--ui-action-hover)] ring-1 ring-[var(--ui-action-hover)]/35 dark:border-[var(--ui-action-primary)] dark:ring-[var(--ui-action-primary)]/35'
                      : 'border-[var(--ui-border-control)] dark:border-white/[0.15]'
                  }`}
                />
                <label
                  title="自定义背景颜色"
                  className={`relative w-5 h-5 rounded-md border overflow-hidden cursor-pointer ${
                    bgMode === 'custom'
                      ? 'border-[var(--ui-action-hover)] ring-1 ring-[var(--ui-action-hover)]/35 dark:border-[var(--ui-action-primary)] dark:ring-[var(--ui-action-primary)]/35'
                      : 'border-[var(--ui-border-control)] dark:border-white/[0.15]'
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
      </Card.Root>
    </div>
  )
}
