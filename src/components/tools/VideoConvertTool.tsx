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
  Repeat,
  Upload,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Trash2,
  X,
  Loader2,
  Play,
  FolderOpen,
  Terminal,
  Zap,
} from 'lucide-react'
import { Alert, Button, Card, ProgressBar, Spinner, Tabs } from '@heroui/react'
import { formatBytes, formatSizeDeltaPercent } from '../../utils/tinypng'
import {
  VIDEO_CONVERT_FILE_ACCEPT,
  VIDEO_CONVERT_OPTIONS,
  buildConvertedVideoName,
  formatDuration,
  getStoredFastRemux,
  getStoredVideoConvertFormat,
  inferVideoFormatBadge,
  loadCompressedVideoPreviewUrl,
  revealSavedVideoFile,
  saveCompressedVideo,
  setStoredFastRemux,
  setStoredVideoConvertFormat,
  useLocalFfmpeg,
  type VideoConvertFormat,
} from '../../utils/videoCompress'
import {
  videoConvertTaskStore,
  type VideoConvertTaskItem,
} from '../../utils/videoTaskStore'
import { FfmpegConfigBar } from './FfmpegConfigBar'

interface VideoConvertToolProps {
  compact?: boolean
  embedded?: boolean
}

function getConvertOption(format: VideoConvertFormat) {
  return (
    VIDEO_CONVERT_OPTIONS.find((opt) => opt.id === format) ??
    VIDEO_CONVERT_OPTIONS[0]
  )
}

export const VideoConvertTool: React.FC<VideoConvertToolProps> = ({
  compact = false,
  embedded = false,
}) => {
  const { items, noticeMsg } = useSyncExternalStore(
    videoConvertTaskStore.subscribe,
    videoConvertTaskStore.getSnapshot,
    videoConvertTaskStore.getSnapshot
  )

  const [targetFormat, setTargetFormat] = useState<VideoConvertFormat>(() =>
    getStoredVideoConvertFormat()
  )
  const [fastRemux, setFastRemux] = useState<boolean>(() => getStoredFastRemux())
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
    item: VideoConvertTaskItem
    url: string
    revokeOnClose: boolean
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
      videoConvertTaskStore.enqueueFiles(
        rawFiles,
        { targetFormat, fastRemux },
        canAutoStart
      )
      if (!canAutoStart && ffmpegInstallFailed) {
        setShowFfmpegPanel(true)
      }
    },
    [targetFormat, fastRemux, ffmpegInstallFailed]
  )

  const handleTargetFormatChange = (nextFormat: VideoConvertFormat) => {
    setTargetFormat(nextFormat)
    setStoredVideoConvertFormat(nextFormat)
    videoConvertTaskStore.updatePendingOptions({
      targetFormat: nextFormat,
      fastRemux,
    })
  }

  const handleToggleFastRemux = () => {
    const next = !fastRemux
    setFastRemux(next)
    setStoredFastRemux(next)
    videoConvertTaskStore.updatePendingOptions({
      targetFormat,
      fastRemux: next,
    })
  }

  const handleSaveFfmpegPath = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await saveAndCheckPath(customPathInput)
    if (res.available && items.some((i) => i.status === 'pending')) {
      videoConvertTaskStore.setNoticeMsg(null)
      videoConvertTaskStore.startPendingOrErrors({ targetFormat, fastRemux })
    }
  }

  const handleStartPending = () => {
    if (!ffmpegStatus?.available) {
      setShowFfmpegPanel(true)
      videoConvertTaskStore.setNoticeMsg(
        '未检测到可用的 FFmpeg，请先安装或指定可执行文件路径'
      )
      return
    }
    videoConvertTaskStore.startPendingOrErrors({ targetFormat, fastRemux })
  }

  const handleReconvertAll = () => {
    if (!ffmpegStatus?.available) {
      setShowFfmpegPanel(true)
      return
    }
    videoConvertTaskStore.reprocessAll({ targetFormat, fastRemux })
  }

  const handleRetryItem = (id: string) => {
    if (!ffmpegStatus?.available) {
      setShowFfmpegPanel(true)
      return
    }
    videoConvertTaskStore.retryItem(id, { targetFormat, fastRemux })
  }

  const handleSaveItem = async (item: VideoConvertTaskItem) => {
    if (!item.outputId) return
    setSavingId(item.id)
    try {
      const suggested = buildConvertedVideoName(
        item.name,
        item.options.targetFormat
      )
      const savedPath = await saveCompressedVideo(item.outputId, suggested)
      if (savedPath) {
        videoConvertTaskStore.markSavedPath(item.id, savedPath)
      }
    } catch (err) {
      videoConvertTaskStore.setNoticeMsg(
        err instanceof Error ? err.message : '保存文件失败'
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
      videoConvertTaskStore.setNoticeMsg(
        err instanceof Error ? err.message : '打开所在文件夹失败'
      )
    }
  }

  const handleOpenPreview = async (item: VideoConvertTaskItem) => {
    if (!item.outputId || item.outputSize === undefined) return
    setLoadingPreviewId(item.id)
    try {
      const opt = getConvertOption(item.options.targetFormat)
      const loaded = await loadCompressedVideoPreviewUrl(
        item.outputId,
        item.outputSize,
        opt.mime
      )
      if (!mountedRef.current) {
        if (loaded.revokeOnClose) URL.revokeObjectURL(loaded.url)
        return
      }
      setPreviewState({
        item,
        url: loaded.url,
        revokeOnClose: loaded.revokeOnClose,
      })
    } catch (err) {
      videoConvertTaskStore.setNoticeMsg(
        err instanceof Error ? err.message : '加载预览失败'
      )
    } finally {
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

  const currentOpt = getConvertOption(targetFormat)

  const stats = useMemo(() => {
    let doneCount = 0
    let pendingOrErrorCount = 0
    let activeCount = 0
    let hasDifferentDoneTarget = false

    for (const item of items) {
      if (item.status === 'done') {
        doneCount += 1
        if (item.options.targetFormat !== targetFormat) {
          hasDifferentDoneTarget = true
        }
      } else if (item.status === 'uploading' || item.status === 'processing') {
        activeCount += 1
      } else {
        pendingOrErrorCount += 1
      }
    }

    return {
      total: items.length,
      doneCount,
      pendingOrErrorCount,
      activeCount,
      hasDifferentDoneTarget,
    }
  }, [items, targetFormat])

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
          accept={VIDEO_CONVERT_FILE_ACCEPT}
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

            {/* Target Format Switcher */}
            <Tabs.Root
              selectedKey={targetFormat}
              onSelectionChange={(key) => {
                if (key) handleTargetFormatChange(key as VideoConvertFormat)
              }}
            >
              <Tabs.List
                aria-label="目标格式"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--ui-surface-selected)]/65 border border-[var(--ui-border-subtle)]/90 dark:bg-white/[0.04] dark:border-white/[0.08]"
              >
                {VIDEO_CONVERT_OPTIONS.map((opt) => (
                  <Tabs.Tab
                    key={opt.id}
                    id={opt.id}
                    className="relative z-10 w-auto whitespace-nowrap shrink-0 h-6 px-2 rounded-md text-[11px] font-mono font-medium text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] data-[selected=true]:text-white dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:data-[selected=true]:text-[var(--ui-text-primary)] transition-colors"
                  >
                    <span className="relative z-10">{opt.label}</span>
                    <Tabs.Indicator className="rounded-md bg-[var(--ui-surface-selected)] dark:bg-[var(--ui-surface-selected)]" />
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            </Tabs.Root>

            {currentOpt.supportsRemux && (
              <Button
                size="sm"
                variant={fastRemux ? 'primary' : 'outline'}
                onPress={handleToggleFastRemux}
                className="h-7 px-2.5 rounded-lg text-[11.5px] font-medium"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{fastRemux ? '秒转' : '重编码'}</span>
              </Button>
            )}

            {stats.pendingOrErrorCount > 0 && (
              <Button
                size="sm"
                variant="primary"
                onPress={handleStartPending}
                className="h-8 px-3 rounded-lg text-[12px] font-medium bg-[var(--ui-action-surface)] hover:bg-[var(--ui-action-pressed)] text-[var(--ui-action-on-primary)] dark:bg-[var(--ui-action-surface)] dark:hover:bg-[var(--ui-action-pressed)] dark:text-[var(--ui-action-on-primary)] shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>转换 ({stats.pendingOrErrorCount})</span>
              </Button>
            )}

            {stats.hasDifferentDoneTarget && stats.activeCount === 0 && (
              <Button
                size="sm"
                variant="secondary"
                onPress={handleReconvertAll}
                className="h-8 px-3 rounded-lg text-[12px] font-medium shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>重转为 {currentOpt.label}</span>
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
                onPress={() => videoConvertTaskStore.clearAll()}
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
                onPress={() => videoConvertTaskStore.setNoticeMsg(null)}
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

            <span className="text-[11px] text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">
              {currentOpt.hint}
            </span>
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
                  <Repeat className="w-5 h-5" />
                </div>
                <p
                  className={`font-medium text-[var(--ui-text-primary)] dark:text-white ${
                    compact ? 'text-[12.5px]' : 'text-[13.5px]'
                  }`}
                >
                  拖入或选择视频 / GIF
                </p>
                <p className="mt-1 text-[11.5px] text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] font-mono">
                  MP4 · MOV · MKV · WebM · GIF · MP3
                </p>
              </button>
            </div>
          ) : (
            <div className={`divide-y divide-neutral-200/70 dark:divide-white/[0.06] ${compact ? 'p-1.5' : 'p-2.5'}`}>
              {items.map((item) => {
                const isDone = item.status === 'done'
                const isUploading = item.status === 'uploading'
                const isConverting = item.status === 'processing'
                const isError = item.status === 'error'
                const isActive = isUploading || isConverting
                const sourceLabel = inferVideoFormatBadge(item.file)
                const targetOpt = getConvertOption(item.options.targetFormat)
                const outputName = buildConvertedVideoName(
                  item.name,
                  item.options.targetFormat
                )
                const isSmaller =
                  item.outputSize !== undefined && item.outputSize <= item.originalSize
                const canPreview = item.options.targetFormat !== 'mkv'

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
                            <Repeat className="w-4 h-4" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[12.5px] font-medium text-[var(--ui-text-primary)] dark:text-[var(--ui-text-primary)] truncate">
                              {isDone ? outputName : item.name}
                            </span>
                            <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-[var(--ui-surface-tinted)] text-[var(--ui-text-secondary)] border border-[var(--ui-border-subtle)]/80 dark:bg-white/[0.05] dark:text-[var(--ui-text-placeholder)] dark:border-white/[0.08]">
                              {sourceLabel} → {targetOpt.label}
                            </span>
                            {isDone && item.usedRemux && (
                              <span className="hidden sm:inline shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--ui-action-wash)] text-[var(--ui-action-primary)] dark:bg-[var(--ui-action-wash)] dark:text-[var(--ui-action-primary)]">
                                秒转
                              </span>
                            )}
                            {isDone && item.width && item.height && item.options.targetFormat !== 'mp3' ? (
                              <span className="hidden sm:inline shrink-0 text-[11px] font-mono text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">
                                {item.width}×{item.height}
                                {item.durationSec ? ` · ${formatDuration(item.durationSec)}` : ''}
                              </span>
                            ) : isDone && item.durationSec ? (
                              <span className="hidden sm:inline shrink-0 text-[11px] font-mono text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">
                                {formatDuration(item.durationSec)}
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
                              </>
                            ) : isUploading ? (
                              <span className="text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] font-mono">
                                缓存 {Math.round(item.progress)}%
                              </span>
                            ) : isConverting ? (
                              <span className="text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] font-mono">
                                转换 {Math.round(item.progress)}%
                                {item.speed ? ` · ${item.speed}` : ''}
                              </span>
                            ) : isError ? (
                              <span className="inline-flex items-center gap-1 text-[var(--ui-status-error)] dark:text-[var(--ui-status-error)] truncate">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{item.errorMsg || '失败'}</span>
                              </span>
                            ) : (
                              <span className="text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)] font-mono">
                                {formatBytes(item.originalSize)} · 待转换
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {isDone && (
                          <>
                            {canPreview && (
                              <button
                                type="button"
                                onClick={() => handleOpenPreview(item)}
                                disabled={loadingPreviewId === item.id}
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
                            )}

                            {item.savedPath && isTauri() ? (
                              <button
                                type="button"
                                onClick={() => handleRevealSaved(item.savedPath!)}
                                title={item.savedPath}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-medium bg-[var(--ui-action-surface)] hover:bg-[var(--ui-action-pressed)] text-white transition-colors"
                              >
                                <FolderOpen className="w-3.5 h-3.5" />
                                <span>位置</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleSaveItem(item)}
                                disabled={savingId === item.id}
                                title={isTauri() ? '保存到下载' : '下载'}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-medium bg-[var(--ui-action-surface)] hover:bg-[var(--ui-action-pressed)] text-[var(--ui-action-on-primary)] dark:bg-[var(--ui-action-surface)] dark:hover:bg-[var(--ui-action-pressed)] dark:text-[var(--ui-action-on-primary)] disabled:opacity-50 transition-colors"
                              >
                                {savingId === item.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                <span>{isTauri() ? '保存' : '下载'}</span>
                              </button>
                            )}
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
                          onClick={() => videoConvertTaskStore.removeItem(item.id)}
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
                松开转为 {currentOpt.label}
              </p>
            </div>
          )}
        </div>
      </Card.Root>

      {/* Output Preview Modal */}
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
                  {buildConvertedVideoName(
                    previewState.item.name,
                    previewState.item.options.targetFormat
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
                aria-label="关闭预览"
                className="p-1.5 rounded-lg text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-tinted)] dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-black flex items-center justify-center p-4 max-h-[72vh]">
              {previewState.item.options.targetFormat === 'gif' ? (
                <img
                  src={previewState.url}
                  alt={previewState.item.name}
                  className="max-w-full max-h-[65vh] object-contain rounded-lg"
                />
              ) : previewState.item.options.targetFormat === 'mp3' ? (
                <div className="w-full max-w-md py-8 px-4 flex flex-col items-center gap-4">
                  <span className="text-[13px] text-[var(--ui-text-placeholder)]">
                    {buildConvertedVideoName(previewState.item.name, 'mp3')}
                  </span>
                  <audio src={previewState.url} controls autoPlay className="w-full" />
                </div>
              ) : (
                <video
                  src={previewState.url}
                  controls
                  autoPlay
                  className="max-w-full max-h-[68vh] rounded-lg"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
