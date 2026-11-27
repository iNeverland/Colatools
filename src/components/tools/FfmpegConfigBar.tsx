import React from 'react'
import { Terminal, Check, Loader2, X } from 'lucide-react'
import type { FfmpegStatus } from '../../utils/videoCompress'

interface FfmpegConfigBarProps {
  customPathInput: string
  onCustomPathChange: (val: string) => void
  ffmpegStatus: FfmpegStatus | null
  isChecking: boolean
  onSubmit: (e: React.FormEvent) => void
  onClose: () => void
}

export const FfmpegConfigBar: React.FC<FfmpegConfigBarProps> = ({
  customPathInput,
  onCustomPathChange,
  ffmpegStatus,
  isChecking,
  onSubmit,
  onClose,
}) => {
  return (
    <div className="shrink-0 px-4 py-3 border-b border-neutral-200 bg-neutral-50/90 dark:border-white/[0.08] dark:bg-[#101013]">
      <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] flex items-center">
          <Terminal className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 absolute left-2.5 pointer-events-none" />
          <input
            type="text"
            value={customPathInput}
            onChange={(e) => onCustomPathChange(e.target.value)}
            placeholder="可选：自定义 ffmpeg 可执行文件路径（留空则自动探测系统路径）"
            aria-label="FFmpeg 可执行文件路径"
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white border border-neutral-300 text-[12.5px] font-mono text-neutral-900 placeholder:font-sans placeholder:text-neutral-400 focus:outline-none focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/15 dark:bg-[#0B0B0D] dark:border-white/[0.14] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-[#22D3EE]/70 dark:focus:ring-[#22D3EE]/15"
          />
        </div>

        <button
          type="submit"
          disabled={isChecking}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-950 disabled:opacity-50 transition-colors"
        >
          {isChecking ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Check className="w-3.5 h-3.5" />
          )}
          <span>保存并检测</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="收起 FFmpeg 设置"
          className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/70 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.08]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </form>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
        {ffmpegStatus?.available ? (
          <span className="text-emerald-600 dark:text-emerald-400 font-mono truncate">
            已就绪：{ffmpegStatus.ffmpegPath}（版本 {ffmpegStatus.version} · 与视频压缩/视频转换共用）
          </span>
        ) : (
          <span className="text-amber-700 dark:text-amber-300">
            未找到本机 FFmpeg。macOS 可执行{' '}
            <code className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono">
              brew install ffmpeg
            </code>
            ，Windows 可执行{' '}
            <code className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono">
              winget install Gyan.FFmpeg
            </code>
          </span>
        )}
      </div>
    </div>
  )
}
