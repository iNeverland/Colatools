import React from 'react'
import { Terminal, Check, X } from 'lucide-react'
import { Button, Chip, Input, Spinner } from '@heroui/react'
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
          <Terminal className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 absolute left-2.5 z-10 pointer-events-none" />
          <Input
            type="text"
            fullWidth
            variant="secondary"
            value={customPathInput}
            onChange={(e) => onCustomPathChange(e.target.value)}
            placeholder="自定义 ffmpeg 路径（留空自动探测）"
            aria-label="FFmpeg 路径"
            className="h-8 pl-8 pr-3 rounded-lg bg-white border border-neutral-200 text-[12px] font-mono text-neutral-900 placeholder:font-sans placeholder:text-neutral-400 dark:bg-white/[0.04] dark:border-white/[0.09] dark:text-neutral-100 dark:placeholder:text-neutral-500"
          />
        </div>

        <Button
          type="submit"
          size="sm"
          variant="primary"
          isDisabled={isChecking}
          className="h-8 px-3 rounded-lg text-[12px] font-medium"
        >
          {isChecking ? (
            <Spinner size="sm" color="current" />
          ) : (
            <Check className="w-3.5 h-3.5" />
          )}
          <span>检测</span>
        </Button>

        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          onPress={onClose}
          aria-label="收起"
          className="w-7 h-7 min-w-7 rounded-lg text-neutral-400 hover:text-neutral-900 dark:text-neutral-500 dark:hover:text-white"
        >
          <X className="w-3.5 h-3.5" />
        </Button>
      </form>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {ffmpegStatus?.available ? (
          <Chip size="sm" variant="soft" color="success" className="font-mono text-[11px]">
            <Chip.Label className="truncate">
              {ffmpegStatus.ffmpegPath} · v{ffmpegStatus.version}
            </Chip.Label>
          </Chip>
        ) : (
          <span className="text-amber-700 dark:text-amber-300">
            {ffmpegStatus?.error ? `${ffmpegStatus.error} · ` : '未找到 FFmpeg · '}
            macOS:{' '}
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
