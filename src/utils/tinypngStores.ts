import { createImageTaskStore } from './imageTaskStore'
import {
  compressWithTinypng,
  convertWithTinypng,
  type ConvertTargetFormat,
} from './tinypng'

export type CompressTaskMeta = Record<string, never>

export interface ConvertTaskMeta {
  targetType: ConvertTargetFormat
  jpegBackground: string
}

export const compressTaskStore = createImageTaskStore<CompressTaskMeta>({
  executor: (item, apiKey) => compressWithTinypng(item.file, apiKey),
  unsupportedFormatHint: '仅支持 PNG / JPG / WebP / AVIF / JXL',
  missingKeyHint: '图片已加入队列，请先配置 TinyPNG API Key 后点击「开始压缩」',
  defaultErrorHint: '压缩失败，请检查网络连接或 API Key',
})

export const convertTaskStore = createImageTaskStore<ConvertTaskMeta>({
  executor: (item, apiKey) =>
    convertWithTinypng(
      item.file,
      apiKey,
      item.meta.targetType,
      item.meta.targetType === 'image/jpeg' ? item.meta.jpegBackground : undefined
    ),
  unsupportedFormatHint: '仅支持 PNG / JPG / WebP / AVIF / JXL',
  missingKeyHint: '图片已加入队列，请先配置 TinyPNG API Key 后点击「开始转换」',
  defaultErrorHint: '转换失败，请检查网络连接或 API Key',
})

const STORAGE_CONVERT_TARGET = 'prism-tools-tinypng-convert-target'
const STORAGE_CONVERT_BG = 'prism-tools-tinypng-convert-bg'

export function getStoredConvertTarget(): ConvertTargetFormat {
  try {
    const raw = localStorage.getItem(STORAGE_CONVERT_TARGET)
    if (
      raw === 'image/png' ||
      raw === 'image/jpeg' ||
      raw === 'image/webp' ||
      raw === 'image/avif' ||
      raw === 'image/jxl'
    ) {
      return raw
    }
  } catch {
    // Ignore storage errors
  }
  return 'image/webp'
}

export function setStoredConvertTarget(target: ConvertTargetFormat): void {
  try {
    localStorage.setItem(STORAGE_CONVERT_TARGET, target)
  } catch {
    // Ignore storage errors
  }
}

export function getStoredConvertBg(): string {
  try {
    const raw = localStorage.getItem(STORAGE_CONVERT_BG)
    if (raw && /^#[0-9A-Fa-f]{6}$/.test(raw)) return raw.toUpperCase()
  } catch {
    // Ignore storage errors
  }
  return '#FFFFFF'
}

export function setStoredConvertBg(bg: string): void {
  try {
    localStorage.setItem(STORAGE_CONVERT_BG, bg)
  } catch {
    // Ignore storage errors
  }
}
