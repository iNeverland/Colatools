import { useState, useEffect, useCallback } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'

const STORAGE_KEY_API = 'prism-tools-tinypng-api-key'
const STORAGE_KEY_COUNT = 'prism-tools-tinypng-compression-count'
const STORAGE_KEY_SUFFIX = 'prism-tools-tinypng-min-suffix'
const TINYPNG_SYNC_EVENT = 'prism-tools-tinypng-sync'

export const TINYPNG_FREE_MONTHLY_LIMIT = 500
export const TINYPNG_FILE_ACCEPT =
  'image/png,image/jpeg,image/webp,image/avif,image/jxl,.png,.jpg,.jpeg,.webp,.avif,.jxl'

export type KeySource = 'custom' | 'env' | 'none'

export type ConvertTargetFormat =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/avif'
  | 'image/jxl'

export interface ConvertFormatOption {
  mime: ConvertTargetFormat
  label: string
  ext: string
  supportsAlpha: boolean
}

export const CONVERT_FORMAT_OPTIONS: ConvertFormatOption[] = [
  { mime: 'image/png', label: 'PNG', ext: 'png', supportsAlpha: true },
  { mime: 'image/jpeg', label: 'JPG', ext: 'jpg', supportsAlpha: false },
  { mime: 'image/webp', label: 'WebP', ext: 'webp', supportsAlpha: true },
  { mime: 'image/avif', label: 'AVIF', ext: 'avif', supportsAlpha: true },
  { mime: 'image/jxl', label: 'JXL', ext: 'jxl', supportsAlpha: true },
]

export interface ResolvedKeyInfo {
  key: string
  source: KeySource
}

export interface TinypngCompressResult {
  blob: Blob
  inputSize: number
  inputType: string
  outputSize: number
  outputType: string
  width: number
  height: number
  ratio: number
  compressionCount: number | null
}

export interface TinypngVerifyResult {
  valid: boolean
  compressionCount: number | null
  message: string | null
}

interface RustTinypngCompressResult {
  compressedBase64: string
  inputSize: number
  inputType: string
  outputSize: number
  outputType: string
  width: number
  height: number
  ratio: number
  compressionCount: number | null
}

interface RustTinypngVerifyResult {
  valid: boolean
  compressionCount: number | null
  message: string | null
}

export function getEnvTinypngKey(): string {
  const raw = import.meta.env.VITE_TINYPNG_API_KEY
  return typeof raw === 'string' ? raw.trim() : ''
}

export function getStoredTinypngKey(): string {
  try {
    return (localStorage.getItem(STORAGE_KEY_API) ?? '').trim()
  } catch {
    return ''
  }
}

export function setStoredTinypngKey(key: string): void {
  try {
    const trimmed = key.trim()
    if (trimmed) {
      localStorage.setItem(STORAGE_KEY_API, trimmed)
    } else {
      localStorage.removeItem(STORAGE_KEY_API)
    }
  } catch {
    // Ignore storage errors
  }
}

export function resolveTinypngKey(): ResolvedKeyInfo {
  const custom = getStoredTinypngKey()
  if (custom) {
    return { key: custom, source: 'custom' }
  }
  const envKey = getEnvTinypngKey()
  if (envKey) {
    return { key: envKey, source: 'env' }
  }
  return { key: '', source: 'none' }
}

export function getStoredCompressionCount(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_COUNT)
    if (!raw) return null
    const parsed = Number(raw)
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null
  } catch {
    return null
  }
}

export function setStoredCompressionCount(count: number | null): void {
  try {
    if (count === null) {
      localStorage.removeItem(STORAGE_KEY_COUNT)
    } else {
      localStorage.setItem(STORAGE_KEY_COUNT, String(count))
    }
  } catch {
    // Ignore storage errors
  }
}

function broadcastTinypngSync(): void {
  if (typeof window === 'undefined') return
  queueMicrotask(() => {
    window.dispatchEvent(new CustomEvent(TINYPNG_SYNC_EVENT))
  })
}

export function getStoredKeepOriginalName(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY_SUFFIX) !== '1'
  } catch {
    return true
  }
}

export function setStoredKeepOriginalName(keepOriginal: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY_SUFFIX, keepOriginal ? '0' : '1')
  } catch {
    // Ignore storage errors
  }
}

export function inferImageMimeType(file: File): string {
  const lowerName = file.name.toLowerCase()
  if (file.type && file.type.startsWith('image/')) {
    if (file.type === 'image/jpg') return 'image/jpeg'
    return file.type
  }
  if (lowerName.endsWith('.png')) return 'image/png'
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg'
  if (lowerName.endsWith('.webp')) return 'image/webp'
  if (lowerName.endsWith('.avif')) return 'image/avif'
  if (lowerName.endsWith('.jxl')) return 'image/jxl'
  return 'application/octet-stream'
}

export function isSupportedImageFile(file: File): boolean {
  const mime = inferImageMimeType(file).toLowerCase()
  return (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/webp' ||
    mime === 'image/avif' ||
    mime === 'image/jxl'
  )
}

export function formatMimeBadge(mime: string, name: string): string {
  const lower = mime.toLowerCase()
  if (lower.includes('png')) return 'PNG'
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'JPG'
  if (lower.includes('webp')) return 'WebP'
  if (lower.includes('avif')) return 'AVIF'
  if (lower.includes('jxl')) return 'JXL'
  const ext = name.split('.').pop()
  return ext ? ext.toUpperCase() : 'IMG'
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  const chunks: string[] = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)))
  }
  return btoa(chunks.join(''))
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64)
  const len = binary.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: mimeType })
}

function mapProxyHttpError(status: number, rawBody: string): string {
  let apiMessage = ''
  try {
    const parsed = JSON.parse(rawBody) as { message?: string }
    if (typeof parsed.message === 'string') {
      apiMessage = parsed.message.trim()
    }
  } catch {
    // Ignore non-JSON body
  }

  switch (status) {
    case 401:
      return 'TinyPNG API Key 无效或未授权'
    case 429:
      return '本月压缩额度已达上限（免费版 500 张/月）'
    case 415:
      return '不支持的图片格式（仅支持 PNG / JPG / WebP / AVIF / JXL）'
    case 400:
      return apiMessage ? `请求参数错误：${apiMessage}` : '图片数据无效或文件为空'
    default:
      return apiMessage ? `HTTP ${status}: ${apiMessage}` : `TinyPNG 接口请求失败（HTTP ${status}）`
  }
}

function parseCountHeader(headers: Headers): number | null {
  const raw = headers.get('compression-count')
  return raw && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : null
}

async function shrinkViaDevProxy(
  buffer: ArrayBuffer,
  mimeType: string,
  apiKey: string
): Promise<{
  input: { size: number; type: string }
  output: {
    size: number
    type: string
    width: number
    height: number
    ratio: number
    url: string
  }
  compressionCount: number | null
}> {
  const shrinkResp = await fetch('/__api/tinypng/shrink', {
    method: 'POST',
    headers: {
      'X-Tinypng-Key': apiKey,
      'Content-Type': mimeType,
    },
    body: buffer,
  })

  const compressionCount = parseCountHeader(shrinkResp.headers)
  const shrinkText = await shrinkResp.text()

  if (!shrinkResp.ok) {
    throw new Error(mapProxyHttpError(shrinkResp.status, shrinkText))
  }

  const parsed = JSON.parse(shrinkText) as {
    input: { size: number; type: string }
    output: {
      size: number
      type: string
      width: number
      height: number
      ratio: number
      url: string
    }
  }

  return { ...parsed, compressionCount }
}

export async function verifyTinypngKey(apiKey: string): Promise<TinypngVerifyResult> {
  const trimmed = apiKey.trim()
  if (!trimmed) {
    return { valid: false, compressionCount: null, message: '请输入 API Key' }
  }

  if (isTauri()) {
    return invoke<RustTinypngVerifyResult>('tinypng_verify_key', {
      apiKey: trimmed,
    })
  }

  const resp = await fetch('/__api/tinypng/verify', {
    method: 'POST',
    headers: {
      'X-Tinypng-Key': trimmed,
    },
  })

  const data = (await resp.json()) as {
    valid?: boolean
    compressionCount?: number | null
    message?: string | null
  }

  if (!resp.ok) {
    throw new Error(data.message || '连接 TinyPNG 服务失败')
  }

  return {
    valid: Boolean(data.valid),
    compressionCount: typeof data.compressionCount === 'number' ? data.compressionCount : null,
    message: data.message ?? null,
  }
}

export async function compressWithTinypng(
  file: File,
  apiKey: string
): Promise<TinypngCompressResult> {
  const trimmedKey = apiKey.trim()
  if (!trimmedKey) {
    throw new Error('请先配置 TinyPNG API Key')
  }

  const mimeType = inferImageMimeType(file)
  const buffer = await file.arrayBuffer()

  if (isTauri()) {
    const res = await invoke<RustTinypngCompressResult>('tinypng_compress', {
      apiKey: trimmedKey,
      dataBase64: arrayBufferToBase64(buffer),
      mimeType,
    })
    return {
      blob: base64ToBlob(res.compressedBase64, res.outputType || mimeType),
      inputSize: res.inputSize,
      inputType: res.inputType,
      outputSize: res.outputSize,
      outputType: res.outputType,
      width: res.width,
      height: res.height,
      ratio: res.ratio,
      compressionCount: res.compressionCount,
    }
  }

  const shrink = await shrinkViaDevProxy(buffer, mimeType, trimmedKey)
  const outputResp = await fetch(
    `/__api/tinypng/output?url=${encodeURIComponent(shrink.output.url)}`,
    {
      method: 'GET',
      headers: {
        'X-Tinypng-Key': trimmedKey,
      },
    }
  )

  if (!outputResp.ok) {
    const errText = await outputResp.text()
    throw new Error(mapProxyHttpError(outputResp.status, errText))
  }

  const blob = await outputResp.blob()

  return {
    blob,
    inputSize: shrink.input.size,
    inputType: shrink.input.type,
    outputSize: shrink.output.size,
    outputType: shrink.output.type,
    width: shrink.output.width,
    height: shrink.output.height,
    ratio: shrink.output.ratio,
    compressionCount: shrink.compressionCount,
  }
}

export async function convertWithTinypng(
  file: File,
  apiKey: string,
  targetType: ConvertTargetFormat,
  background?: string
): Promise<TinypngCompressResult> {
  const trimmedKey = apiKey.trim()
  if (!trimmedKey) {
    throw new Error('请先配置 TinyPNG API Key')
  }

  const mimeType = inferImageMimeType(file)
  const buffer = await file.arrayBuffer()
  const cleanBg = background?.trim() || undefined

  if (isTauri()) {
    const res = await invoke<RustTinypngCompressResult>('tinypng_convert', {
      apiKey: trimmedKey,
      dataBase64: arrayBufferToBase64(buffer),
      mimeType,
      targetType,
      background: targetType === 'image/jpeg' ? cleanBg ?? null : null,
    })
    return {
      blob: base64ToBlob(res.compressedBase64, res.outputType || targetType),
      inputSize: res.inputSize,
      inputType: res.inputType,
      outputSize: res.outputSize,
      outputType: res.outputType,
      width: res.width,
      height: res.height,
      ratio: res.ratio,
      compressionCount: res.compressionCount,
    }
  }

  const shrink = await shrinkViaDevProxy(buffer, mimeType, trimmedKey)
  const payload: {
    convert: { type: ConvertTargetFormat }
    transform?: { background: string }
  } = {
    convert: { type: targetType },
  }
  if (targetType === 'image/jpeg' && cleanBg) {
    payload.transform = { background: cleanBg }
  }

  const convertResp = await fetch(
    `/__api/tinypng/output?url=${encodeURIComponent(shrink.output.url)}`,
    {
      method: 'POST',
      headers: {
        'X-Tinypng-Key': trimmedKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  )

  const convertCount = parseCountHeader(convertResp.headers)
  if (!convertResp.ok) {
    const errText = await convertResp.text()
    throw new Error(mapProxyHttpError(convertResp.status, errText))
  }

  const blob = await convertResp.blob()
  const outputSize = blob.size
  const outputType = convertResp.headers.get('content-type') || targetType

  return {
    blob,
    inputSize: shrink.input.size,
    inputType: shrink.input.type,
    outputSize,
    outputType,
    width: shrink.output.width,
    height: shrink.output.height,
    ratio: shrink.input.size > 0 ? outputSize / shrink.input.size : 1,
    compressionCount: convertCount ?? shrink.compressionCount,
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function formatSavedPercent(inputSize: number, outputSize: number): string {
  if (inputSize <= 0) return '0%'
  const saved = ((inputSize - outputSize) / inputSize) * 100
  if (saved <= 0) return '0%'
  return `-${saved.toFixed(1)}%`
}

export function formatSizeDeltaPercent(inputSize: number, outputSize: number): string {
  if (inputSize <= 0) return '0%'
  const delta = ((outputSize - inputSize) / inputSize) * 100
  if (Math.abs(delta) < 0.05) return '0%'
  return `${delta > 0 ? '+' : ''}${delta.toFixed(1)}%`
}

export function buildDownloadFileName(originalName: string, keepOriginalName: boolean): string {
  if (keepOriginalName) return originalName
  const dotIdx = originalName.lastIndexOf('.')
  if (dotIdx <= 0) return `${originalName}-min`
  return `${originalName.slice(0, dotIdx)}-min${originalName.slice(dotIdx)}`
}

export function buildConvertedFileName(
  originalName: string,
  targetType: ConvertTargetFormat
): string {
  const option = CONVERT_FORMAT_OPTIONS.find((opt) => opt.mime === targetType)
  const ext = option?.ext ?? 'png'
  const dotIdx = originalName.lastIndexOf('.')
  const baseName = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName
  return `${baseName}.${ext}`
}

export interface KeyFeedback {
  type: 'success' | 'error'
  text: string
}

/**
 * 共享并跨窗格实时同步 TinyPNG API Key 与当月已用次数。
 */
export function useTinypngConfig() {
  const [keyInfo, setKeyInfo] = useState<ResolvedKeyInfo>(() => resolveTinypngKey())
  const [keyInput, setKeyInput] = useState<string>(() => getStoredTinypngKey())
  const [compressionCount, setCompressionCount] = useState<number | null>(() =>
    getStoredCompressionCount()
  )
  const [isVerifyingKey, setIsVerifyingKey] = useState(false)
  const [keyFeedback, setKeyFeedback] = useState<KeyFeedback | null>(null)

  const syncFromStorage = useCallback(() => {
    setKeyInfo(resolveTinypngKey())
    setKeyInput(getStoredTinypngKey())
    setCompressionCount(getStoredCompressionCount())
  }, [])

  useEffect(() => {
    const onLocalSync = () => syncFromStorage()
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY_API || e.key === STORAGE_KEY_COUNT) {
        syncFromStorage()
      }
    }
    window.addEventListener(TINYPNG_SYNC_EVENT, onLocalSync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(TINYPNG_SYNC_EVENT, onLocalSync)
      window.removeEventListener('storage', onStorage)
    }
  }, [syncFromStorage])

  const updateCompressionCount = useCallback((nextCount: number | null) => {
    if (nextCount === null) return
    setCompressionCount(nextCount)
    setStoredCompressionCount(nextCount)
    broadcastTinypngSync()
  }, [])

  const saveAndVerifyKey = useCallback(
    async (rawInput: string): Promise<{ saved: boolean; key: string }> => {
      const trimmed = rawInput.trim()
      if (!trimmed) {
        setStoredTinypngKey('')
        const nextResolved = resolveTinypngKey()
        setKeyInfo(nextResolved)
        broadcastTinypngSync()
        setKeyFeedback(
          nextResolved.source === 'env'
            ? { type: 'success', text: '已清除自定义 Key，恢复使用内置环境变量 Key' }
            : { type: 'error', text: '请输入有效的 TinyPNG API Key' }
        )
        return { saved: nextResolved.source === 'env', key: nextResolved.key }
      }

      setIsVerifyingKey(true)
      setKeyFeedback(null)
      try {
        const res = await verifyTinypngKey(trimmed)
        if (!res.valid) {
          setKeyFeedback({
            type: 'error',
            text: res.message || 'API Key 验证失败，请检查是否正确',
          })
          return { saved: false, key: keyInfo.key }
        }

        setStoredTinypngKey(trimmed)
        const nextResolved = resolveTinypngKey()
        setKeyInfo(nextResolved)
        if (res.compressionCount !== null) {
          setCompressionCount(res.compressionCount)
          setStoredCompressionCount(res.compressionCount)
        }
        broadcastTinypngSync()
        setKeyFeedback({
          type: 'success',
          text: res.message || 'API Key 验证通过并已保存（与图片压缩/图片转换共用）',
        })
        return { saved: true, key: nextResolved.key }
      } catch (err) {
        setKeyFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : '验证请求失败，请检查网络连接',
        })
        return { saved: false, key: keyInfo.key }
      } finally {
        setIsVerifyingKey(false)
      }
    },
    [keyInfo.key]
  )

  const clearCustomKey = useCallback(() => {
    setStoredTinypngKey('')
    setKeyInput('')
    const nextResolved = resolveTinypngKey()
    setKeyInfo(nextResolved)
    broadcastTinypngSync()
    setKeyFeedback(
      nextResolved.source === 'env'
        ? { type: 'success', text: '已清除自定义 Key，当前使用构建内置 Key' }
        : null
    )
  }, [])

  return {
    keyInfo,
    keyInput,
    setKeyInput,
    compressionCount,
    updateCompressionCount,
    isVerifyingKey,
    keyFeedback,
    setKeyFeedback,
    saveAndVerifyKey,
    clearCustomKey,
    envKeyExists: Boolean(getEnvTinypngKey()),
  }
}
