import { useState, useEffect, useCallback } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { saveFile } from './saveFile'

export type VideoCompressPreset = 'high' | 'balanced' | 'compact'
export type VideoConvertFormat = 'mp4' | 'mov' | 'mkv' | 'webm' | 'gif' | 'mp3'

export interface VideoPresetOption {
  id: VideoCompressPreset
  label: string
  shortDesc: string
  detail: string
}

export interface VideoConvertOption {
  id: VideoConvertFormat
  label: string
  mime: string
  supportsRemux: boolean
  hint: string
}

export const VIDEO_PRESET_OPTIONS: VideoPresetOption[] = [
  {
    id: 'high',
    label: '高画质',
    shortDesc: '轻度压缩',
    detail: '保留原分辨率 · 音频 192k',
  },
  {
    id: 'balanced',
    label: '均衡',
    shortDesc: '推荐',
    detail: '长边最高 1920 像素 · 音频 128k',
  },
  {
    id: 'compact',
    label: '高压缩',
    shortDesc: '体积优先',
    detail: '长边最高 1280 像素 · 音频 96k',
  },
]

export const VIDEO_CONVERT_OPTIONS: VideoConvertOption[] = [
  {
    id: 'mp4',
    label: 'MP4',
    mime: 'video/mp4',
    supportsRemux: true,
    hint: '通用格式（H.264 + AAC）',
  },
  {
    id: 'mov',
    label: 'MOV',
    mime: 'video/quicktime',
    supportsRemux: true,
    hint: 'Apple / 剪辑常用格式',
  },
  {
    id: 'mkv',
    label: 'MKV',
    mime: 'video/x-matroska',
    supportsRemux: true,
    hint: '全能封装容器',
  },
  {
    id: 'webm',
    label: 'WebM',
    mime: 'video/webm',
    supportsRemux: false,
    hint: '网页轻量格式（VP9 + Opus）',
  },
  {
    id: 'gif',
    label: 'GIF',
    mime: 'image/gif',
    supportsRemux: false,
    hint: '转为动图（12 FPS · 调色板优化）',
  },
  {
    id: 'mp3',
    label: 'MP3',
    mime: 'audio/mpeg',
    supportsRemux: false,
    hint: '提取视频中的音频为 MP3',
  },
]

export const VIDEO_FILE_ACCEPT =
  'video/*,.mp4,.mov,.mkv,.webm,.avi,.m4v,.flv,.ts,.wmv'

export const VIDEO_CONVERT_FILE_ACCEPT =
  'video/*,image/gif,.mp4,.mov,.mkv,.webm,.avi,.m4v,.flv,.ts,.wmv,.gif'

export const MAX_PREVIEW_BYTES = 250 * 1024 * 1024

export interface FfmpegStatus {
  available: boolean
  ffmpegPath: string | null
  ffprobePath: string | null
  version: string | null
  error: string | null
}

export interface VideoProgressPayload {
  jobId: string
  progress: number
  speed: string | null
  outTimeSec: number
}

export interface VideoCompressResult {
  outputId: string
  outputFormat: VideoConvertFormat
  outputSize: number
  width: number
  height: number
  durationSec: number
  inputWidth: number
  inputHeight: number
  inputCodec: string | null
  usedRemux?: boolean
}

const STORAGE_PRESET = 'prism-tools-video-preset'
const STORAGE_STRIP_AUDIO = 'prism-tools-video-strip-audio'
const STORAGE_FFMPEG_PATH = 'prism-tools-video-ffmpeg-path'
const STORAGE_CONVERT_FORMAT = 'prism-tools-video-convert-format'
const STORAGE_FAST_REMUX = 'prism-tools-video-fast-remux'
const STORAGE_FFMPEG_AUTO_INSTALL_ATTEMPTED = 'prism-tools-ffmpeg-auto-install-attempted'
const FFMPEG_SYNC_EVENT = 'prism-tools-ffmpeg-sync'

export function getStoredVideoPreset(): VideoCompressPreset {
  try {
    const raw = localStorage.getItem(STORAGE_PRESET)
    if (raw === 'high' || raw === 'balanced' || raw === 'compact') return raw
  } catch {
    // Ignore storage errors
  }
  return 'balanced'
}

export function setStoredVideoPreset(preset: VideoCompressPreset): void {
  try {
    localStorage.setItem(STORAGE_PRESET, preset)
  } catch {
    // Ignore storage errors
  }
}

export function getStoredStripAudio(): boolean {
  try {
    return localStorage.getItem(STORAGE_STRIP_AUDIO) === '1'
  } catch {
    return false
  }
}

export function setStoredStripAudio(strip: boolean): void {
  try {
    localStorage.setItem(STORAGE_STRIP_AUDIO, strip ? '1' : '0')
  } catch {
    // Ignore storage errors
  }
}

export function getStoredVideoConvertFormat(): VideoConvertFormat {
  try {
    const raw = localStorage.getItem(STORAGE_CONVERT_FORMAT)
    if (
      raw === 'mp4' ||
      raw === 'mov' ||
      raw === 'mkv' ||
      raw === 'webm' ||
      raw === 'gif' ||
      raw === 'mp3'
    ) {
      return raw
    }
  } catch {
    // Ignore storage errors
  }
  return 'mp4'
}

export function setStoredVideoConvertFormat(format: VideoConvertFormat): void {
  try {
    localStorage.setItem(STORAGE_CONVERT_FORMAT, format)
  } catch {
    // Ignore storage errors
  }
}

export function getStoredFastRemux(): boolean {
  try {
    return localStorage.getItem(STORAGE_FAST_REMUX) !== '0'
  } catch {
    return true
  }
}

export function setStoredFastRemux(fastRemux: boolean): void {
  try {
    localStorage.setItem(STORAGE_FAST_REMUX, fastRemux ? '1' : '0')
  } catch {
    // Ignore storage errors
  }
}

export function getStoredCustomFfmpegPath(): string {
  try {
    return (localStorage.getItem(STORAGE_FFMPEG_PATH) ?? '').trim()
  } catch {
    return ''
  }
}

export function setStoredCustomFfmpegPath(path: string): void {
  try {
    const trimmed = path.trim()
    if (trimmed) {
      localStorage.setItem(STORAGE_FFMPEG_PATH, trimmed)
    } else {
      localStorage.removeItem(STORAGE_FFMPEG_PATH)
    }
  } catch {
    // Ignore storage errors
  }
}

export function isSupportedVideoFile(file: File): boolean {
  if (file.type && file.type.startsWith('video/')) return true
  const lower = file.name.toLowerCase()
  return /\.(mp4|mov|mkv|webm|avi|m4v|flv|ts|wmv|mpeg|mpg|3gp)$/.test(lower)
}

export function isSupportedVideoConvertFile(file: File): boolean {
  if (isSupportedVideoFile(file)) return true
  if (file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif')) return true
  return false
}

export function inferVideoFormatBadge(file: File): string {
  const ext = file.name.split('.').pop()
  if (ext && ext.length <= 5) return ext.toUpperCase()
  if (file.type === 'image/gif') return 'GIF'
  return 'VIDEO'
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '00:00'
  const total = Math.round(seconds)
  const hrs = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function buildCompressedVideoName(
  originalName: string,
  preset: VideoCompressPreset,
  outputFormat: VideoConvertFormat = 'mp4'
): string {
  const dotIdx = originalName.lastIndexOf('.')
  const base = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName
  const suffix = preset === 'high' ? 'hq' : preset === 'compact' ? 'small' : 'min'
  return `${base}-${suffix}.${outputFormat}`
}

export function buildConvertedVideoName(
  originalName: string,
  targetFormat: VideoConvertFormat
): string {
  const dotIdx = originalName.lastIndexOf('.')
  const base = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName
  return `${base}.${targetFormat}`
}

export async function checkLocalFfmpeg(customPath?: string): Promise<FfmpegStatus> {
  const trimmed = customPath?.trim() || undefined
  if (isTauri()) {
    return invoke<FfmpegStatus>('video_check_ffmpeg', {
      customPath: trimmed ?? null,
    })
  }

  const query = trimmed ? `?customPath=${encodeURIComponent(trimmed)}` : ''
  const resp = await fetch(`/__api/video/check${query}`)
  if (!resp.ok) {
    throw new Error('检测 FFmpeg 状态失败')
  }
  return (await resp.json()) as FfmpegStatus
}

export async function installLocalFfmpeg(): Promise<FfmpegStatus> {
  if (isTauri()) {
    return invoke<FfmpegStatus>('video_install_ffmpeg')
  }

  const resp = await fetch('/__api/video/install', { method: 'POST' })
  if (!resp.ok) {
    throw new Error('自动安装 FFmpeg 失败')
  }
  return (await resp.json()) as FfmpegStatus
}

let cachedFfmpegStatus: FfmpegStatus | null = null
let isInstallingFfmpegState = false
let ffmpegInstallFailedState = false
let startupInitPromise: Promise<void> | null = null

function notifyFfmpegSync(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FFMPEG_SYNC_EVENT))
  }
}

function hasAttemptedAutoInstall(): boolean {
  try {
    return localStorage.getItem(STORAGE_FFMPEG_AUTO_INSTALL_ATTEMPTED) === '1'
  } catch {
    return false
  }
}

function markAutoInstallAttempted(): void {
  try {
    localStorage.setItem(STORAGE_FFMPEG_AUTO_INSTALL_ATTEMPTED, '1')
  } catch {
    // Ignore storage errors
  }
}

export function initFfmpegOnStartup(): Promise<void> {
  if (startupInitPromise) return startupInitPromise

  startupInitPromise = (async () => {
    try {
      const checkRes = await checkLocalFfmpeg(getStoredCustomFfmpegPath())
      if (checkRes.available) {
        cachedFfmpegStatus = checkRes
        ffmpegInstallFailedState = false
        notifyFfmpegSync()
        return
      }

      if (hasAttemptedAutoInstall()) {
        cachedFfmpegStatus = checkRes
        ffmpegInstallFailedState = true
        notifyFfmpegSync()
        return
      }

      markAutoInstallAttempted()
      isInstallingFfmpegState = true
      ffmpegInstallFailedState = false
      notifyFfmpegSync()

      const installRes = await installLocalFfmpeg()
      cachedFfmpegStatus = installRes
      ffmpegInstallFailedState = !installRes.available
    } catch (err) {
      cachedFfmpegStatus = {
        available: false,
        ffmpegPath: null,
        ffprobePath: null,
        version: null,
        error: err instanceof Error ? err.message : '自动安装 FFmpeg 失败',
      }
      ffmpegInstallFailedState = true
    } finally {
      isInstallingFfmpegState = false
      notifyFfmpegSync()
    }
  })()

  return startupInitPromise
}

export function useLocalFfmpeg() {
  const [customPathInput, setCustomPathInput] = useState<string>(() =>
    getStoredCustomFfmpegPath()
  )
  const [ffmpegStatus, setFfmpegStatus] = useState<FfmpegStatus | null>(
    () => cachedFfmpegStatus
  )
  const [isCheckingFfmpeg, setIsCheckingFfmpeg] = useState<boolean>(
    () => cachedFfmpegStatus === null && !isInstallingFfmpegState
  )
  const [isInstallingFfmpeg, setIsInstallingFfmpeg] = useState<boolean>(
    () => isInstallingFfmpegState
  )
  const [ffmpegInstallFailed, setFfmpegInstallFailed] = useState<boolean>(
    () => ffmpegInstallFailedState
  )

  const runCheck = useCallback(async (pathToCheck?: string): Promise<FfmpegStatus> => {
    setIsCheckingFfmpeg(true)
    try {
      const res = await checkLocalFfmpeg(pathToCheck)
      cachedFfmpegStatus = res
      if (res.available) {
        ffmpegInstallFailedState = false
      }
      setFfmpegStatus(res)
      setFfmpegInstallFailed(ffmpegInstallFailedState)
      notifyFfmpegSync()
      return res
    } catch (err) {
      const fallback: FfmpegStatus = {
        available: false,
        ffmpegPath: null,
        ffprobePath: null,
        version: null,
        error: err instanceof Error ? err.message : '检测 FFmpeg 失败',
      }
      cachedFfmpegStatus = fallback
      setFfmpegStatus(fallback)
      return fallback
    } finally {
      setIsCheckingFfmpeg(false)
    }
  }, [])

  useEffect(() => {
    if (!cachedFfmpegStatus && !startupInitPromise) {
      void initFfmpegOnStartup()
    }
    const onSync = () => {
      setCustomPathInput(getStoredCustomFfmpegPath())
      setFfmpegStatus(cachedFfmpegStatus)
      setIsInstallingFfmpeg(isInstallingFfmpegState)
      setFfmpegInstallFailed(ffmpegInstallFailedState)
      if (cachedFfmpegStatus !== null || isInstallingFfmpegState) {
        setIsCheckingFfmpeg(false)
      }
    }
    window.addEventListener(FFMPEG_SYNC_EVENT, onSync)
    return () => window.removeEventListener(FFMPEG_SYNC_EVENT, onSync)
  }, [])

  const saveAndCheckPath = useCallback(
    async (rawPath: string) => {
      setStoredCustomFfmpegPath(rawPath)
      return runCheck(rawPath)
    },
    [runCheck]
  )

  return {
    customPathInput,
    setCustomPathInput,
    ffmpegStatus,
    isCheckingFfmpeg,
    isInstallingFfmpeg,
    ffmpegInstallFailed,
    runCheck,
    saveAndCheckPath,
  }
}

export async function uploadVideoToTemp(
  file: File,
  onProgress?: (pct: number) => void,
  isCancelled?: () => boolean
): Promise<string> {
  if (isTauri()) {
    const uploadId = await invoke<string>('video_upload_init', {
      fileName: file.name || 'video.mp4',
    })

    const chunkSize = 4 * 1024 * 1024
    let offset = 0
    while (offset < file.size) {
      if (isCancelled?.()) {
        await cleanupVideoTemp({ uploadId })
        throw new Error('任务已取消')
      }
      const slice = file.slice(offset, offset + chunkSize)
      const buf = await slice.arrayBuffer()
      await invoke<number>('video_upload_chunk', new Uint8Array(buf), {
        headers: {
          'x-upload-id': uploadId,
        },
      })
      offset += buf.byteLength
      if (file.size > 0) {
        onProgress?.(Math.min(100, (offset / file.size) * 100))
      }
    }
    return uploadId
  }

  const resp = await fetch(
    `/__api/video/upload?fileName=${encodeURIComponent(file.name || 'video.mp4')}`,
    {
      method: 'POST',
      body: file,
    }
  )
  const data = (await resp.json()) as { uploadId?: string; message?: string }
  if (!resp.ok || !data.uploadId) {
    throw new Error(data.message || '读取本地文件失败')
  }
  onProgress?.(100)
  return data.uploadId
}

async function executeFfmpegJob(params: {
  jobId: string
  tauriCommand: 'video_compress_start' | 'video_convert_start'
  tauriArgs: Record<string, unknown>
  devEndpoint: '/__api/video/start' | '/__api/video/convert'
  devBody: Record<string, unknown>
  onProgress?: (payload: VideoProgressPayload) => void
  isCancelled?: () => boolean
}): Promise<VideoCompressResult> {
  if (isTauri()) {
    const unlisten = await listen<VideoProgressPayload>(
      'video-compress-progress',
      (event) => {
        if (event.payload?.jobId === params.jobId) {
          params.onProgress?.(event.payload)
        }
      }
    )

    try {
      return await invoke<VideoCompressResult>(params.tauriCommand, params.tauriArgs)
    } finally {
      unlisten()
    }
  }

  const startResp = await fetch(params.devEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params.devBody),
  })
  const startData = (await startResp.json()) as { started?: boolean; message?: string }
  if (!startResp.ok || !startData.started) {
    throw new Error(startData.message || '启动 FFmpeg 任务失败')
  }

  while (true) {
    if (params.isCancelled?.()) {
      throw new Error('任务已取消')
    }

    await new Promise((resolve) => window.setTimeout(resolve, 250))

    if (params.isCancelled?.()) {
      throw new Error('任务已取消')
    }

    const statusResp = await fetch(
      `/__api/video/status?jobId=${encodeURIComponent(params.jobId)}`
    )
    const statusData = (await statusResp.json()) as {
      status: 'running' | 'done' | 'error'
      progress: number
      speed: string | null
      result?: VideoCompressResult
      error?: string
    }

    if (statusData.status === 'running') {
      params.onProgress?.({
        jobId: params.jobId,
        progress: statusData.progress || 0,
        speed: statusData.speed ?? null,
        outTimeSec: 0,
      })
      continue
    }

    if (statusData.status === 'done' && statusData.result) {
      params.onProgress?.({
        jobId: params.jobId,
        progress: 100,
        speed: statusData.speed ?? null,
        outTimeSec: statusData.result.durationSec,
      })
      return statusData.result
    }

    throw new Error(statusData.error || 'FFmpeg 处理失败')
  }
}

export async function runVideoCompressionJob(params: ({
  uploadId: string
  previewForOutputId?: never
} | {
  uploadId?: never
  previewForOutputId: string
}) & {
  jobId: string
  preset: VideoCompressPreset
  stripAudio: boolean
  customFfmpegPath?: string
  onProgress?: (payload: VideoProgressPayload) => void
  isCancelled?: () => boolean
}): Promise<VideoCompressResult> {
  const customPath = params.customFfmpegPath?.trim() || undefined
  return executeFfmpegJob({
    jobId: params.jobId,
    tauriCommand: 'video_compress_start',
    tauriArgs: {
      jobId: params.jobId,
      uploadId: params.uploadId ?? null,
      previewForOutputId: params.previewForOutputId ?? null,
      preset: params.preset,
      stripAudio: params.stripAudio,
      customFfmpegPath: customPath ?? null,
    },
    devEndpoint: '/__api/video/start',
    devBody: {
      jobId: params.jobId,
      uploadId: params.uploadId,
      previewForOutputId: params.previewForOutputId,
      preset: params.preset,
      stripAudio: params.stripAudio,
      customFfmpegPath: customPath,
    },
    onProgress: params.onProgress,
    isCancelled: params.isCancelled,
  })
}

export async function runVideoConvertJob(params: {
  jobId: string
  uploadId: string
  targetFormat: VideoConvertFormat
  fastRemux: boolean
  customFfmpegPath?: string
  onProgress?: (payload: VideoProgressPayload) => void
  isCancelled?: () => boolean
}): Promise<VideoCompressResult> {
  const customPath = params.customFfmpegPath?.trim() || undefined
  return executeFfmpegJob({
    jobId: params.jobId,
    tauriCommand: 'video_convert_start',
    tauriArgs: {
      jobId: params.jobId,
      uploadId: params.uploadId,
      targetFormat: params.targetFormat,
      fastRemux: params.fastRemux,
      customFfmpegPath: customPath ?? null,
    },
    devEndpoint: '/__api/video/convert',
    devBody: {
      jobId: params.jobId,
      uploadId: params.uploadId,
      targetFormat: params.targetFormat,
      fastRemux: params.fastRemux,
      customFfmpegPath: customPath,
    },
    onProgress: params.onProgress,
    isCancelled: params.isCancelled,
  })
}

export async function saveCompressedVideo(
  outputId: string,
  suggestedName: string
): Promise<string | null> {
  if (isTauri()) {
    return invoke<string | null>('video_save_output', {
      outputId,
      suggestedName,
    })
  }

  const format = VIDEO_CONVERT_OPTIONS.find((option) =>
    suggestedName.toLowerCase().endsWith(`.${option.id}`)
  )
  await saveFile(suggestedName, format?.mime ?? '', async () => {
    const response = await fetch(`/__api/video/download?outputId=${encodeURIComponent(outputId)}&inline=1`)
    if (!response.ok || !response.body) throw new Error('无法读取输出文件，请重新处理后再保存')
    return response.body
  })
  return null
}

export async function revealSavedVideoFile(savedPath: string): Promise<void> {
  if (!isTauri()) return
  await invoke('video_reveal_file', { path: savedPath })
}

export async function loadCompressedVideoPreviewUrl(
  outputId: string,
  outputSize: number,
  mimeType = 'video/mp4'
): Promise<{ url: string; revokeOnClose: boolean }> {
  if (!isTauri()) {
    return {
      url: `/__api/video/download?outputId=${encodeURIComponent(outputId)}&inline=1`,
      revokeOnClose: false,
    }
  }

  if (outputSize > MAX_PREVIEW_BYTES) {
    throw new Error('输出文件超过 250 MB，请保存文件后使用系统播放器查看')
  }

  const chunkSize = 8 * 1024 * 1024
  const chunks: ArrayBuffer[] = []
  let offset = 0
  while (offset < outputSize) {
    const length = Math.min(chunkSize, outputSize - offset)
    const buf = await invoke<ArrayBuffer>('video_read_output_chunk', {
      outputId,
      offset,
      length,
    })
    if (buf.byteLength === 0) break
    chunks.push(buf)
    offset += buf.byteLength
  }

  const blob = new Blob(chunks, { type: mimeType })
  return {
    url: URL.createObjectURL(blob),
    revokeOnClose: true,
  }
}

export async function cleanupVideoTemp(params: {
  jobId?: string
  uploadId?: string
  outputId?: string
}): Promise<void> {
  if (!params.jobId && !params.uploadId && !params.outputId) return
  try {
    if (isTauri()) {
      await invoke('video_cleanup_task', {
        jobId: params.jobId ?? null,
        uploadId: params.uploadId ?? null,
        outputId: params.outputId ?? null,
      })
      return
    }
    await fetch('/__api/video/cleanup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    })
  } catch {
    // Ignore cleanup errors
  }
}
