import React, { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore } from 'react'
import {
  ArrowRightLeft,
  Upload,
  KeyRound,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Archive,
  X,
  Loader2,
} from 'lucide-react'
import {
  CONVERT_FORMAT_OPTIONS,
  TINYPNG_FILE_ACCEPT,
  TINYPNG_FREE_MONTHLY_LIMIT,
  buildConvertedFileName,
  formatBytes,
  formatMimeBadge,
  formatSizeDeltaPercent,
  isSupportedImageFile,
  useTinypngConfig,
  type ConvertTargetFormat,
} from '../../utils/tinypng'
import {
  convertTaskStore,
  getStoredConvertBg,
  getStoredConvertTarget,
  setStoredConvertBg,
  setStoredConvertTarget,
} from '../../utils/tinypngStores'
import { createZipBlob } from '../../utils/zip'
import { TinypngKeyBar } from './TinypngKeyBar'

interface ImageConvertToolProps {
  compact?: boolean
  embedded?: boolean
  isActivePane?: boolean
}

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, rgba(161,161,170,0.16) 25%, transparent 25%), linear-gradient(-45deg, rgba(161,161,170,0.16) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(161,161,170,0.16) 75%), linear-gradient(-45deg, transparent 75%, rgba(161,161,170,0.16) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
}

function getFormatLabel(mime: ConvertTargetFormat): string {
  return CONVERT_FORMAT_OPTIONS.find((opt) => opt.mime === mime)?.label ?? 'IMG'
}

export const ImageConvertTool: React.FC<ImageConvertToolProps> = ({
  compact = false,
  embedded = false,
  isActivePane = true,
}) => {
  const { items, noticeMsg } = useSyncExternalStore(
    convertTaskStore.subscribe,
    convertTaskStore.getSnapshot,
    convertTaskStore.getSnapshot
  )

  const [targetFormat, setTargetFormat] = useState<ConvertTargetFormat>(() =>
    getStoredConvertTarget()
  )
  const [jpegBackground, setJpegBackground] = useState<string>(() => getStoredConvertBg())
  const [brokenPreviewIds, setBrokenPreviewIds] = useState<Set<string>>(() => new Set())

  const {
    keyInfo,
    keyInput,
    setKeyInput,
    compressionCount,
    isVerifyingKey,
    keyFeedback,
    setKeyFeedback,
    saveAndVerifyKey,
    clearCustomKey,
    envKeyExists,
  } = useTinypngConfig()

  const [showKeyPanel, setShowKeyPanel] = useState(() => !keyInfo.key)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [isZipping, setIsZipping] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef<number>(0)
  const targetFormatRef = useRef<ConvertTargetFormat>(targetFormat)
  const jpegBgRef = useRef<string>(jpegBackground)

  targetFormatRef.current = targetFormat
  jpegBgRef.current = jpegBackground

  const enqueueFiles = useCallback((rawFiles: FileList | File[]) => {
    const started = convertTaskStore.enqueueFiles(rawFiles, () => ({
      targetType: targetFormatRef.current,
      jpegBackground: jpegBgRef.current,
    }))
    if (!started && convertTaskStore.getSnapshot().items.some((i) => i.status === 'pending')) {
      setShowKeyPanel(true)
    }
  }, [])

  useEffect(() => {
    if (!isActivePane) return

    const onWindowPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }

      const clipboardFiles = e.clipboardData?.files
      if (clipboardFiles && clipboardFiles.length > 0) {
        const imageFiles = Array.from(clipboardFiles).filter((f) =>
          isSupportedImageFile(f)
        )
        if (imageFiles.length > 0) {
          e.preventDefault()
          enqueueFiles(imageFiles)
        }
      }
    }

    window.addEventListener('paste', onWindowPaste)
    return () => window.removeEventListener('paste', onWindowPaste)
  }, [enqueueFiles, isActivePane])

  const handleTargetFormatChange = (nextFormat: ConvertTargetFormat) => {
    setTargetFormat(nextFormat)
    targetFormatRef.current = nextFormat
    setStoredConvertTarget(nextFormat)
    convertTaskStore.updatePendingMeta((meta) => ({
      ...meta,
      targetType: nextFormat,
    }))
  }

  const handleJpegBackgroundChange = (nextBg: string) => {
    setJpegBackground(nextBg)
    jpegBgRef.current = nextBg
    setStoredConvertBg(nextBg)
    convertTaskStore.updatePendingMeta((meta) => ({
      ...meta,
      jpegBackground: nextBg,
    }))
  }

  const handleSaveAndVerifyKey = async (e: React.FormEvent) => {
    e.preventDefault()
    const result = await saveAndVerifyKey(keyInput)
    if (result.saved) {
      convertTaskStore.setNoticeMsg(null)
      convertTaskStore.pumpQueue()
    }
  }

  const handleConvertPending = () => {
    const started = convertTaskStore.startPendingOrErrors(() => ({
      targetType: targetFormatRef.current,
      jpegBackground: jpegBgRef.current,
    }))
    if (!started) {
      setShowKeyPanel(true)
      setKeyFeedback({ type: 'error', text: '请先输入并保存 TinyPNG API Key' })
    }
  }

  const handleReconvertAllToCurrent = () => {
    const started = convertTaskStore.reprocessAll(() => ({
      targetType: targetFormatRef.current,
      jpegBackground: jpegBgRef.current,
    }))
    if (!started) {
      setShowKeyPanel(true)
      setKeyFeedback({ type: 'error', text: '请先配置 TinyPNG API Key' })
    }
  }

  const handleRetryItem = (id: string) => {
    const started = convertTaskStore.retryItem(id, () => ({
      targetType: targetFormatRef.current,
      jpegBackground: jpegBgRef.current,
    }))
    if (!started) {
      setShowKeyPanel(true)
      setKeyFeedback({ type: 'error', text: '请先配置 TinyPNG API Key' })
    }
  }

  const handleRemoveItem = (id: string) => {
    convertTaskStore.removeItem(id)
  }

  const handleClearAll = () => {
    setBrokenPreviewIds(new Set())
    convertTaskStore.clearAll()
  }

  const triggerDownload = (url: string, filename: string) => {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const handleDownloadSingle = (item: (typeof items)[number]) => {
    if (!item.resultUrl) return
    triggerDownload(item.resultUrl, buildConvertedFileName(item.name, item.meta.targetType))
  }

  const handleDownloadAll = async () => {
    const doneItems = items.filter((item) => item.status === 'done' && item.resultBlob)
    if (doneItems.length === 0) return

    if (doneItems.length === 1) {
      handleDownloadSingle(doneItems[0])
      return
    }

    setIsZipping(true)
    try {
      const entries = await Promise.all(
        doneItems.map(async (item) => {
          const buf = await item.resultBlob!.arrayBuffer()
          return {
            name: buildConvertedFileName(item.name, item.meta.targetType),
            data: new Uint8Array(buf),
          }
        })
      )
      const zipBlob = createZipBlob(entries)
      const zipUrl = URL.createObjectURL(zipBlob)
      triggerDownload(zipUrl, 'tinypng-converted.zip')
      window.setTimeout(() => URL.revokeObjectURL(zipUrl), 10_000)
    } finally {
      setIsZipping(false)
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
    let convertingCount = 0
    let hasDifferentDoneTarget = false

    for (const item of items) {
      if (item.status === 'done') {
        doneCount += 1
        if (item.meta.targetType !== targetFormat) {
          hasDifferentDoneTarget = true
        }
      } else if (item.status === 'processing') {
        convertingCount += 1
      } else {
        pendingOrErrorCount += 1
      }
    }

    return {
      total: items.length,
      doneCount,
      pendingOrErrorCount,
      convertingCount,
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
            : 'rounded-xl bg-white border border-neutral-200/90 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#111115] dark:border-white/[0.08] dark:shadow-none'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={TINYPNG_FILE_ACCEPT}
          onChange={(e) => {
            if (e.target.files) {
              enqueueFiles(e.target.files)
            }
            e.target.value = ''
          }}
          className="hidden"
          aria-label="添加图片"
        />

        {/* Top Action Bar */}
        <div
          className={`shrink-0 border-b border-neutral-200/80 bg-neutral-50/75 dark:border-white/[0.07] dark:bg-[#0D0D10] flex flex-wrap items-center justify-between gap-2 ${
            compact ? 'px-3 py-1.5' : 'px-3.5 py-2'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex items-center gap-1.5 rounded-lg font-medium bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-950 transition-colors shrink-0 ${
                compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12px]'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>添加</span>
            </button>

            {/* Target Format Switcher */}
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-neutral-200/65 border border-neutral-200/90 dark:bg-white/[0.04] dark:border-white/[0.08]">
              {CONVERT_FORMAT_OPTIONS.map((opt) => {
                const isSelected = targetFormat === opt.mime
                return (
                  <button
                    key={opt.mime}
                    type="button"
                    onClick={() => handleTargetFormatChange(opt.mime)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-medium transition-colors ${
                      isSelected
                        ? 'bg-[#0891B2] text-white dark:bg-[#22D3EE] dark:text-neutral-950'
                        : 'text-neutral-500 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>

            {/* Background fill for transparent images converted to JPG */}
            {targetFormat === 'image/jpeg' && (
              <div
                title="JPG 透明背景填充色"
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-white border border-neutral-200 dark:bg-white/[0.04] dark:border-white/[0.08] text-[11px]"
              >
                <span className="text-neutral-500 dark:text-neutral-400">底色</span>
                <button
                  type="button"
                  onClick={() => handleJpegBackgroundChange('#FFFFFF')}
                  title="纯白"
                  className={`w-3.5 h-3.5 rounded-full bg-white border ${
                    jpegBackground.toUpperCase() === '#FFFFFF'
                      ? 'ring-2 ring-[#0891B2] dark:ring-[#22D3EE] border-neutral-400'
                      : 'border-neutral-300'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => handleJpegBackgroundChange('#000000')}
                  title="纯黑"
                  className={`w-3.5 h-3.5 rounded-full bg-black border ${
                    jpegBackground.toUpperCase() === '#000000'
                      ? 'ring-2 ring-[#0891B2] dark:ring-[#22D3EE] border-neutral-400'
                      : 'border-neutral-600'
                  }`}
                />
                <label className="relative flex items-center cursor-pointer" title="自定义">
                  <input
                    type="color"
                    value={jpegBackground}
                    onChange={(e) => handleJpegBackgroundChange(e.target.value.toUpperCase())}
                    aria-label="自定义透明背景填充色"
                    className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer rounded"
                  />
                </label>
              </div>
            )}

            {stats.pendingOrErrorCount > 0 && (
              <button
                type="button"
                onClick={handleConvertPending}
                className={`inline-flex items-center gap-1.5 rounded-lg font-medium bg-[#0891B2] hover:bg-[#0E7490] text-white dark:bg-[#22D3EE] dark:hover:bg-[#38DCFA] dark:text-neutral-950 transition-colors shrink-0 ${
                  compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12px]'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>转换 ({stats.pendingOrErrorCount})</span>
              </button>
            )}

            {stats.hasDifferentDoneTarget && stats.convertingCount === 0 && (
              <button
                type="button"
                onClick={handleReconvertAllToCurrent}
                className={`inline-flex items-center gap-1.5 rounded-lg font-medium bg-white hover:bg-neutral-100 text-neutral-700 border border-neutral-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.09] dark:text-neutral-200 dark:border-white/[0.08] transition-colors shrink-0 ${
                  compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12px]'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>重转为 {getFormatLabel(targetFormat)}</span>
              </button>
            )}

            {stats.doneCount > 0 && (
              <button
                type="button"
                onClick={handleDownloadAll}
                disabled={isZipping}
                className={`inline-flex items-center gap-1.5 rounded-lg font-medium bg-white hover:bg-neutral-100 text-neutral-700 border border-neutral-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.09] dark:text-neutral-200 dark:border-white/[0.08] disabled:opacity-50 transition-colors shrink-0 ${
                  compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12px]'
                }`}
              >
                {isZipping ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : stats.doneCount > 1 ? (
                  <Archive className="w-3.5 h-3.5" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {stats.doneCount > 1 ? `导出 ZIP (${stats.doneCount})` : '下载'}
                </span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {compressionCount !== null && (
              <span
                title="TinyPNG 本月已用额度"
                className="inline-flex items-center px-2 py-1 rounded-md bg-white border border-neutral-200 text-[11px] font-mono text-neutral-600 dark:bg-white/[0.04] dark:border-white/[0.08] dark:text-neutral-300 tabular-nums"
              >
                {compressionCount}/{TINYPNG_FREE_MONTHLY_LIMIT}
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowKeyPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium border transition-colors ${
                keyInfo.source === 'none'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300'
                  : showKeyPanel
                    ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-white dark:text-neutral-950 dark:border-white'
                    : 'bg-white hover:bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] dark:text-neutral-300 dark:border-white/[0.08]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                {keyInfo.source === 'custom'
                  ? 'Key · 自定义'
                  : keyInfo.source === 'env'
                    ? 'Key · 内置'
                    : '配置 Key'}
              </span>
            </button>

            {items.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                title="清空"
                aria-label="清空"
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-950 hover:bg-neutral-200/60 dark:text-neutral-500 dark:hover:text-white dark:hover:bg-white/[0.07] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Shared Collapsible API Key Config Bar */}
        {showKeyPanel && (
          <TinypngKeyBar
            keyInput={keyInput}
            onKeyInputChange={setKeyInput}
            keySource={keyInfo.source}
            envKeyExists={envKeyExists}
            isVerifying={isVerifyingKey}
            feedback={keyFeedback}
            onSubmit={handleSaveAndVerifyKey}
            onClearCustom={clearCustomKey}
            onClose={() => setShowKeyPanel(false)}
          />
        )}

        {/* Notice Banner */}
        {noticeMsg && (
          <div className="shrink-0 px-3.5 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-between gap-2 text-[12px] text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{noticeMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => convertTaskStore.setNoticeMsg(null)}
              className="text-[11.5px] font-medium hover:underline shrink-0"
            >
              关闭
            </button>
          </div>
        )}

        {/* Summary Bar */}
        {items.length > 0 && (
          <div className="shrink-0 px-3.5 py-1.5 border-b border-neutral-200/80 bg-neutral-50/50 dark:border-white/[0.07] dark:bg-[#0D0D10]/60 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
            <div className="flex items-center gap-3 text-neutral-500 dark:text-neutral-400 tabular-nums">
              <span>
                <strong className="text-neutral-900 dark:text-white">{stats.doneCount}</strong>/{stats.total} 已完成
              </span>
              {stats.convertingCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[#0891B2] dark:text-[#22D3EE]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  转换中 {stats.convertingCount}
                </span>
              )}
            </div>

            <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
              单张消耗 2 额度
            </span>
          </div>
        )}

        {/* Main Content Area */}
        <div className="relative flex-1 min-h-0 overflow-y-auto">
          {items.length === 0 ? (
            <div className="h-full min-h-[240px] flex items-center justify-center p-4">
              <div
                className={`w-full max-w-sm rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 hover:border-[#0891B2]/55 dark:bg-white/[0.02] dark:border-white/[0.14] dark:hover:border-[#22D3EE]/45 text-center transition-colors ${
                  compact ? 'p-4' : 'p-6'
                }`}
              >
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full flex flex-col items-center cursor-pointer"
                >
                  <div className="mb-2.5 w-10 h-10 rounded-lg bg-[#0891B2]/[0.08] ring-1 ring-[#0891B2]/20 dark:bg-[#22D3EE]/[0.10] dark:ring-[#22D3EE]/20 flex items-center justify-center text-[#0891B2] dark:text-[#22D3EE]">
                    <ArrowRightLeft className="w-5 h-5" />
                  </div>
                  <p
                    className={`font-medium text-neutral-900 dark:text-white ${
                      compact ? 'text-[12.5px]' : 'text-[13.5px]'
                    }`}
                  >
                    拖入或 ⌘V 粘贴图片
                  </p>
                  <p className="mt-1 text-[11.5px] text-neutral-500 dark:text-neutral-400 font-mono">
                    PNG · JPG · WebP · AVIF · JXL
                  </p>
                </button>

                {keyInfo.source === 'none' && (
                  <div className="mt-3.5 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowKeyPanel(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-amber-500/12 hover:bg-amber-500/18 text-amber-800 dark:text-amber-300 border border-amber-500/25 transition-colors"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>配置 Key</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className={`divide-y divide-neutral-200/70 dark:divide-white/[0.06] ${compact ? 'p-1.5' : 'p-2.5'}`}>
              {items.map((item) => {
                const isDone = item.status === 'done'
                const isConverting = item.status === 'processing'
                const isError = item.status === 'error'
                const sourceLabel = formatMimeBadge(item.sourceType, item.name)
                const targetLabel = getFormatLabel(item.meta.targetType)
                const outputFileName = buildConvertedFileName(item.name, item.meta.targetType)
                const previewUrl = item.resultUrl || item.originalUrl
                const isBrokenPreview = brokenPreviewIds.has(item.id)
                const isSmaller =
                  item.resultSize !== undefined && item.resultSize <= item.originalSize

                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-3 rounded-lg transition-colors hover:bg-neutral-50 dark:hover:bg-white/[0.025] ${
                      compact ? 'px-2 py-2' : 'px-2.5 py-2'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div
                        style={CHECKERBOARD_STYLE}
                        className={`relative shrink-0 rounded-lg overflow-hidden border border-neutral-200 dark:border-white/[0.10] flex items-center justify-center ${
                          compact ? 'w-9 h-9' : 'w-11 h-11'
                        }`}
                      >
                        {isBrokenPreview ? (
                          <span className="text-[10.5px] font-mono font-semibold text-neutral-600 dark:text-neutral-300">
                            {isDone ? targetLabel : sourceLabel}
                          </span>
                        ) : (
                          <img
                            src={previewUrl}
                            alt={outputFileName}
                            onError={() =>
                              setBrokenPreviewIds((prev) => {
                                const next = new Set(prev)
                                next.add(item.id)
                                return next
                              })
                            }
                            className="w-full h-full object-contain"
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[12.5px] font-medium text-neutral-900 dark:text-neutral-100 truncate">
                            {isDone ? outputFileName : item.name}
                          </span>
                          <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-neutral-100 text-neutral-600 border border-neutral-200/80 dark:bg-white/[0.05] dark:text-neutral-300 dark:border-white/[0.08]">
                            {sourceLabel} → {targetLabel}
                          </span>
                          {item.width && item.height ? (
                            <span className="hidden sm:inline shrink-0 text-[11px] font-mono text-neutral-400 dark:text-neutral-500">
                              {item.width}×{item.height}
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                          {isDone && item.resultSize !== undefined ? (
                            <>
                              <span className="font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                                {formatBytes(item.originalSize)} →{' '}
                                <strong className="text-neutral-900 dark:text-neutral-100">
                                  {formatBytes(item.resultSize)}
                                </strong>
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded font-mono font-semibold text-[10.5px] ${
                                  isSmaller
                                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-neutral-200/80 text-neutral-700 dark:bg-white/[0.08] dark:text-neutral-300'
                                }`}
                              >
                                {formatSizeDeltaPercent(item.originalSize, item.resultSize)}
                              </span>
                            </>
                          ) : isConverting ? (
                            <span className="inline-flex items-center gap-1.5 text-[#0891B2] dark:text-[#22D3EE]">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>转换中…</span>
                            </span>
                          ) : isError ? (
                            <span className="inline-flex items-center gap-1 text-[#BE123C] dark:text-[#FDA4AF] truncate">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{item.errorMsg || '失败'}</span>
                            </span>
                          ) : (
                            <span className="text-neutral-400 dark:text-neutral-500 font-mono">
                              {formatBytes(item.originalSize)} · 待转换
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isDone && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleDownloadSingle(item)}
                            title={`下载 ${outputFileName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-medium bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-950 transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>下载</span>
                          </button>
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 ml-0.5 hidden md:block" />
                        </>
                      )}

                      {isError && (
                        <button
                          type="button"
                          onClick={() => handleRetryItem(item.id)}
                          title="重试"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-medium bg-[#0891B2] hover:bg-[#0E7490] text-white dark:bg-[#22D3EE] dark:hover:bg-[#38DCFA] dark:text-neutral-950 transition-colors"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>重试</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        title="移除"
                        aria-label={`移除 ${item.name}`}
                        className="p-1.5 rounded-md text-neutral-400 hover:text-neutral-950 hover:bg-neutral-200/60 dark:text-neutral-500 dark:hover:text-white dark:hover:bg-white/[0.07] transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Drag Over Overlay */}
          {isDraggingFile && (
            <div className="absolute inset-0 z-20 bg-[#0891B2]/8 dark:bg-[#22D3EE]/8 backdrop-blur-[2px] border-2 border-dashed border-[#0891B2] dark:border-[#22D3EE] rounded-xl m-2 flex flex-col items-center justify-center pointer-events-none">
              <Upload className="w-6 h-6 text-[#0891B2] dark:text-[#22D3EE] mb-1.5" />
              <p className="text-[13px] font-medium text-neutral-900 dark:text-white">
                松开转为 {getFormatLabel(targetFormat)}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
