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
    <div className="shrink-0 px-3.5 py-2.5 border-b border-neutral-200/80 bg-neutral-50/75 dark:border-white/[0.07] dark:bg-[#0D0D10]">
      <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] flex items-center">
          <Terminal className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 absolute left-2.5 pointer-events-none" />
          <input
            type="text"
            value={customPathInput}
            onChange={(e) => onCustomPathChange(e.target.value)}
            placeholder="自定义 ffmpeg 路径（留空自动探测）"
            aria-label="FFmpeg 路径"
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white border border-neutral-200 text-[12px] font-mono text-neutral-900 placeholder:font-sans placeholder:text-neutral-400 focus:outline-none focus:border-[#0891B2] focus:ring-1 focus:ring-[#0891B2]/25 dark:bg-white/[0.04] dark:border-white/[0.09] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-[#22D3EE]/60 dark:focus:ring-[#22D3EE]/20"
          />
        </div>

        <button
          type="submit"
          disabled={isChecking}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-950 disabled:opacity-50 transition-colors"
        >
          {isChecking ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Check className="w-3.5 h-3.5" />
          )}
          <span>检测</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="收起"
          className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-neutral-200/60 dark:text-neutral-500 dark:hover:text-white dark:hover:bg-white/[0.07]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </form>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {ffmpegStatus?.available ? (
          <span className="text-emerald-600 dark:text-emerald-400 font-mono truncate">
            {ffmpegStatus.ffmpegPath} · v{ffmpegStatus.version}
          </span>
        ) : (
          <span className="text-amber-700 dark:text-amber-300">
            未找到 FFmpeg · macOS:{' '}
            <code className="px-1 py-0.5 rounded bg-black/5 dark:bg-white/10 font-mono">
              brew install ffmpeg
            </code>{' '}
            · Win:{' '}
            <code className="px-1 py-0.5 rounded bg-black/5 dark:bg-white/10 font-mono">
              winget install Gyan.FFmpeg
            </code>
          </span>
        )}
      </div>
    </div>
  )
}
