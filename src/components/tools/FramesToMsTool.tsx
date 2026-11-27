import React, { useState } from 'react'
import { Copy, Check, RotateCcw } from 'lucide-react'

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

  return (
    <div className="h-full min-h-0 flex flex-col">
      <div
        className={`flex-1 min-h-0 overflow-y-auto ${
          embedded
            ? 'bg-transparent'
            : 'rounded-xl bg-white border border-neutral-200/90 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#111115] dark:border-white/[0.08] dark:shadow-none'
        }`}
      >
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
                className={`font-medium text-neutral-600 dark:text-neutral-400 ${
                  compact ? 'text-[11.5px]' : 'text-[12.5px]'
                }`}
              >
                帧率 (FPS)
              </label>
              <div className="inline-flex items-center gap-1">
                {FPS_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setFps(preset)}
                    className={`px-1.5 py-0.5 rounded text-[10.5px] font-mono transition-colors ${
                      fps === preset
                        ? 'bg-[#0891B2]/12 text-[#0891B2] ring-1 ring-[#0891B2]/30 dark:bg-[#22D3EE]/15 dark:text-[#22D3EE] dark:ring-[#22D3EE]/30 font-semibold'
                        : 'bg-neutral-100 text-neutral-500 hover:text-neutral-900 dark:bg-white/[0.05] dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <input
              id="frames-to-ms-fps"
              type="number"
              step="any"
              min="0"
              value={fps}
              onChange={(e) => setFps(e.target.value)}
              placeholder="60"
              className={`w-full rounded-lg bg-neutral-50/80 border border-neutral-200 font-mono text-neutral-900 placeholder:text-neutral-400 focus:bg-white focus:outline-none focus:border-[#0891B2] focus:ring-1 focus:ring-[#0891B2]/25 dark:bg-white/[0.03] dark:border-white/[0.09] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:bg-white/[0.04] dark:focus:border-[#22D3EE]/60 dark:focus:ring-[#22D3EE]/20 tabular-nums transition-all ${
                compact ? 'px-3 py-1.5 text-[13.5px]' : 'px-3.5 py-2 text-[14.5px]'
              }`}
            />
          </div>

          {/* 帧数 */}
          <div>
            <label
              htmlFor="frames-to-ms-frames"
              className={`block font-medium text-neutral-600 dark:text-neutral-400 ${
                compact ? 'text-[11.5px] mb-1' : 'text-[12.5px] mb-1.5'
              }`}
            >
              帧数
            </label>
            <input
              id="frames-to-ms-frames"
              type="number"
              step="any"
              min="0"
              value={frames}
              onChange={(e) => setFrames(e.target.value)}
              placeholder="0"
              className={`w-full rounded-lg bg-neutral-50/80 border border-neutral-200 font-mono text-neutral-900 placeholder:text-neutral-400 focus:bg-white focus:outline-none focus:border-[#0891B2] focus:ring-1 focus:ring-[#0891B2]/25 dark:bg-white/[0.03] dark:border-white/[0.09] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:bg-white/[0.04] dark:focus:border-[#22D3EE]/60 dark:focus:ring-[#22D3EE]/20 tabular-nums transition-all ${
                compact ? 'px-3 py-1.5 text-[13.5px]' : 'px-3.5 py-2 text-[14.5px]'
              }`}
            />
          </div>

          {!isFpsValid && fps.trim() !== '' && (
            <p className="text-[11.5px] text-[#BE123C] dark:text-[#FB7185]">FPS 须大于 0</p>
          )}
          {!isFramesValid && (
            <p className="text-[11.5px] text-[#BE123C] dark:text-[#FB7185]">帧数无效</p>
          )}

          {/* 毫秒 (ms) 输出 */}
          <div>
            <div className={`flex items-center justify-between ${compact ? 'mb-1' : 'mb-1.5'}`}>
              <label
                htmlFor="frames-to-ms-result"
                className={`font-medium text-neutral-600 dark:text-neutral-400 ${
                  compact ? 'text-[11.5px]' : 'text-[12.5px]'
                }`}
              >
                毫秒 (ms)
              </label>
              <button
                type="button"
                onClick={handleReset}
                title="重置"
                className="inline-flex items-center gap-1 text-[11px] text-neutral-400 hover:text-neutral-900 dark:text-neutral-500 dark:hover:text-white transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>重置</span>
              </button>
            </div>
            <div className="relative flex items-center">
              <input
                id="frames-to-ms-result"
                type="text"
                readOnly
                value={formattedMs}
                className={`w-full rounded-lg bg-neutral-100/75 border border-neutral-200/90 font-mono font-semibold text-neutral-950 dark:bg-white/[0.05] dark:border-white/[0.08] dark:text-white tabular-nums focus:outline-none ${
                  compact
                    ? 'px-3 py-1.5 pr-9 text-[14px]'
                    : 'px-3.5 py-2.5 pr-10 text-[16px]'
                }`}
              />
              <button
                type="button"
                onClick={handleCopy}
                title="复制"
                aria-label="复制结果"
                className="absolute right-2 p-1.5 rounded-md text-neutral-400 hover:text-neutral-900 hover:bg-neutral-200/60 dark:text-neutral-500 dark:hover:text-white dark:hover:bg-white/[0.08] transition-colors"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#0891B2] dark:text-[#22D3EE]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
