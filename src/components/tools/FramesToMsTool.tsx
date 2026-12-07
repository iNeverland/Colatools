import React, { useState } from 'react'
import { Copy, Check, RotateCcw } from 'lucide-react'
import { Button, Card, Input, Tooltip } from '@heroui/react'

interface FramesToMsToolProps {
  compact?: boolean
  embedded?: boolean
}

const FPS_PRESETS = ['24', '30', '60', '120'] as const

/**
 * 帧数到毫秒 (ms) 实时换算器：
 * 毫秒 = (帧数 / FPS) × 1000
 */
export const FramesToMsTool: React.FC<FramesToMsToolProps> = ({
  compact = false,
  embedded = false,
}) => {
  const [fps, setFps] = useState<string>('60')
  const [frames, setFrames] = useState<string>('')
  const [copied, setCopied] = useState<boolean>(false)

  const fpsVal = Number(fps.trim())
  const framesVal = Number(frames.trim() === '' ? '0' : frames.trim())
  const isFpsValid = fps.trim() !== '' && Number.isFinite(fpsVal) && fpsVal > 0
  const isFramesValid = Number.isFinite(framesVal) && framesVal >= 0
  const ms = isFpsValid && isFramesValid ? (framesVal / fpsVal) * 1000 : 0
  const formattedMs = ms.toFixed(2)

  const handleReset = () => {
    setFps('60')
    setFrames('')
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(formattedMs)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const content = (
    <div
      className={`w-full ${
        embedded ? '' : 'max-w-lg mx-auto'
      } ${compact ? 'p-3.5 space-y-3' : 'p-5 sm:p-6 space-y-4'}`}
    >
      {/* FPS */}
      <div>
        <div className={`flex items-center justify-between gap-2 ${compact ? 'mb-1' : 'mb-1.5'}`}>
          <label
            htmlFor="frames-to-ms-fps"
            className={`font-medium text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-secondary)] ${
              compact ? 'text-[11.5px]' : 'text-[12.5px]'
            }`}
          >
            帧率 (FPS)
          </label>
          <div className="inline-flex items-center gap-1">
            {FPS_PRESETS.map((preset) => (
              <Button
                key={preset}
                size="sm"
                variant={fps === preset ? 'primary' : 'tertiary'}
                onPress={() => setFps(preset)}
                className={`h-6 min-w-8 px-1.5 rounded text-[10.5px] font-mono ${
                  fps === preset
                    ? 'font-semibold'
                    : 'bg-[var(--ui-surface-tinted)] text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] dark:bg-white/[0.05] dark:text-[var(--ui-text-secondary)] dark:hover:text-white'
                }`}
              >
                {preset}
              </Button>
            ))}
          </div>
        </div>
        <Input
          id="frames-to-ms-fps"
          type="number"
          step="any"
          min="0"
          fullWidth
          variant="secondary"
          value={fps}
          onChange={(e) => setFps(e.target.value)}
          placeholder="60"
          className={`rounded-lg bg-[var(--ui-background)]/80 border border-[var(--ui-border-subtle)] font-mono text-[var(--ui-text-primary)] placeholder:text-[var(--ui-text-secondary)] dark:bg-white/[0.03] dark:border-white/[0.09] dark:text-[var(--ui-text-primary)] dark:placeholder:text-[var(--ui-text-placeholder)] tabular-nums ${
            compact ? 'px-3 py-1.5 text-[13.5px]' : 'px-3.5 py-2 text-[14.5px]'
          }`}
        />
      </div>

      {/* 帧数 */}
      <div>
        <label
          htmlFor="frames-to-ms-frames"
          className={`block font-medium text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-secondary)] ${
            compact ? 'text-[11.5px] mb-1' : 'text-[12.5px] mb-1.5'
          }`}
        >
          帧数
        </label>
        <Input
          id="frames-to-ms-frames"
          type="number"
          step="any"
          min="0"
          fullWidth
          variant="secondary"
          value={frames}
          onChange={(e) => setFrames(e.target.value)}
          placeholder="0"
          className={`rounded-lg bg-[var(--ui-background)]/80 border border-[var(--ui-border-subtle)] font-mono text-[var(--ui-text-primary)] placeholder:text-[var(--ui-text-secondary)] dark:bg-white/[0.03] dark:border-white/[0.09] dark:text-[var(--ui-text-primary)] dark:placeholder:text-[var(--ui-text-placeholder)] tabular-nums ${
            compact ? 'px-3 py-1.5 text-[13.5px]' : 'px-3.5 py-2 text-[14.5px]'
          }`}
        />
      </div>

      {!isFpsValid && fps.trim() !== '' && (
        <p className="text-[11.5px] text-[var(--ui-status-error)] dark:text-[var(--ui-status-error)]">FPS 须大于 0</p>
      )}
      {!isFramesValid && (
        <p className="text-[11.5px] text-[var(--ui-status-error)] dark:text-[var(--ui-status-error)]">帧数无效</p>
      )}

      {/* 毫秒 (ms) 输出 */}
      <div>
        <div className={`flex items-center justify-between ${compact ? 'mb-1' : 'mb-1.5'}`}>
          <label
            htmlFor="frames-to-ms-result"
            className={`font-medium text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-secondary)] ${
              compact ? 'text-[11.5px]' : 'text-[12.5px]'
            }`}
          >
            毫秒 (ms)
          </label>
          <Button
            size="sm"
            variant="ghost"
            onPress={handleReset}
            className="h-6 px-1.5 gap-1 text-[11px] text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white"
          >
            <RotateCcw className="w-3 h-3" />
            <span>重置</span>
          </Button>
        </div>
        <div className="relative flex items-center">
          <Input
            id="frames-to-ms-result"
            type="text"
            readOnly
            fullWidth
            variant="secondary"
            value={formattedMs}
            className={`rounded-lg bg-[var(--ui-surface-tinted)]/75 border border-[var(--ui-border-subtle)]/90 font-mono font-semibold text-[var(--ui-text-primary)] dark:bg-white/[0.05] dark:border-white/[0.08] dark:text-white tabular-nums ${
              compact
                ? 'px-3 py-1.5 pr-9 text-[14px]'
                : 'px-3.5 py-2.5 pr-10 text-[16px]'
            }`}
          />
          <Tooltip.Root delay={300}>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              onPress={() => void handleCopy()}
              aria-label="复制结果"
              className="absolute right-1.5 z-10 w-7 h-7 min-w-7 rounded-md text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </Button>
            <Tooltip.Content placement="top" offset={6}>
              {copied ? '已复制' : '复制'}
            </Tooltip.Content>
          </Tooltip.Root>
        </div>
      </div>
    </div>
  )

  return (
    <div className="h-full min-h-0 flex flex-col">
      {embedded ? (
        <div className="flex-1 min-h-0 overflow-y-auto bg-transparent">{content}</div>
      ) : (
        <Card.Root className="flex-1 min-h-0 overflow-y-auto rounded-xl bg-white border border-[var(--ui-border-subtle)]/90 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[var(--ui-surface-card)] dark:border-white/[0.08] dark:shadow-none">
          {content}
        </Card.Root>
      )}
    </div>
  )
}
