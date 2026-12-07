import React, { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore } from 'react'
import {
  ImageDown,
  Upload,
  KeyRound,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Archive,
  Columns2,
  X,
} from 'lucide-react'
import { Alert, Button, Card, Chip, Spinner, Tooltip } from '@heroui/react'
import {
  TINYPNG_FILE_ACCEPT,
  TINYPNG_FREE_MONTHLY_LIMIT,
  buildDownloadFileName,
  formatBytes,
  formatMimeBadge,
  formatSavedPercent,
  getStoredKeepOriginalName,
  isSupportedImageFile,
  setStoredKeepOriginalName,
  useTinypngConfig,
} from '../../utils/tinypng'
import { compressTaskStore } from '../../utils/tinypngStores'
import { createZipBlob } from '../../utils/zip'
import { TinypngKeyBar } from './TinypngKeyBar'

interface ImageCompressToolProps {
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

export const ImageCompressTool: React.FC<ImageCompressToolProps> = ({
  compact = false,
  embedded = false,
  isActivePane = true,
}) => {
  const { items, noticeMsg } = useSyncExternalStore(
    compressTaskStore.subscribe,
    compressTaskStore.getSnapshot,
    compressTaskStore.getSnapshot
  )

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
  const [keepOriginalName, setKeepOriginalName] = useState<boolean>(() =>
    getStoredKeepOriginalName()
  )
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [isZipping, setIsZipping] = useState(false)
  const [compareItemId, setCompareItemId] = useState<string | null>(null)
  const [compareSplit, setCompareSplit] = useState<number>(50)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef<number>(0)

  const enqueueFiles = useCallback((rawFiles: FileList | File[]) => {
    const started = compressTaskStore.enqueueFiles(rawFiles, () => ({}))
    if (!started && compressTaskStore.getSnapshot().items.some((i) => i.status === 'pending')) {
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

  useEffect(() => {
    if (!compareItemId) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCompareItemId(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [compareItemId])

  const handleSaveAndVerifyKey = async (e: React.FormEvent) => {
    e.preventDefault()
    const result = await saveAndVerifyKey(keyInput)
    if (result.saved) {
      compressTaskStore.setNoticeMsg(null)
      compressTaskStore.pumpQueue()
    }
  }

  const handleToggleSuffix = () => {
    const next = !keepOriginalName
    setKeepOriginalName(next)
    setStoredKeepOriginalName(next)
  }

  const handleCompressPending = () => {
    if (!compressTaskStore.startPendingOrErrors()) {
      setShowKeyPanel(true)
      setKeyFeedback({ type: 'error', text: '请先输入并保存 TinyPNG API Key' })
    }
  }

  const handleRetryItem = (id: string) => {
    if (!compressTaskStore.retryItem(id)) {
      setShowKeyPanel(true)
      setKeyFeedback({ type: 'error', text: '请先配置 TinyPNG API Key' })
    }
  }

  const handleRemoveItem = (id: string) => {
    if (compareItemId === id) {
      setCompareItemId(null)
    }
    compressTaskStore.removeItem(id)
  }

  const handleClearAll = () => {
    setCompareItemId(null)
    compressTaskStore.clearAll()
  }

  const triggerDownload = (url: string, filename: string) => {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const handleDownloadSingle = (
    item: (typeof items)[number]
  ) => {
    if (!item.resultUrl) return
    triggerDownload(item.resultUrl, buildDownloadFileName(item.name, keepOriginalName))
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
            name: buildDownloadFileName(item.name, keepOriginalName),
            data: new Uint8Array(buf),
          }
        })
      )
      const zipBlob = createZipBlob(entries)
      const zipUrl = URL.createObjectURL(zipBlob)
      triggerDownload(zipUrl, 'tinypng-compressed.zip')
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
    let compressingCount = 0
    let totalInputDone = 0
    let totalOutputDone = 0

    for (const item of items) {
      if (item.status === 'done') {
        doneCount += 1
        totalInputDone += item.originalSize
        totalOutputDone += item.resultSize ?? item.originalSize
      } else if (item.status === 'processing') {
        compressingCount += 1
      } else {
        pendingOrErrorCount += 1
      }
    }

    const savedBytes = Math.max(0, totalInputDone - totalOutputDone)
    return {
      total: items.length,
      doneCount,
      pendingOrErrorCount,
      compressingCount,
      totalInputDone,
      totalOutputDone,
      savedBytes,
    }
  }, [items])

  const compareItem = useMemo(
    () => (compareItemId ? (items.find((item) => item.id === compareItemId) ?? null) : null),
    [compareItemId, items]
  )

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

            {stats.pendingOrErrorCount > 0 && (
              <Button
                size="sm"
                variant="primary"
                onPress={handleCompressPending}
                className="h-8 px-3 rounded-lg text-[12px] font-medium bg-[var(--ui-action-surface)] hover:bg-[var(--ui-action-pressed)] text-[var(--ui-action-on-primary)] dark:bg-[var(--ui-action-surface)] dark:hover:bg-[var(--ui-action-pressed)] dark:text-[var(--ui-action-on-primary)] shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>压缩 ({stats.pendingOrErrorCount})</span>
              </Button>
            )}

            {stats.doneCount > 0 && (
              <Button
                size="sm"
                variant="secondary"
                onPress={() => void handleDownloadAll()}
                isDisabled={isZipping}
                className="h-8 px-3 rounded-lg text-[12px] font-medium shrink-0"
              >
                {isZipping ? (
                  <Spinner size="sm" color="current" />
                ) : stats.doneCount > 1 ? (
                  <Archive className="w-3.5 h-3.5" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {stats.doneCount > 1 ? `导出 ZIP (${stats.doneCount})` : '下载'}
                </span>
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {compressionCount !== null && (
              <Tooltip.Root delay={300}>
                <Chip
                  size="sm"
                  variant="secondary"
                  className="bg-white border border-[var(--ui-border-subtle)] text-[11px] font-mono text-[var(--ui-text-secondary)] dark:bg-white/[0.04] dark:border-white/[0.08] dark:text-[var(--ui-text-placeholder)] tabular-nums"
                >
                  <Chip.Label>
                    {compressionCount}/{TINYPNG_FREE_MONTHLY_LIMIT}
                  </Chip.Label>
                </Chip>
                <Tooltip.Content placement="bottom" offset={6}>
                  TinyPNG 本月已用额度
                </Tooltip.Content>
              </Tooltip.Root>
            )}

            <Button
              size="sm"
              variant="outline"
              onPress={handleToggleSuffix}
              className="hidden sm:inline-flex h-7 px-2 rounded-md text-[11px] font-mono"
            >
              {keepOriginalName ? '原名' : '+min'}
            </Button>

            <Button
              size="sm"
              variant={keyInfo.source === 'none' ? 'secondary' : showKeyPanel ? 'primary' : 'outline'}
              onPress={() => setShowKeyPanel((v) => !v)}
              className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium ${
                keyInfo.source === 'none'
                  ? 'bg-[var(--ui-state-bg-warning)] border-[var(--ui-status-warning)]/35 text-[var(--ui-status-warning)] hover:bg-[var(--ui-status-warning)]/15 dark:text-[var(--ui-status-warning)]'
                  : ''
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
            </Button>

            {items.length > 0 && (
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                onPress={handleClearAll}
                aria-label="清空"
                className="w-7 h-7 min-w-7 rounded-lg text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* Collapsible API Key Config Bar */}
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
                onPress={() => compressTaskStore.setNoticeMsg(null)}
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
              {stats.compressingCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)]">
                  <Spinner size="sm" color="accent" />
                  处理中 {stats.compressingCount}
                </span>
              )}
            </div>

            {stats.doneCount > 0 && (
              <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                <span className="text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)]">
                  {formatBytes(stats.totalInputDone)} → {formatBytes(stats.totalOutputDone)}
                </span>
                <Chip size="sm" variant="soft" color="success" className="font-mono text-[11px] font-semibold">
                  <Chip.Label>
                    -{formatBytes(stats.savedBytes)} ({formatSavedPercent(stats.totalInputDone, stats.totalOutputDone)})
                  </Chip.Label>
                </Chip>
              </div>
            )}
          </div>
        )}

        {/* Main Content Area */}
        <div className="relative flex-1 min-h-0 overflow-y-auto">
          {items.length === 0 ? (
            <div className="h-full min-h-[240px] flex items-center justify-center p-4">
              <div
                className={`w-full max-w-sm rounded-xl border border-dashed border-[var(--ui-border-control)] bg-[var(--ui-background)]/70 hover:border-[var(--ui-action-primary)]/55 dark:bg-white/[0.02] dark:border-white/[0.14] dark:hover:border-[var(--ui-action-primary)]/45 text-center transition-colors ${
                  compact ? 'p-4' : 'p-6'
                }`}
              >
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full flex flex-col items-center cursor-pointer"
                >
                  <div className="mb-2.5 w-10 h-10 rounded-lg bg-[var(--ui-action-wash)] ring-1 ring-[var(--ui-action-primary)]/20 dark:bg-[var(--ui-action-wash)] dark:ring-[var(--ui-action-primary)]/20 flex items-center justify-center text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)]">
                    <ImageDown className="w-5 h-5" />
                  </div>
                  <p
                    className={`font-medium text-[var(--ui-text-primary)] dark:text-white ${
                      compact ? 'text-[12.5px]' : 'text-[13.5px]'
                    }`}
                  >
                    拖入或 ⌘V 粘贴图片
                  </p>
                  <p className="mt-1 text-[11.5px] text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] font-mono">
                    PNG · JPG · WebP · AVIF · JXL
                  </p>
                </button>

                {keyInfo.source === 'none' && (
                  <div className="mt-3.5 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowKeyPanel(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-[var(--ui-state-bg-warning)] hover:bg-[var(--ui-status-warning)]/18 text-[var(--ui-status-warning)] dark:text-[var(--ui-status-warning)] border border-[var(--ui-status-warning)]/35 transition-colors"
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
                const isCompressing = item.status === 'processing'
                const isError = item.status === 'error'
                const previewUrl = item.resultUrl || item.originalUrl

                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-3 rounded-lg transition-colors hover:bg-[var(--ui-background)] dark:hover:bg-white/[0.025] ${
                      compact ? 'px-2 py-2' : 'px-2.5 py-2'
                    }`}
                  >
                    {/* Left: Thumbnail + File Meta */}
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (isDone) {
                            setCompareSplit(50)
                            setCompareItemId(item.id)
                          }
                        }}
                        disabled={!isDone}
                        style={CHECKERBOARD_STYLE}
                        title={isDone ? '对比' : item.name}
                        className={`relative shrink-0 rounded-lg overflow-hidden border border-[var(--ui-border-subtle)] dark:border-white/[0.10] flex items-center justify-center ${
                          compact ? 'w-9 h-9' : 'w-11 h-11'
                        } ${isDone ? 'cursor-pointer hover:ring-2 hover:ring-[var(--ui-action-primary)]/40 dark:hover:ring-[var(--ui-action-primary)]/40' : 'cursor-default'}`}
                      >
                        <img
                          src={previewUrl}
                          alt={item.name}
                          className="w-full h-full object-contain"
                        />
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[12.5px] font-medium text-[var(--ui-text-primary)] dark:text-[var(--ui-text-primary)] truncate">
                            {item.name}
                          </span>
                          <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-[var(--ui-surface-tinted)] text-[var(--ui-text-secondary)] border border-[var(--ui-border-subtle)]/80 dark:bg-white/[0.05] dark:text-[var(--ui-text-placeholder)] dark:border-white/[0.08]">
                            {formatMimeBadge(item.outputType || item.sourceType, item.name)}
                          </span>
                          {item.width && item.height ? (
                            <span className="hidden sm:inline shrink-0 text-[11px] font-mono text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">
                              {item.width}×{item.height}
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                          {isDone && item.resultSize !== undefined ? (
                            <>
                              <span className="font-mono text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] tabular-nums">
                                {formatBytes(item.originalSize)} →{' '}
                                <strong className="text-[var(--ui-text-primary)] dark:text-[var(--ui-text-primary)]">
                                  {formatBytes(item.resultSize)}
                                </strong>
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[var(--ui-state-bg-success)] text-[var(--ui-status-success)] dark:text-[var(--ui-status-success)] font-mono font-semibold text-[10.5px]">
                                {formatSavedPercent(item.originalSize, item.resultSize)}
                              </span>
                            </>
                          ) : isCompressing ? (
                            <span className="inline-flex items-center gap-1.5 text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)]">
                              <Spinner size="sm" color="accent" />
                              <span>压缩中…</span>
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

                    {/* Right: Item Actions */}
                    <div className="flex items-center gap-1 shrink-0">
                      {isDone && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setCompareSplit(50)
                              setCompareItemId(item.id)
                            }}
                            title="对比"
                            className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] font-medium text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/60 dark:text-[var(--ui-text-placeholder)] dark:hover:text-white dark:hover:bg-white/[0.07] transition-colors"
                          >
                            <Columns2 className="w-3.5 h-3.5" />
                            <span>对比</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadSingle(item)}
                            title="下载"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-medium bg-[var(--ui-action-surface)] hover:bg-[var(--ui-action-pressed)] text-[var(--ui-action-on-primary)] dark:bg-[var(--ui-action-surface)] dark:hover:bg-[var(--ui-action-pressed)] dark:text-[var(--ui-action-on-primary)] transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>下载</span>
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
                        onClick={() => handleRemoveItem(item.id)}
                        title="移除"
                        aria-label={`移除 ${item.name}`}
                        className="p-1.5 rounded-md text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/60 dark:text-[var(--ui-text-placeholder)] dark:hover:text-white dark:hover:bg-white/[0.07] transition-colors"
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
            <div className="absolute inset-0 z-20 bg-[var(--ui-action-wash)] dark:bg-[var(--ui-action-wash)] backdrop-blur-[2px] border-2 border-dashed border-[var(--ui-action-primary)] dark:border-[var(--ui-action-primary)] rounded-xl m-2 flex flex-col items-center justify-center pointer-events-none">
              <Upload className="w-6 h-6 text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] mb-1.5" />
              <p className="text-[13px] font-medium text-[var(--ui-text-primary)] dark:text-white">
                松开添加到队列
              </p>
            </div>
          )}
        </div>
      </Card.Root>

      {/* Before / After Comparison Modal */}
      {compareItem && compareItem.resultUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCompareItemId(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-[var(--ui-surface-card)] border border-[var(--ui-border-subtle)] dark:border-white/[0.12] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--ui-border-subtle)] dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[13.5px] font-semibold text-[var(--ui-text-primary)] dark:text-white truncate">
                  {compareItem.name}
                </span>
                {compareItem.resultSize !== undefined && (
                  <span className="px-2 py-0.5 rounded-md bg-[var(--ui-state-bg-success)] text-[var(--ui-status-success)] dark:text-[var(--ui-status-success)] font-mono text-[11.5px] font-semibold shrink-0">
                    {formatBytes(compareItem.originalSize)} →{' '}
                    {formatBytes(compareItem.resultSize)} (
                    {formatSavedPercent(compareItem.originalSize, compareItem.resultSize)})
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadSingle(compareItem)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-[var(--ui-action-surface)] hover:bg-[var(--ui-action-pressed)] text-[var(--ui-action-on-primary)] dark:bg-[var(--ui-action-surface)] dark:hover:bg-[var(--ui-action-pressed)] dark:text-[var(--ui-action-on-primary)] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>下载</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompareItemId(null)}
                  aria-label="关闭对比"
                  className="p-1.5 rounded-lg text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-tinted)] dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:bg-white/[0.08]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div
              style={CHECKERBOARD_STYLE}
              className="relative flex-1 min-h-[320px] max-h-[65vh] flex items-center justify-center overflow-hidden select-none p-4"
            >
              <div className="relative inline-block max-w-full max-h-full">
                {/* Compressed (Right / Base Layer) */}
                <img
                  src={compareItem.resultUrl}
                  alt="压缩后"
                  className="block max-w-full max-h-[58vh] object-contain"
                />

                {/* Original (Left / Clipped Layer) */}
                <img
                  src={compareItem.originalUrl}
                  alt="原图"
                  style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                />

                {/* Divider Line */}
                <div
                  style={{ left: `${compareSplit}%` }}
                  className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_6px_rgba(0,0,0,0.6)] pointer-events-none"
                />
              </div>

              <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-black/65 text-white text-[11px] font-medium">
                原图 · {formatBytes(compareItem.originalSize)}
              </span>
              <span className="absolute top-3 right-3 px-2 py-0.5 rounded bg-[var(--ui-action-hover)]/90 text-white text-[11px] font-medium">
                压缩后 · {formatBytes(compareItem.resultSize ?? compareItem.originalSize)}
              </span>
            </div>

            <div className="px-4 py-3 border-t border-[var(--ui-border-subtle)] dark:border-white/[0.08] flex items-center gap-3">
              <span className="text-[12px] text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] shrink-0">
                对比滑块
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={compareSplit}
                onChange={(e) => setCompareSplit(Number(e.target.value))}
                aria-label="原图与压缩图对比滑块"
                className="flex-1 accent-[var(--ui-action-hover)] dark:accent-[var(--ui-action-primary)]"
              />
              <span className="w-10 text-right text-[12px] font-mono text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">
                {compareSplit}%
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
