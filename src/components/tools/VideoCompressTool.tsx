import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  useSyncExternalStore,
} from 'react'
import { isTauri } from '@tauri-apps/api/core'
import {
  FileVideo,
  Upload,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Trash2,
  X,
  Loader2,
  Play,
  VolumeX,
  Volume2,
  FolderOpen,
  Terminal,
} from 'lucide-react'
import { Alert, Button, Card, ProgressBar, Spinner, Tabs } from '@heroui/react'
import { formatBytes, formatSizeDeltaPercent } from '../../utils/tinypng'
import {
  VIDEO_FILE_ACCEPT,
  VIDEO_PRESET_OPTIONS,
  buildCompressedVideoName,
  cleanupVideoTemp,
  formatDuration,
  getStoredCustomFfmpegPath,
  getStoredStripAudio,
  getStoredVideoPreset,
  loadCompressedVideoPreviewUrl,
  revealSavedVideoFile,
  runVideoCompressionJob,
  saveCompressedVideo,
  setStoredStripAudio,
  setStoredVideoPreset,
  useLocalFfmpeg,
  type VideoCompressPreset,
} from '../../utils/videoCompress'
import { videoTaskStore, type VideoTaskItem } from '../../utils/videoTaskStore'
import { FfmpegConfigBar } from './FfmpegConfigBar'

interface VideoCompressToolProps {
  compact?: boolean
  embedded?: boolean
}

function getPresetLabel(preset: VideoCompressPreset): string {
  return VIDEO_PRESET_OPTIONS.find((p) => p.id === preset)?.label ?? '均衡'
}

export const VideoCompressTool: React.FC<VideoCompressToolProps> = ({
  compact = false,
  embedded = false,
}) => {
  const { items, noticeMsg } = useSyncExternalStore(
    videoTaskStore.subscribe,
    videoTaskStore.getSnapshot,
    videoTaskStore.getSnapshot
  )

  const [preset, setPreset] = useState<VideoCompressPreset>(() => getStoredVideoPreset())
  const [stripAudio, setStripAudio] = useState<boolean>(() => getStoredStripAudio())
  const {
    customPathInput,
    setCustomPathInput,
    ffmpegStatus,
    isCheckingFfmpeg,
    isInstallingFfmpeg,
    ffmpegInstallFailed,
    saveAndCheckPath,
  } = useLocalFfmpeg()

  const [showFfmpegPanel, setShowFfmpegPanel] = useState<boolean>(false)
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [previewState, setPreviewState] = useState<{
    item: VideoTaskItem
    url: string
    revokeOnClose: boolean
    temporaryOutputId?: string
  } | null>(null)
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef<number>(0)
  const mountedRef = useRef<boolean>(true)
  const ffmpegAvailableRef = useRef<boolean>(false)

  ffmpegAvailableRef.current = Boolean(ffmpegStatus?.available)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (ffmpegInstallFailed && ffmpegStatus && !ffmpegStatus.available) {
      setShowFfmpegPanel(true)
    }
  }, [ffmpegInstallFailed, ffmpegStatus])

  useEffect(() => {
    return () => {
      if (previewState?.revokeOnClose) {
        URL.revokeObjectURL(previewState.url)
      }
      if (previewState?.temporaryOutputId) {
        void cleanupVideoTemp({ outputId: previewState.temporaryOutputId })
      }
    }
  }, [previewState])

  useEffect(() => {
    if (!previewState) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewState(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [previewState])

  const enqueueFiles = useCallback(
    (rawFiles: FileList | File[]) => {
      const canAutoStart = ffmpegAvailableRef.current
      videoTaskStore.enqueueFiles(rawFiles, { preset, stripAudio }, canAutoStart)
      if (!canAutoStart && ffmpegInstallFailed) {
        setShowFfmpegPanel(true)
      }
    },
    [preset, stripAudio, ffmpegInstallFailed]
  )

  const handlePresetChange = (nextPreset: VideoCompressPreset) => {
    setPreset(nextPreset)
    setStoredVideoPreset(nextPreset)
    videoTaskStore.updatePendingOptions({ preset: nextPreset, stripAudio })
  }

  const handleToggleStripAudio = () => {
    const next = !stripAudio
    setStripAudio(next)
    setStoredStripAudio(next)
    videoTaskStore.updatePendingOptions({ preset, stripAudio: next })
  }

  const handleSaveFfmpegPath = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await saveAndCheckPath(customPathInput)
    if (res.available && items.some((i) => i.status === 'pending')) {
      videoTaskStore.setNoticeMsg(null)
      videoTaskStore.startPendingOrErrors({ preset, stripAudio })
    }
  }

  const handleStartPending = () => {
    if (!ffmpegStatus?.available) {
      setShowFfmpegPanel(true)
      videoTaskStore.setNoticeMsg('未检测到可用的 FFmpeg，请先安装或指定可执行文件路径')
      return
    }
    videoTaskStore.startPendingOrErrors({ preset, stripAudio })
  }

  const handleRecompressAll = () => {
    if (!ffmpegStatus?.available) {
      setShowFfmpegPanel(true)
      return
    }
    videoTaskStore.reprocessAll({ preset, stripAudio })
  }

  const handleRetryItem = (id: string) => {
    if (!ffmpegStatus?.available) {
      setShowFfmpegPanel(true)
      return
    }
    videoTaskStore.retryItem(id, { preset, stripAudio })
  }

  const handleSaveItem = async (item: VideoTaskItem) => {
    if (!item.outputId || savingId) return
    setSavingId(item.id)
    try {
      const suggested = buildCompressedVideoName(item.name, item.options.preset, item.outputFormat)
      const savedPath = await saveCompressedVideo(item.outputId, suggested)
      if (savedPath) {
        videoTaskStore.markSavedPath(item.id, savedPath)
      }
    } catch (err) {
      videoTaskStore.setNoticeMsg(
        err instanceof Error ? err.message : '保存视频失败'
      )
    } finally {
      if (mountedRef.current) {
        setSavingId(null)
      }
    }
  }

  const handleRevealSaved = async (savedPath: string) => {
    try {
      await revealSavedVideoFile(savedPath)
    } catch (err) {
      videoTaskStore.setNoticeMsg(
        err instanceof Error ? err.message : '打开所在文件夹失败'
      )
    }
  }

  const handleOpenPreview = async (item: VideoTaskItem) => {
    if (!item.outputId || item.outputSize === undefined || loadingPreviewId) return
    setLoadingPreviewId(item.id)
    const previewJobId = item.outputFormat === 'mov'
      ? `preview-${Date.now()}-${Math.random().toString(36).slice(2)}`
      : undefined
    let temporaryOutputId: string | undefined
    try {
      let outputId = item.outputId
      let outputSize = item.outputSize
      let outputFormat = item.outputFormat
      if (previewJobId) {
        const preview = await runVideoCompressionJob({
          jobId: previewJobId,
          previewForOutputId: item.outputId,
          preset: 'compact',
          stripAudio: item.options.stripAudio,
          customFfmpegPath: getStoredCustomFfmpegPath(),
        })
        temporaryOutputId = preview.outputId
        outputId = preview.outputId
        outputSize = preview.outputSize
        outputFormat = preview.outputFormat
      }
      if (!mountedRef.current) return
      const loaded = await loadCompressedVideoPreviewUrl(
        outputId,
        outputSize,
        outputFormat === 'webm' ? 'video/webm' : 'video/mp4'
      )
      const currentItem = videoTaskStore.getSnapshot().items.find((entry) => entry.id === item.id)
      if (!mountedRef.current || currentItem?.outputId !== item.outputId) {
        if (loaded.revokeOnClose) URL.revokeObjectURL(loaded.url)
        return
      }
      setPreviewState({
        item,
        url: loaded.url,
        revokeOnClose: loaded.revokeOnClose,
        temporaryOutputId,
      })
      temporaryOutputId = undefined
    } catch (err) {
      if (mountedRef.current) {
        videoTaskStore.setNoticeMsg(err instanceof Error ? err.message : '加载视频预览失败')
      }
    } finally {
      if (previewJobId) {
        void cleanupVideoTemp({ jobId: previewJobId, outputId: temporaryOutputId })
      }
      if (mountedRef.current) {
        setLoadingPreviewId(null)
      }
    }
  }

  const handleDragEnter = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    dragDepthRef.current += 1
    setIsDraggingFile(true)
  }

  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDraggingFile(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    dragDepthRef.current = 0
    setIsDraggingFile(false)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      enqueueFiles(e.dataTransfer.files)
    }
  }

  const stats = useMemo(() => {
    let doneCount = 0
    let pendingOrErrorCount = 0
    let activeCount = 0
    let totalInputDone = 0
    let totalOutputDone = 0
    let hasDifferentDonePreset = false

    for (const item of items) {
      if (item.status === 'done') {
        doneCount += 1
        totalInputDone += item.originalSize
        totalOutputDone += item.outputSize ?? item.originalSize
        if (item.options.preset !== preset || item.options.stripAudio !== stripAudio) {
          hasDifferentDonePreset = true
        }
      } else if (item.status === 'uploading' || item.status === 'processing') {
        activeCount += 1
      } else {
        pendingOrErrorCount += 1
      }
    }

    const savedBytes = Math.max(0, totalInputDone - totalOutputDone)
    return {
      total: items.length,
      doneCount,
      pendingOrErrorCount,
      activeCount,
      totalInputDone,
      totalOutputDone,
      savedBytes,
      hasDifferentDonePreset,
    }
  }, [items, preset, stripAudio])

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
          multiple
          accept={VIDEO_FILE_ACCEPT}
          onChange={(e) => {
            if (e.target.files) {
              enqueueFiles(e.target.files)
            }
            e.target.value = ''
          }}
          className="hidden"
          aria-label="添加视频"
        />

        {/* Top Action Bar */}
        <div
          className={`shrink-0 border-b border-[var(--ui-border-subtle)]/80 bg-[var(--ui-background)]/75 dark:border-white/[0.07] dark:bg-[var(--ui-sidebar)] flex flex-wrap items-center justify-between gap-2 ${
            compact ? 'px-3 py-1.5' : 'px-3.5 py-2'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <Button
              size="sm"
              variant="primary"
              onPress={() => fileInputRef.current?.click()}
              className="h-8 px-3 rounded-lg text-[12px] font-medium shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>添加</span>
            </Button>

            {/* 3-tier Quality Preset Selector */}
            <Tabs.Root
              selectedKey={preset}
              onSelectionChange={(key) => {
                if (key) handlePresetChange(key as VideoCompressPreset)
              }}
            >
              <Tabs.List
                aria-label="压缩画质"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--ui-surface-selected)]/65 border border-[var(--ui-border-subtle)]/90 dark:bg-white/[0.04] dark:border-white/[0.08]"
              >
                {VIDEO_PRESET_OPTIONS.map((opt) => (
                  <Tabs.Tab
                    key={opt.id}
                    id={opt.id}
                    className="relative z-10 w-auto whitespace-nowrap shrink-0 h-6 px-2.5 rounded-md text-[11.5px] font-medium text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] data-[selected=true]:text-white dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:data-[selected=true]:text-[var(--ui-text-primary)] transition-colors"
                  >
                    <span className="relative z-10">{opt.label}</span>
                    <Tabs.Indicator className="rounded-md bg-[var(--ui-surface-selected)] dark:bg-[var(--ui-surface-selected)]" />
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            </Tabs.Root>

            <Button
              size="sm"
              variant={stripAudio ? 'primary' : 'outline'}
              onPress={handleToggleStripAudio}
              className="h-7 px-2.5 rounded-lg text-[11.5px] font-medium"
            >
              {stripAudio ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              <span>{stripAudio ? '静音' : '保留音轨'}</span>
            </Button>

            {stats.pendingOrErrorCount > 0 && (
              <Button
                size="sm"
                variant="primary"
                onPress={handleStartPending}
                className="h-8 px-3 rounded-lg text-[12px] font-medium bg-[var(--ui-action-surface)] hover:bg-[var(--ui-action-pressed)] text-[var(--ui-action-on-primary)] dark:bg-[var(--ui-action-surface)] dark:hover:bg-[var(--ui-action-pressed)] dark:text-[var(--ui-action-on-primary)] shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>压缩 ({stats.pendingOrErrorCount})</span>
              </Button>
            )}

            {stats.hasDifferentDonePreset && stats.activeCount === 0 && (
              <Button
                size="sm"
                variant="secondary"
                onPress={handleRecompressAll}
                className="h-8 px-3 rounded-lg text-[12px] font-medium shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>重压</span>
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              variant={
                isCheckingFfmpeg || isInstallingFfmpeg
                  ? 'outline'
                  : ffmpegStatus?.available
                    ? showFfmpegPanel
                      ? 'primary'
                      : 'outline'
                    : 'secondary'
              }
              onPress={() => setShowFfmpegPanel((v) => !v)}
              className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium ${
                !isCheckingFfmpeg && !isInstallingFfmpeg && !ffmpegStatus?.available
                  ? 'bg-[var(--ui-state-bg-warning)] border-[var(--ui-status-warning)]/35 text-[var(--ui-status-warning)] hover:bg-[var(--ui-status-warning)]/15 dark:text-[var(--ui-status-warning)]'
                  : ''
              }`}
            >
              {isCheckingFfmpeg || isInstallingFfmpeg ? (
                <Spinner size="sm" color="current" />
              ) : (
                <Terminal className="w-3.5 h-3.5" />
              )}
              <span>
                {isInstallingFfmpeg
                  ? '正在安装 FFmpeg…'
                  : isCheckingFfmpeg
                    ? '检测中…'
                    : ffmpegStatus?.available
                      ? 'FFmpeg 就绪'
                      : '未配置 FFmpeg'}
              </span>
            </Button>

            {items.length > 0 && (
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                onPress={() => videoTaskStore.clearAll()}
                aria-label="清空"
                className="w-7 h-7 min-w-7 rounded-lg text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* FFmpeg Path & Status Panel */}
        {showFfmpegPanel && (
          <FfmpegConfigBar
            customPathInput={customPathInput}
            onCustomPathChange={setCustomPathInput}
            ffmpegStatus={ffmpegStatus}
            isChecking={isCheckingFfmpeg}
            onSubmit={handleSaveFfmpegPath}
            onClose={() => setShowFfmpegPanel(false)}
          />
        )}

        {/* Notice Banner */}
        {noticeMsg && (
          <Alert.Root
            status="warning"
            className="shrink-0 rounded-none border-x-0 border-t-0 border-b border-[var(--ui-status-warning)]/30 px-3.5 py-2"
          >
            <Alert.Indicator />
            <Alert.Content className="flex-row items-center justify-between gap-2 min-w-0">
              <Alert.Description className="truncate text-[12px]">{noticeMsg}</Alert.Description>
              <Button
                size="sm"
                variant="ghost"
                onPress={() => videoTaskStore.setNoticeMsg(null)}
                className="h-6 px-2 text-[11.5px] font-medium shrink-0"
              >
                关闭
              </Button>
            </Alert.Content>
          </Alert.Root>
        )}

        {/* Summary Bar */}
        {items.length > 0 && (
          <div className="shrink-0 px-3.5 py-1.5 border-b border-[var(--ui-border-subtle)]/80 bg-[var(--ui-background)]/50 dark:border-white/[0.07] dark:bg-[var(--ui-sidebar)]/60 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
            <div className="flex items-center gap-3 text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] tabular-nums">
              <span>
                <strong className="text-[var(--ui-text-primary)] dark:text-white">{stats.doneCount}</strong>/{stats.total} 已完成
              </span>
              {stats.activeCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  处理中 {stats.activeCount}
                </span>
              )}
            </div>

            {stats.doneCount > 0 && (
              <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                <span className="text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)]">
                  {formatBytes(stats.totalInputDone)} → {formatBytes(stats.totalOutputDone)}
                </span>
                {stats.savedBytes > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[var(--ui-state-bg-success)] text-[var(--ui-status-success)] dark:text-[var(--ui-status-success)] font-semibold">
                    -{formatBytes(stats.savedBytes)} ({formatSizeDeltaPercent(stats.totalInputDone, stats.totalOutputDone)})
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Main Content Area */}
        <div className="relative flex-1 min-h-0 overflow-y-auto">
          {items.length === 0 ? (
            <div className="h-full min-h-[240px] flex items-center justify-center p-4">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`group w-full max-w-sm rounded-xl border border-dashed border-[var(--ui-border-control)] bg-[var(--ui-background)]/70 hover:border-[var(--ui-action-primary)]/55 dark:bg-white/[0.02] dark:border-white/[0.14] dark:hover:border-[var(--ui-action-primary)]/45 text-center transition-colors ${
                  compact ? 'p-4' : 'p-6'
                }`}
              >
                <div className="mx-auto mb-2.5 w-10 h-10 rounded-lg bg-[var(--ui-action-wash)] ring-1 ring-[var(--ui-action-primary)]/20 dark:bg-[var(--ui-action-wash)] dark:ring-[var(--ui-action-primary)]/20 flex items-center justify-center text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] transition-transform group-hover:scale-105">
                  <FileVideo className="w-5 h-5" />
                </div>
                <p
                  className={`font-medium text-[var(--ui-text-primary)] dark:text-white ${
                    compact ? 'text-[12.5px]' : 'text-[13.5px]'
                  }`}
                >
                  拖入或选择视频
                </p>
                <p className="mt-1 text-[11.5px] text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] font-mono">
                  MP4 · MOV · MKV · WebM · AVI
                </p>
              </button>
            </div>
          ) : (
            <div className={`divide-y divide-neutral-200/70 dark:divide-white/[0.06] ${compact ? 'p-1.5' : 'p-2.5'}`}>
              {items.map((item) => {
                const isDone = item.status === 'done'
                const isUploading = item.status === 'uploading'
                const isCompressing = item.status === 'processing'
                const isError = item.status === 'error'
                const isActive = isUploading || isCompressing
                const isSmaller =
                  item.outputSize !== undefined && item.outputSize <= item.originalSize

                return (
                  <div
                    key={item.id}
                    className={`flex flex-col gap-2 rounded-lg transition-colors hover:bg-[var(--ui-background)] dark:hover:bg-white/[0.025] ${
                      compact ? 'px-2 py-2' : 'px-2.5 py-2'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div
                          className={`shrink-0 rounded-lg bg-[var(--ui-surface-tinted)] border border-[var(--ui-border-subtle)]/80 dark:bg-white/[0.05] dark:border-white/[0.08] flex items-center justify-center text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] ${
                            compact ? 'w-9 h-9' : 'w-10 h-10'
                          }`}
                        >
                          {isActive ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <FileVideo className="w-4.5 h-4.5" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[12.5px] font-medium text-[var(--ui-text-primary)] dark:text-[var(--ui-text-primary)] truncate">
                              {item.name}
                            </span>
                            <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--ui-surface-tinted)] text-[var(--ui-text-secondary)] border border-[var(--ui-border-subtle)]/80 dark:bg-white/[0.05] dark:text-[var(--ui-text-placeholder)] dark:border-white/[0.08]">
                              {getPresetLabel(item.options.preset)}
                              {item.options.stripAudio ? ' · 静音' : ''}
                            </span>
                            {isDone && item.width && item.height ? (
                              <span className="hidden sm:inline shrink-0 text-[11px] font-mono text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">
                                {item.inputWidth &&
                                item.inputHeight &&
                                (item.inputWidth !== item.width ||
                                  item.inputHeight !== item.height)
                                  ? `${item.inputWidth}×${item.inputHeight} → ${item.width}×${item.height}`
                                  : `${item.width}×${item.height}`}
                                {item.durationSec ? ` · ${formatDuration(item.durationSec)}` : ''}
                              </span>
                            ) : null}
                          </div>

                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                            {isDone && item.outputSize !== undefined ? (
                              <>
                                <span className="font-mono text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] tabular-nums">
                                  {formatBytes(item.originalSize)} →{' '}
                                  <strong className="text-[var(--ui-text-primary)] dark:text-[var(--ui-text-primary)]">
                                    {formatBytes(item.outputSize)}
                                  </strong>
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded font-mono font-semibold text-[10.5px] ${
                                    isSmaller
                                      ? 'bg-[var(--ui-state-bg-success)] text-[var(--ui-status-success)] dark:text-[var(--ui-status-success)]'
                                      : 'bg-[var(--ui-surface-selected)]/80 text-[var(--ui-text-secondary)] dark:bg-white/[0.08] dark:text-[var(--ui-text-placeholder)]'
                                  }`}
                                >
                                  {formatSizeDeltaPercent(item.originalSize, item.outputSize)}
                                </span>
                                {(item.outputFormat === 'mov' || item.outputFormat === 'webm') && (
                                  <span className="text-[var(--ui-text-secondary)]">
                                    {item.outputFormat === 'mov' ? 'MOV' : 'WebM'} · 保留透明
                                  </span>
                                )}
                              </>
                            ) : isUploading ? (
                              <span className="text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] font-mono">
                                缓存 {Math.round(item.progress)}%
                              </span>
                            ) : isCompressing ? (
                              <span className="text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] font-mono">
                                压制 {Math.round(item.progress)}%
                                {item.speed ? ` · ${item.speed}` : ''}
                              </span>
                            ) : isError ? (
                              <span className="inline-flex items-center gap-1 text-[var(--ui-status-error)] dark:text-[var(--ui-status-error)] truncate">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{item.errorMsg || '失败'}</span>
                              </span>
                            ) : (
                              <span className="text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)] font-mono">
                                {formatBytes(item.originalSize)} · 待处理
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        {isDone && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenPreview(item)}
                              disabled={loadingPreviewId !== null}
                              title="预览"
                              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] font-medium text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/60 dark:text-[var(--ui-text-placeholder)] dark:hover:text-white dark:hover:bg-white/[0.07] disabled:opacity-50 transition-colors"
                            >
                              {loadingPreviewId === item.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                              <span>预览</span>
                            </button>

                            {item.savedPath && isTauri() && (
                              <button
                                type="button"
                                onClick={() => handleRevealSaved(item.savedPath!)}
                                title={item.savedPath}
                                aria-label="打开保存位置"
                                className="inline-flex items-center p-1.5 rounded-md text-[var(--ui-text-secondary)] hover:bg-[var(--ui-surface-selected)]/60 dark:hover:bg-white/[0.07] transition-colors"
                              >
                                <FolderOpen className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSaveItem(item)}
                              disabled={savingId !== null}
                              title="选择保存位置"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-medium bg-[var(--ui-action-surface)] hover:bg-[var(--ui-action-pressed)] text-[var(--ui-action-on-primary)] dark:bg-[var(--ui-action-surface)] dark:hover:bg-[var(--ui-action-pressed)] dark:text-[var(--ui-action-on-primary)] disabled:opacity-50 transition-colors"
                            >
                              {savingId === item.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              <span>{isTauri() ? '另存为' : '下载'}</span>
                            </button>
                            <CheckCircle2 className="w-4 h-4 text-[var(--ui-status-success)] dark:text-[var(--ui-status-success)] ml-0.5 hidden md:block" />
                          </>
                        )}

                        {isError && (
                          <button
                            type="button"
                            onClick={() => handleRetryItem(item.id)}
                            title="重试"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-medium bg-[var(--ui-action-surface)] hover:bg-[var(--ui-action-pressed)] text-[var(--ui-action-on-primary)] dark:bg-[var(--ui-action-surface)] dark:hover:bg-[var(--ui-action-pressed)] dark:text-[var(--ui-action-on-primary)] transition-colors"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>重试</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => videoTaskStore.removeItem(item.id)}
                          title="移除"
                          aria-label={`移除 ${item.name}`}
                          className="p-1.5 rounded-md text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/60 dark:text-[var(--ui-text-placeholder)] dark:hover:text-white dark:hover:bg-white/[0.07] transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isActive && (
                      <ProgressBar.Root
                        value={Math.max(4, Math.min(100, item.progress))}
                        color="accent"
                        size="sm"
                        aria-label={`处理进度 ${item.name}`}
                      >
                        <ProgressBar.Track className="h-1">
                          <ProgressBar.Fill />
                        </ProgressBar.Track>
                      </ProgressBar.Root>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {/* Drag Over Overlay */}
          {isDraggingFile && (
            <div className="absolute inset-0 z-20 bg-[var(--ui-action-wash)] dark:bg-[var(--ui-action-wash)] backdrop-blur-[2px] border-2 border-dashed border-[var(--ui-action-primary)] dark:border-[var(--ui-action-primary)] rounded-xl m-2 flex flex-col items-center justify-center pointer-events-none">
              <Upload className="w-6 h-6 text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] mb-1.5" />
              <p className="text-[13px] font-medium text-[var(--ui-text-primary)] dark:text-white">
                松开添加（{getPresetLabel(preset)}）
              </p>
            </div>
          )}
        </div>
      </Card.Root>

      {/* Video Preview Modal */}
      {previewState && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewState(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-[var(--ui-surface-card)] border border-[var(--ui-border-subtle)] dark:border-white/[0.12] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--ui-border-subtle)] dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[13.5px] font-semibold text-[var(--ui-text-primary)] dark:text-white truncate">
                  {buildCompressedVideoName(
                    previewState.item.name,
                    previewState.item.options.preset,
                    previewState.item.outputFormat
                  )}
                </span>
                {previewState.item.outputSize !== undefined && (
                  <span className="px-2 py-0.5 rounded-md bg-[var(--ui-state-bg-success)] text-[var(--ui-status-success)] dark:text-[var(--ui-status-success)] font-mono text-[11.5px] font-semibold shrink-0">
                    {formatBytes(previewState.item.originalSize)} →{' '}
                    {formatBytes(previewState.item.outputSize)} (
                    {formatSizeDeltaPercent(
                      previewState.item.originalSize,
                      previewState.item.outputSize
                    )}
                    )
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setPreviewState(null)}
                aria-label="关闭视频预览"
                className="p-1.5 rounded-lg text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-tinted)] dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-black flex items-center justify-center p-2 max-h-[72vh]">
              <video
                src={previewState.url}
                controls
                autoPlay
                className="max-w-full max-h-[68vh] rounded-lg"
                style={previewState.item.outputFormat === 'mov' || previewState.item.outputFormat === 'webm' ? {
                  background: 'repeating-conic-gradient(#c5c7ca 0% 25%, #eceef0 0% 50%) center / 20px 20px',
                } : undefined}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
