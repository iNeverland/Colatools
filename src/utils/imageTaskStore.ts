import {
  formatBytes,
  inferImageMimeType,
  isSupportedImageFile,
  resolveTinypngKey,
  setStoredCompressionCount,
  type TinypngCompressResult,
} from './tinypng'

export type TaskStatus = 'pending' | 'processing' | 'done' | 'error'

export interface ImageTaskRecord<TMeta> {
  id: string
  file: File
  name: string
  sourceType: string
  originalSize: number
  originalUrl: string
  status: TaskStatus
  meta: TMeta
  resultBlob?: Blob
  resultUrl?: string
  resultSize?: number
  width?: number
  height?: number
  outputType?: string
  errorMsg?: string
}

export interface ImageTaskSnapshot<TMeta> {
  items: ImageTaskRecord<TMeta>[]
  noticeMsg: string | null
}

const MAX_CONCURRENT_TASKS = 3

export function createImageTaskStore<TMeta>(options: {
  executor: (item: ImageTaskRecord<TMeta>, apiKey: string) => Promise<TinypngCompressResult>
  onQuotaUpdate?: (count: number) => void
  unsupportedFormatHint: string
  missingKeyHint: string
  defaultErrorHint: string
}) {
  let snapshot: ImageTaskSnapshot<TMeta> = {
    items: [],
    noticeMsg: null,
  }

  let taskCounter = 0
  let activeCount = 0
  const activeIds = new Set<string>()
  const cancelledIds = new Set<string>()
  const listeners = new Set<() => void>()

  const notify = () => {
    for (const listener of listeners) {
      listener()
    }
  }

  const updateSnapshot = (
    updater: (prev: ImageTaskSnapshot<TMeta>) => ImageTaskSnapshot<TMeta>
  ) => {
    snapshot = updater(snapshot)
    notify()
  }

  const revokeUrl = (url?: string) => {
    if (url) {
      URL.revokeObjectURL(url)
    }
  }

  const pumpQueue = () => {
    const apiKey = resolveTinypngKey().key.trim()
    if (!apiKey) return

    while (activeCount < MAX_CONCURRENT_TASKS) {
      const nextItem = snapshot.items.find(
        (item) => item.status === 'pending' && !activeIds.has(item.id)
      )
      if (!nextItem) break

      activeCount += 1
      activeIds.add(nextItem.id)

      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === nextItem.id
            ? { ...item, status: 'processing', errorMsg: undefined }
            : item
        ),
      }))

      void (async () => {
        try {
          const result = await options.executor(nextItem, apiKey)
          if (cancelledIds.has(nextItem.id)) {
            return
          }

          if (result.compressionCount !== null) {
            setStoredCompressionCount(result.compressionCount)
            options.onQuotaUpdate?.(result.compressionCount)
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('prism-tools-tinypng-sync'))
            }
          }

          const resultUrl = URL.createObjectURL(result.blob)
          let attached = false

          updateSnapshot((prev) => {
            const exists = prev.items.some((item) => item.id === nextItem.id)
            if (!exists) {
              return prev
            }
            attached = true
            return {
              ...prev,
              items: prev.items.map((item) => {
                if (item.id !== nextItem.id) return item
                revokeUrl(item.resultUrl)
                return {
                  ...item,
                  status: 'done',
                  resultBlob: result.blob,
                  resultUrl,
                  resultSize: result.outputSize || result.blob.size,
                  width: result.width,
                  height: result.height,
                  outputType: result.outputType,
                  errorMsg: undefined,
                }
              }),
            }
          })

          if (!attached) {
            revokeUrl(resultUrl)
          }
        } catch (err) {
          if (cancelledIds.has(nextItem.id)) {
            return
          }
          const message = err instanceof Error ? err.message : options.defaultErrorHint
          updateSnapshot((prev) => ({
            ...prev,
            items: prev.items.map((item) =>
              item.id === nextItem.id
                ? { ...item, status: 'error', errorMsg: message }
                : item
            ),
          }))
        } finally {
          activeCount = Math.max(0, activeCount - 1)
          activeIds.delete(nextItem.id)
          pumpQueue()
        }
      })()
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    getSnapshot(): ImageTaskSnapshot<TMeta> {
      return snapshot
    },

    setNoticeMsg(noticeMsg: string | null) {
      if (snapshot.noticeMsg === noticeMsg) return
      updateSnapshot((prev) => ({ ...prev, noticeMsg }))
    },

    enqueueFiles(rawFiles: FileList | File[], createMeta: (file: File) => TMeta): boolean {
      const fileList = Array.from(rawFiles)
      if (fileList.length === 0) return false

      const supported: File[] = []
      let skippedCount = 0
      for (const file of fileList) {
        if (isSupportedImageFile(file)) {
          supported.push(file)
        } else {
          skippedCount += 1
        }
      }

      const skipNotice =
        skippedCount > 0
          ? `已忽略 ${skippedCount} 个非支持格式文件（${options.unsupportedFormatHint}）`
          : null

      if (supported.length === 0) {
        if (skipNotice) {
          updateSnapshot((prev) => ({ ...prev, noticeMsg: skipNotice }))
        }
        return false
      }

      const newItems: ImageTaskRecord<TMeta>[] = supported.map((file) => {
        taskCounter += 1
        return {
          id: `task-${Date.now()}-${taskCounter}`,
          file,
          name: file.name || `image-${taskCounter}.png`,
          sourceType: inferImageMimeType(file),
          originalSize: file.size,
          originalUrl: URL.createObjectURL(file),
          status: 'pending',
          meta: createMeta(file),
        }
      })

      const hasKey = Boolean(resolveTinypngKey().key.trim())
      updateSnapshot((prev) => ({
        items: [...newItems, ...prev.items],
        noticeMsg: hasKey ? skipNotice : options.missingKeyHint,
      }))

      if (hasKey) {
        pumpQueue()
      }
      return hasKey
    },

    pumpQueue,

    updatePendingMeta(updater: (meta: TMeta) => TMeta) {
      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.status === 'pending' || item.status === 'error'
            ? { ...item, meta: updater(item.meta) }
            : item
        ),
      }))
    },

    startPendingOrErrors(updateMeta?: (meta: TMeta) => TMeta) {
      if (!resolveTinypngKey().key.trim()) return false
      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.status === 'error'
            ? {
                ...item,
                status: 'pending',
                meta: updateMeta ? updateMeta(item.meta) : item.meta,
                errorMsg: undefined,
              }
            : item
        ),
      }))
      pumpQueue()
      return true
    },

    reprocessAll(updateMeta: (meta: TMeta) => TMeta) {
      if (!resolveTinypngKey().key.trim()) return false
      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.status === 'processing') return item
          revokeUrl(item.resultUrl)
          return {
            ...item,
            status: 'pending',
            meta: updateMeta(item.meta),
            resultBlob: undefined,
            resultUrl: undefined,
            resultSize: undefined,
            outputType: undefined,
            errorMsg: undefined,
          }
        }),
      }))
      pumpQueue()
      return true
    },

    retryItem(id: string, updateMeta?: (meta: TMeta) => TMeta) {
      if (!resolveTinypngKey().key.trim()) return false
      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === id
            ? {
                ...item,
                status: 'pending',
                meta: updateMeta ? updateMeta(item.meta) : item.meta,
                errorMsg: undefined,
              }
            : item
        ),
      }))
      pumpQueue()
      return true
    },

    removeItem(id: string) {
      cancelledIds.add(id)
      updateSnapshot((prev) => {
        const target = prev.items.find((item) => item.id === id)
        if (target) {
          revokeUrl(target.originalUrl)
          revokeUrl(target.resultUrl)
        }
        return {
          ...prev,
          items: prev.items.filter((item) => item.id !== id),
        }
      })
    },

    clearAll() {
      updateSnapshot((prev) => {
        for (const item of prev.items) {
          cancelledIds.add(item.id)
          revokeUrl(item.originalUrl)
          revokeUrl(item.resultUrl)
        }
        return {
          items: [],
          noticeMsg: null,
        }
      })
    },

    formatProcessingSize(size: number) {
      return formatBytes(size)
    },
  }
}
