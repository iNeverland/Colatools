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
    if (ffmpegStatus && !ffmpegStatus.available) {
      setShowFfmpegPanel(true)
    }
  }, [ffmpegStatus])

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
      if (!canAutoStart) {
        setShowFfmpegPanel(true)
      }
    },
    [targetFormat, fastRemux]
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
      <div
        className={`relative flex-1 min-h-0 flex flex-col overflow-hidden ${
          embedded
            ? 'bg-transparent'
            : 'rounded-2xl bg-white border border-neutral-200 shadow-xs dark:bg-[#141417] dark:border-white/[0.10] dark:shadow-2xs'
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
          aria-label="选择需要转换格式的视频"
        />

        {/* Top Action Bar */}
        <div
          className={`shrink-0 border-b border-neutral-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 ${
            compact ? 'px-3 py-2' : 'px-4 py-2.5'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex items-center gap-1.5 rounded-lg font-medium bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-950 shadow-2xs transition-colors shrink-0 ${
                compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12.5px]'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>选择视频</span>
            </button>

            {/* Target Format Switcher */}
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-neutral-100 border border-neutral-200 dark:bg-[#101013] dark:border-white/[0.10]">
              <span className="pl-2 pr-1 text-[11.5px] text-neutral-500 dark:text-neutral-400 hidden sm:inline">
                转为
              </span>
              {VIDEO_CONVERT_OPTIONS.map((opt) => {
                const isSelected = targetFormat === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleTargetFormatChange(opt.id)}
                    title={opt.hint}
                    className={`px-2 py-1 rounded-md text-[11.5px] font-mono font-medium transition-colors ${
                      isSelected
                        ? 'bg-[#0E7490] text-white dark:bg-[#22D3EE] dark:text-neutral-950 shadow-2xs'
                        : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>

            {currentOpt.supportsRemux && (
              <button
                type="button"
                onClick={handleToggleFastRemux}
                title="当原视频编码（如 H.264 + AAC）与目标容器兼容时，直接无损换壳秒转；不兼容时自动重编码"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium border transition-colors ${
                  fastRemux
                    ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-white dark:text-neutral-950 dark:border-white'
                    : 'bg-neutral-100 hover:bg-neutral-200/80 text-neutral-700 border-neutral-200 dark:bg-[#1C1C21] dark:hover:bg-[#26262C] dark:text-neutral-300 dark:border-white/[0.10]'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{fastRemux ? '兼容秒转' : '强制重编码'}</span>
              </button>
            )}

            {stats.pendingOrErrorCount > 0 && (
              <button
                type="button"
                onClick={handleStartPending}
                className={`inline-flex items-center gap-1.5 rounded-lg font-medium bg-[#0E7490] hover:bg-[#0C637A] text-white dark:bg-[#22D3EE] dark:hover:bg-[#38DCFA] dark:text-neutral-950 shadow-2xs transition-colors shrink-0 ${
                  compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12.5px]'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>开始转换 ({stats.pendingOrErrorCount})</span>
              </button>
            )}

            {stats.hasDifferentDoneTarget && stats.activeCount === 0 && (
              <button
                type="button"
                onClick={handleReconvertAll}
                className={`inline-flex items-center gap-1.5 rounded-lg font-medium bg-neutral-100 hover:bg-neutral-200/80 text-neutral-800 border border-neutral-300 dark:bg-[#1C1C21] dark:hover:bg-[#26262C] dark:text-neutral-200 dark:border-white/[0.10] transition-colors shrink-0 ${
                  compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12.5px]'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>全部重转为 {currentOpt.label}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowFfmpegPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium border transition-colors ${
                isCheckingFfmpeg
                  ? 'bg-neutral-100 border-neutral-200 text-neutral-600 dark:bg-white/[0.05] dark:border-white/[0.08] dark:text-neutral-300'
                  : ffmpegStatus?.available
                    ? showFfmpegPanel
                      ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-white dark:text-neutral-950 dark:border-white'
                      : 'bg-neutral-100 hover:bg-neutral-200/80 text-neutral-700 border-neutral-300 dark:bg-[#1C1C21] dark:hover:bg-[#26262C] dark:text-neutral-200 dark:border-white/[0.10]'
                    : 'bg-amber-500/10 border-amber-500/35 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300'
              }`}
            >
              {isCheckingFfmpeg ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Terminal className="w-3.5 h-3.5" />
              )}
              <span>
                {isCheckingFfmpeg
                  ? '检测 FFmpeg…'
                  : ffmpegStatus?.available
                    ? `FFmpeg ${ffmpegStatus.version ?? '就绪'}`
                    : '未检测到 FFmpeg'}
              </span>
            </button>

            {items.length > 0 && (
              <button
                type="button"
                onClick={() => videoConvertTaskStore.clearAll()}
                title="清空列表"
                aria-label="清空列表"
                className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-950 hover:bg-neutral-200/70 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.08] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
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
          <div className="shrink-0 px-4 py-2 bg-amber-500/10 border-b border-amber-500/25 flex items-center justify-between gap-2 text-[12px] text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">{noticeMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => videoConvertTaskStore.setNoticeMsg(null)}
              className="text-[11.5px] font-medium hover:underline shrink-0"
            >
              关闭
            </button>
          </div>
        )}

        {/* Summary Bar */}
        {items.length > 0 && (
          <div className="shrink-0 px-4 py-2 border-b border-neutral-200 bg-neutral-50/70 dark:border-white/[0.08] dark:bg-[#111114] flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex items-center gap-3 text-neutral-600 dark:text-neutral-400">
              <span>
                共 <strong className="text-neutral-900 dark:text-white">{stats.total}</strong> 个任务
              </span>
              <span>
                已完成{' '}
                <strong className="text-neutral-900 dark:text-white">{stats.doneCount}</strong>
              </span>
              {stats.activeCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[#0E7490] dark:text-[#22D3EE]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  处理中 {stats.activeCount}
                </span>
              )}
            </div>

            <span className="text-[11.5px] text-neutral-500 dark:text-neutral-400">
              {currentOpt.label}：{currentOpt.hint}
            </span>
          </div>
        )}

        {/* Main Content Area */}
        <div className="relative flex-1 min-h-0 overflow-y-auto">
          {items.length === 0 ? (
            <div className="h-full min-h-[260px] flex items-center justify-center p-4">
              <div
                className={`w-full max-w-md rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/80 dark:bg-[#121215]/80 dark:border-white/[0.16] text-center transition-colors ${
                  compact ? 'p-4' : 'p-6 sm:p-7'
                }`}
              >
                <div className="mx-auto mb-3 w-11 h-11 rounded-xl bg-neutral-100 ring-1 ring-neutral-300 dark:bg-white/[0.06] dark:ring-white/[0.14] flex items-center justify-center text-[#0E7490] dark:text-[#22D3EE]">
                  <Repeat className="w-5 h-5" />
                </div>
                <p
                  className={`font-semibold text-neutral-900 dark:text-white ${
                    compact ? 'text-[13px]' : 'text-[14.5px]'
                  }`}
                >
                  拖拽视频或 GIF 文件到此处转换格式
                </p>
                <p className="mt-1.5 text-[12px] text-neutral-600 dark:text-neutral-400">
                  支持 MP4、MOV、MKV、WebM、AVI、GIF 互转及提取 MP3 音频，离线处理不限体积
                </p>
                <p className="mt-1 text-[11.5px] text-neutral-500 dark:text-neutral-500">
                  当前目标格式：
                  <strong className="text-neutral-800 dark:text-neutral-200">
                    {currentOpt.label}
                  </strong>{' '}
                  · {currentOpt.hint}
                </p>
              </div>
            </div>
          ) : (
            <div className={`divide-y divide-neutral-200/80 dark:divide-white/[0.06] ${compact ? 'p-2' : 'p-3'}`}>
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
                    className={`flex flex-col gap-2 rounded-xl transition-colors hover:bg-neutral-50 dark:hover:bg-white/[0.025] ${
                      compact ? 'px-2 py-2' : 'px-3 py-2.5'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`shrink-0 rounded-lg bg-neutral-100 border border-neutral-200 dark:bg-white/[0.06] dark:border-white/[0.10] flex items-center justify-center text-[#0E7490] dark:text-[#22D3EE] ${
                            compact ? 'w-10 h-10' : 'w-11 h-11'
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
                            <span className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100 truncate">
                              {isDone ? outputName : item.name}
                            </span>
                            <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-neutral-100 text-neutral-700 border border-neutral-200 dark:bg-white/[0.06] dark:text-neutral-200 dark:border-white/[0.08]">
                              {sourceLabel} → {targetOpt.label}
                            </span>
                            {isDone && item.usedRemux && (
                              <span className="hidden sm:inline shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#0E7490]/10 text-[#0E7490] dark:bg-[#22D3EE]/15 dark:text-[#22D3EE]">
                                无损秒转
                              </span>
                            )}
                            {isDone && item.width && item.height && item.options.targetFormat !== 'mp3' ? (
                              <span className="hidden sm:inline shrink-0 text-[11px] font-mono text-neutral-400 dark:text-neutral-500">
                                {item.width}×{item.height}
                                {item.durationSec ? ` · ${formatDuration(item.durationSec)}` : ''}
                              </span>
                            ) : isDone && item.durationSec ? (
                              <span className="hidden sm:inline shrink-0 text-[11px] font-mono text-neutral-400 dark:text-neutral-500">
                                {formatDuration(item.durationSec)}
                              </span>
                            ) : null}
                          </div>

                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px]">
                            {isDone && item.outputSize !== undefined ? (
                              <>
                                <span className="font-mono text-neutral-500 dark:text-neutral-400">
                                  {formatBytes(item.originalSize)} →{' '}
                                  <strong className="text-neutral-900 dark:text-neutral-100">
                                    {formatBytes(item.outputSize)}
                                  </strong>
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded font-mono font-semibold text-[11px] ${
                                    isSmaller
                                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-neutral-200/80 text-neutral-700 dark:bg-white/[0.08] dark:text-neutral-300'
                                  }`}
                                >
                                  {formatSizeDeltaPercent(item.originalSize, item.outputSize)}
                                </span>
                              </>
                            ) : isUploading ? (
                              <span className="text-[#0E7490] dark:text-[#22D3EE] font-mono">
                                准备文件缓存中 {Math.round(item.progress)}% (
                                {formatBytes(item.originalSize)})
                              </span>
                            ) : isConverting ? (
                              <span className="text-[#0E7490] dark:text-[#22D3EE] font-mono">
                                正在转换为 {targetOpt.label} {Math.round(item.progress)}%
                                {item.speed ? ` · ${item.speed}` : ''}
                              </span>
                            ) : isError ? (
                              <span className="inline-flex items-center gap-1 text-[#BE123C] dark:text-[#FDA4AF] truncate">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{item.errorMsg || '转换失败'}</span>
                              </span>
                            ) : (
                              <span className="text-neutral-500 dark:text-neutral-400 font-mono">
                                {formatBytes(item.originalSize)} · 等待转换为 {targetOpt.label}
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
                                title={`预览 ${outputName}`}
                                className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium text-neutral-600 hover:text-neutral-950 hover:bg-neutral-200/70 dark:text-neutral-300 dark:hover:text-white dark:hover:bg-white/[0.08] disabled:opacity-50 transition-colors"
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
                                title={`已保存至：${item.savedPath}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                              >
                                <FolderOpen className="w-3.5 h-3.5" />
                                <span>打开位置</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleSaveItem(item)}
                                disabled={savingId === item.id}
                                title={isTauri() ? '保存到系统下载目录' : `下载 ${outputName}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-950 disabled:opacity-50 transition-colors"
                              >
                                {savingId === item.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                <span>{isTauri() ? '保存到下载' : '下载'}</span>
                              </button>
                            )}
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 ml-1 hidden md:block" />
                          </>
                        )}

                        {isError && (
                          <button
                            type="button"
                            onClick={() => handleRetryItem(item.id)}
                            title="重试转换"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium bg-[#0E7490] hover:bg-[#0C637A] text-white dark:bg-[#22D3EE] dark:hover:bg-[#38DCFA] dark:text-neutral-950 transition-colors"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>重试</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => videoConvertTaskStore.removeItem(item.id)}
                          title={isActive ? '取消并移除' : '从列表移除'}
                          aria-label={`移除 ${item.name}`}
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-950 hover:bg-neutral-200/70 dark:text-neutral-500 dark:hover:text-white dark:hover:bg-white/[0.08] transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isActive && (
                      <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-white/[0.08] overflow-hidden">
                        <div
                          style={{ width: `${Math.max(4, Math.min(100, item.progress))}%` }}
                          className="h-full rounded-full bg-[#0E7490] dark:bg-[#22D3EE] transition-all duration-200"
                        />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {/* Drag Over Overlay */}
          {isDraggingFile && (
            <div className="absolute inset-0 z-20 bg-[#0E7490]/10 dark:bg-[#22D3EE]/10 backdrop-blur-[2px] border-2 border-dashed border-[#0E7490] dark:border-[#22D3EE] rounded-xl m-2 flex flex-col items-center justify-center pointer-events-none">
              <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#18181C] shadow-lg flex items-center justify-center text-[#0E7490] dark:text-[#22D3EE] mb-2.5">
                <Upload className="w-6 h-6" />
              </div>
              <p className="text-[14px] font-semibold text-neutral-900 dark:text-white">
                松开鼠标添加文件并转为 {currentOpt.label}
              </p>
              <p className="text-[12px] text-neutral-600 dark:text-neutral-300 mt-0.5">
                {currentOpt.hint}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Output Preview Modal */}
      {previewState && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewState(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-[#141417] border border-neutral-200 dark:border-white/[0.12] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-neutral-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[13.5px] font-semibold text-neutral-900 dark:text-white truncate">
                  {buildConvertedVideoName(
                    previewState.item.name,
                    previewState.item.options.targetFormat
                  )}
                </span>
                {previewState.item.outputSize !== undefined && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[11.5px] font-semibold shrink-0">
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
                className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.08]"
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
                  <span className="text-[13px] text-neutral-300">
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
