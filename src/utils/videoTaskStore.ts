import {
  cleanupVideoTemp,
  getStoredCustomFfmpegPath,
  isSupportedVideoConvertFile,
  isSupportedVideoFile,
  runVideoCompressionJob,
  runVideoConvertJob,
  uploadVideoToTemp,
  type VideoCompressPreset,
  type VideoCompressResult,
  type VideoConvertFormat,
  type VideoProgressPayload,
} from './videoCompress'

export type VideoTaskStatus =
  | 'pending'
  | 'uploading'
  | 'processing'
  | 'done'
  | 'error'

export interface MediaTaskRecord<TOptions> {
  id: string
  jobId: string
  file: File
  name: string
  originalSize: number
  options: TOptions
  status: VideoTaskStatus
  progress: number
  speed: string | null
  uploadId?: string
  outputId?: string
  outputFormat?: VideoConvertFormat
  outputSize?: number
  width?: number
  height?: number
  inputWidth?: number
  inputHeight?: number
  durationSec?: number
  inputCodec?: string | null
  usedRemux?: boolean
  savedPath?: string
  errorMsg?: string
}

export interface MediaTaskSnapshot<TOptions> {
  items: MediaTaskRecord<TOptions>[]
  noticeMsg: string | null
}

function createMediaTaskStore<TOptions>(config: {
  prefix: string
  isSupported: (file: File) => boolean
  unsupportedHint: string
  missingFfmpegHint: string
  defaultErrorHint: string
  executor: (params: {
    jobId: string
    uploadId: string
    options: TOptions
    customFfmpegPath: string
    onProgress: (payload: VideoProgressPayload) => void
    isCancelled: () => boolean
  }) => Promise<VideoCompressResult>
}) {
  let snapshot: MediaTaskSnapshot<TOptions> = {
    items: [],
    noticeMsg: null,
  }

  let counter = 0
  let isProcessing = false
  const cancelledIds = new Set<string>()
  const listeners = new Set<() => void>()

  function notify() {
    for (const listener of listeners) {
      listener()
    }
  }

  function updateSnapshot(
    updater: (prev: MediaTaskSnapshot<TOptions>) => MediaTaskSnapshot<TOptions>
  ) {
    snapshot = updater(snapshot)
    notify()
  }

  async function processNext() {
    if (isProcessing) return
    const nextItem = snapshot.items.find((item) => item.status === 'pending')
    if (!nextItem) return

    isProcessing = true
    const taskId = nextItem.id
    const jobId = `${config.prefix}-job-${Date.now()}-${counter++}`

    updateSnapshot((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === taskId
          ? {
              ...item,
              jobId,
              status: item.uploadId ? 'processing' : 'uploading',
              progress: 0,
              speed: null,
              errorMsg: undefined,
            }
          : item
      ),
    }))

    const isCancelled = () => cancelledIds.has(taskId)

    try {
      let uploadId = nextItem.uploadId
      if (!uploadId) {
        uploadId = await uploadVideoToTemp(
          nextItem.file,
          (pct) => {
            if (isCancelled()) return
            updateSnapshot((prev) => ({
              ...prev,
              items: prev.items.map((item) =>
                item.id === taskId ? { ...item, progress: pct } : item
              ),
            }))
          },
          isCancelled
        )

        if (isCancelled()) {
          await cleanupVideoTemp({ uploadId })
          return
        }

        updateSnapshot((prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === taskId
              ? { ...item, uploadId, status: 'processing', progress: 0 }
              : item
          ),
        }))
      }

      const customFfmpegPath = getStoredCustomFfmpegPath()
      const latestTask = snapshot.items.find((i) => i.id === taskId) ?? nextItem

      const result = await config.executor({
        jobId,
        uploadId,
        options: latestTask.options,
        customFfmpegPath,
        isCancelled,
        onProgress: (payload) => {
          if (isCancelled()) return
          updateSnapshot((prev) => ({
            ...prev,
            items: prev.items.map((item) =>
              item.id === taskId
                ? {
                    ...item,
                    progress: payload.progress,
                    speed: payload.speed,
                  }
                : item
            ),
          }))
        },
      })

      if (isCancelled()) {
        await cleanupVideoTemp({ outputId: result.outputId })
        return
      }

      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== taskId) return item
          if (item.outputId && item.outputId !== result.outputId) {
            void cleanupVideoTemp({ outputId: item.outputId })
          }
          return {
            ...item,
            status: 'done',
            progress: 100,
            outputId: result.outputId,
            outputFormat: result.outputFormat,
            outputSize: result.outputSize,
            width: result.width,
            height: result.height,
            inputWidth: result.inputWidth,
            inputHeight: result.inputHeight,
            durationSec: result.durationSec,
            inputCodec: result.inputCodec,
            usedRemux: result.usedRemux,
            savedPath: undefined,
            errorMsg: undefined,
          }
        }),
      }))
    } catch (err) {
      if (isCancelled()) return
      const message = err instanceof Error ? err.message : config.defaultErrorHint
      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === taskId
            ? { ...item, status: 'error', errorMsg: message }
            : item
        ),
      }))
    } finally {
      isProcessing = false
      void processNext()
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    getSnapshot(): MediaTaskSnapshot<TOptions> {
      return snapshot
    },

    setNoticeMsg(noticeMsg: string | null) {
      if (snapshot.noticeMsg === noticeMsg) return
      updateSnapshot((prev) => ({ ...prev, noticeMsg }))
    },

    enqueueFiles(rawFiles: FileList | File[], options: TOptions, autoStart: boolean) {
      const fileList = Array.from(rawFiles)
      if (fileList.length === 0) return

      const supported: File[] = []
      let skipped = 0
      for (const file of fileList) {
        if (config.isSupported(file)) {
          supported.push(file)
        } else {
          skipped += 1
        }
      }

      const skipNotice =
        skipped > 0 ? `已忽略 ${skipped} 个非支持格式文件（${config.unsupportedHint}）` : null

      if (supported.length === 0) {
        if (skipNotice) {
          updateSnapshot((prev) => ({ ...prev, noticeMsg: skipNotice }))
        }
        return
      }

      const newItems: MediaTaskRecord<TOptions>[] = supported.map((file) => {
        counter += 1
        return {
          id: `${config.prefix}-${Date.now()}-${counter}`,
          jobId: '',
          file,
          name: file.name || `video-${counter}.mp4`,
          originalSize: file.size,
          options,
          status: 'pending',
          progress: 0,
          speed: null,
        }
      })

      updateSnapshot((prev) => ({
        items: [...newItems, ...prev.items],
        noticeMsg: autoStart ? skipNotice : config.missingFfmpegHint,
      }))

      if (autoStart) {
        void processNext()
      }
    },

    updatePendingOptions(options: TOptions) {
      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.status === 'pending' || item.status === 'error'
            ? { ...item, options }
            : item
        ),
      }))
    },

    startPendingOrErrors(options: TOptions) {
      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.status === 'error'
            ? {
                ...item,
                status: 'pending',
                options,
                progress: 0,
                speed: null,
                errorMsg: undefined,
              }
            : item
        ),
      }))
      void processNext()
    },

    reprocessAll(options: TOptions) {
      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.status === 'uploading' || item.status === 'processing') return item
          if (item.outputId) {
            void cleanupVideoTemp({ outputId: item.outputId })
          }
          return {
            ...item,
            status: 'pending',
            options,
            progress: 0,
            speed: null,
            outputId: undefined,
            outputFormat: undefined,
            outputSize: undefined,
            savedPath: undefined,
            errorMsg: undefined,
          }
        }),
      }))
      void processNext()
    },

    retryItem(id: string, options: TOptions) {
      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === id
            ? {
                ...item,
                status: 'pending',
                options,
                progress: 0,
                speed: null,
                errorMsg: undefined,
              }
            : item
        ),
      }))
      void processNext()
    },

    markSavedPath(id: string, savedPath: string) {
      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === id ? { ...item, savedPath } : item
        ),
      }))
    },

    removeItem(id: string) {
      cancelledIds.add(id)
      const target = snapshot.items.find((item) => item.id === id)
      if (target) {
        void cleanupVideoTemp({
          jobId: target.status === 'processing' ? target.jobId : undefined,
          uploadId: target.uploadId,
          outputId: target.outputId,
        })
      }
      updateSnapshot((prev) => ({
        ...prev,
        items: prev.items.filter((item) => item.id !== id),
      }))
    },

    clearAll() {
      for (const item of snapshot.items) {
        cancelledIds.add(item.id)
        void cleanupVideoTemp({
          jobId: item.status === 'processing' ? item.jobId : undefined,
          uploadId: item.uploadId,
          outputId: item.outputId,
        })
      }
      updateSnapshot(() => ({
        items: [],
        noticeMsg: null,
      }))
    },
  }
}

export interface VideoCompressOptions {
  preset: VideoCompressPreset
  stripAudio: boolean
}

export interface VideoConvertOptions {
  targetFormat: VideoConvertFormat
  fastRemux: boolean
}

export type VideoTaskItem = MediaTaskRecord<VideoCompressOptions>
export type VideoConvertTaskItem = MediaTaskRecord<VideoConvertOptions>

export const videoTaskStore = createMediaTaskStore<VideoCompressOptions>({
  prefix: 'vid',
  isSupported: isSupportedVideoFile,
  unsupportedHint: '支持 MP4 / MOV / MKV / WebM / AVI 等',
  missingFfmpegHint: '视频已加入队列，请确认本地 FFmpeg 可用后点击「开始压缩」',
  defaultErrorHint: '视频压缩失败',
  executor: ({ jobId, uploadId, options, customFfmpegPath, onProgress, isCancelled }) =>
    runVideoCompressionJob({
      jobId,
      uploadId,
      preset: options.preset,
      stripAudio: options.stripAudio,
      customFfmpegPath,
      onProgress,
      isCancelled,
    }),
})

export const videoConvertTaskStore = createMediaTaskStore<VideoConvertOptions>({
  prefix: 'vconv',
  isSupported: isSupportedVideoConvertFile,
  unsupportedHint: '支持 MP4 / MOV / MKV / WebM / AVI / GIF 等',
  missingFfmpegHint: '文件已加入队列，请确认本地 FFmpeg 可用后点击「开始转换」',
  defaultErrorHint: '视频转换失败',
  executor: ({ jobId, uploadId, options, customFfmpegPath, onProgress, isCancelled }) =>
    runVideoConvertJob({
      jobId,
      uploadId,
      targetFormat: options.targetFormat,
      fastRemux: options.fastRemux,
      customFfmpegPath,
      onProgress,
      isCancelled,
    }),
})
