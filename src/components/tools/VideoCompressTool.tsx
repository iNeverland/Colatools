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
import { formatBytes, formatSizeDeltaPercent } from '../../utils/tinypng'
import {
  VIDEO_FILE_ACCEPT,
  VIDEO_PRESET_OPTIONS,
  buildCompressedVideoName,
  formatDuration,
  getStoredStripAudio,
  getStoredVideoPreset,
  loadCompressedVideoPreviewUrl,
  revealSavedVideoFile,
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
    saveAndCheckPath,
  } = useLocalFfmpeg()

  const [showFfmpegPanel, setShowFfmpegPanel] = useState<boolean>(false)
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [previewState, setPreviewState] = useState<{
    item: VideoTaskItem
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
      videoTaskStore.enqueueFiles(rawFiles, { preset, stripAudio }, canAutoStart)
      if (!canAutoStart) {
        setShowFfmpegPanel(true)
      }
    },
    [preset, stripAudio]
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
    if (!item.outputId) return
    setSavingId(item.id)
    try {
      const suggested = buildCompressedVideoName(item.name, item.options.preset)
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
    if (!item.outputId || item.outputSize === undefined) return
    setLoadingPreviewId(item.id)
    try {
      const loaded = await loadCompressedVideoPreviewUrl(
        item.outputId,
        item.outputSize,
        'video/mp4'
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
      videoTaskStore.setNoticeMsg(
        err instanceof Error ? err.message : '加载视频预览失败'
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
          accept={VIDEO_FILE_ACCEPT}
          onChange={(e) => {
            if (e.target.files) {
              enqueueFiles(e.target.files)
            }
            e.target.value = ''
          }}
          className="hidden"
          aria-label="选择需要压缩的视频"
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

            {/* 3-tier Quality Preset Selector */}
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-neutral-100 border border-neutral-200 dark:bg-[#101013] dark:border-white/[0.10]">
              {VIDEO_PRESET_OPTIONS.map((opt) => {
                const isSelected = preset === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handlePresetChange(opt.id)}
                    title={opt.detail}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-medium transition-colors ${
                      isSelected
                        ? 'bg-[#0E7490] text-white dark:bg-[#22D3EE] dark:text-neutral-950 shadow-2xs'
                        : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {!compact && (
                      <span
                        className={`text-[10px] hidden lg:inline ${
                          isSelected
                            ? 'text-white/80 dark:text-neutral-950/75'
                            : 'text-neutral-400 dark:text-neutral-500'
                        }`}
                      >
                        · {opt.shortDesc}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            <button
              type="button"
              onClick={handleToggleStripAudio}
              title={stripAudio ? '当前：移除音轨（静音输出）' : '当前：保留视频原音轨'}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium border transition-colors ${
                stripAudio
                  ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-white dark:text-neutral-950 dark:border-white'
                  : 'bg-neutral-100 hover:bg-neutral-200/80 text-neutral-700 border-neutral-200 dark:bg-[#1C1C21] dark:hover:bg-[#26262C] dark:text-neutral-300 dark:border-white/[0.10]'
              }`}
            >
              {stripAudio ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              <span>{stripAudio ? '已静音' : '保留音频'}</span>
            </button>

            {stats.pendingOrErrorCount > 0 && (
              <button
                type="button"
                onClick={handleStartPending}
                className={`inline-flex items-center gap-1.5 rounded-lg font-medium bg-[#0E7490] hover:bg-[#0C637A] text-white dark:bg-[#22D3EE] dark:hover:bg-[#38DCFA] dark:text-neutral-950 shadow-2xs transition-colors shrink-0 ${
                  compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12.5px]'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>开始压缩 ({stats.pendingOrErrorCount})</span>
              </button>
            )}

            {stats.hasDifferentDonePreset && stats.activeCount === 0 && (
              <button
                type="button"
                onClick={handleRecompressAll}
                className={`inline-flex items-center gap-1.5 rounded-lg font-medium bg-neutral-100 hover:bg-neutral-200/80 text-neutral-800 border border-neutral-300 dark:bg-[#1C1C21] dark:hover:bg-[#26262C] dark:text-neutral-200 dark:border-white/[0.10] transition-colors shrink-0 ${
                  compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12.5px]'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>按「{getPresetLabel(preset)}」重压</span>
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
                onClick={() => videoTaskStore.clearAll()}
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
              onClick={() => videoTaskStore.setNoticeMsg(null)}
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
                共 <strong className="text-neutral-900 dark:text-white">{stats.total}</strong> 个视频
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

            {stats.doneCount > 0 && (
              <div className="flex items-center gap-2 font-mono text-[11.5px]">
                <span className="text-neutral-500 dark:text-neutral-400">
                  {formatBytes(stats.totalInputDone)} → {formatBytes(stats.totalOutputDone)}
                </span>
                {stats.savedBytes > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
                    节省 {formatBytes(stats.savedBytes)} (
                    {formatSizeDeltaPercent(stats.totalInputDone, stats.totalOutputDone)})
                  </span>
                )}
              </div>
            )}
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
                  <FileVideo className="w-5 h-5" />
                </div>
                <p
                  className={`font-semibold text-neutral-900 dark:text-white ${
                    compact ? 'text-[13px]' : 'text-[14.5px]'
                  }`}
                >
                  拖拽视频文件到此处开始本地压缩
                </p>
                <p className="mt-1.5 text-[12px] text-neutral-600 dark:text-neutral-400">
                  支持 MP4、MOV、MKV、WebM、AVI 等常见格式，由本机 FFmpeg 离线压制输出 MP4
                </p>
              </div>
            </div>
          ) : (
            <div className={`divide-y divide-neutral-200/80 dark:divide-white/[0.06] ${compact ? 'p-2' : 'p-3'}`}>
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
                            <FileVideo className="w-5 h-5" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100 truncate">
                              {item.name}
                            </span>
                            <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium bg-neutral-100 text-neutral-700 border border-neutral-200 dark:bg-white/[0.06] dark:text-neutral-200 dark:border-white/[0.08]">
                              {getPresetLabel(item.options.preset)}
                              {item.options.stripAudio ? ' · 静音' : ''}
                            </span>
                            {isDone && item.width && item.height ? (
                              <span className="hidden sm:inline shrink-0 text-[11px] font-mono text-neutral-400 dark:text-neutral-500">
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
                                准备视频缓存中 {Math.round(item.progress)}% (
                                {formatBytes(item.originalSize)})
                              </span>
                            ) : isCompressing ? (
                              <span className="text-[#0E7490] dark:text-[#22D3EE] font-mono">
                                FFmpeg 压制中 {Math.round(item.progress)}%
                                {item.speed ? ` · ${item.speed}` : ''}
                              </span>
                            ) : isError ? (
                              <span className="inline-flex items-center gap-1 text-[#BE123C] dark:text-[#FDA4AF] truncate">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{item.errorMsg || '压缩失败'}</span>
                              </span>
                            ) : (
                              <span className="text-neutral-500 dark:text-neutral-400 font-mono">
                                {formatBytes(item.originalSize)} · 等待压缩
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
                              disabled={loadingPreviewId === item.id}
                              title="预览压缩后视频"
                              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium text-neutral-600 hover:text-neutral-950 hover:bg-neutral-200/70 dark:text-neutral-300 dark:hover:text-white dark:hover:bg-white/[0.08] disabled:opacity-50 transition-colors"
                            >
                              {loadingPreviewId === item.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                              <span>预览</span>
                            </button>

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
                                title={isTauri() ? '保存到系统下载目录' : '下载压缩后视频'}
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
                            title="重试压缩"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium bg-[#0E7490] hover:bg-[#0C637A] text-white dark:bg-[#22D3EE] dark:hover:bg-[#38DCFA] dark:text-neutral-950 transition-colors"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>重试</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => videoTaskStore.removeItem(item.id)}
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
                松开鼠标添加视频（{getPresetLabel(preset)}）
              </p>
              <p className="text-[12px] text-neutral-600 dark:text-neutral-300 mt-0.5">
                由本机 FFmpeg 离线压制为 MP4
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Video Preview Modal */}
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
                  {buildCompressedVideoName(
                    previewState.item.name,
                    previewState.item.options.preset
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
                aria-label="关闭视频预览"
                className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.08]"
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
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
