import React, { useState } from 'react'
import { Copy, Check } from 'lucide-react'

interface FramesToMsToolProps {
  compact?: boolean
  embedded?: boolean
}

/**
 * 简洁版帧数到毫秒 (ms) 转换器：
 * 毫秒 = (帧数 / FPS) × 1000
 */
export const FramesToMsTool: React.FC<FramesToMsToolProps> = ({
  compact = false,
  embedded = false,
}) => {
  const [fps, setFps] = useState<string>('')
  const [frames, setFrames] = useState<string>('')
  const [ms, setMs] = useState<number>(0)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [copied, setCopied] = useState<boolean>(false)

  const handleCalculate = (e: React.FormEvent) => {
    e.preventDefault()
    const fpsVal = Number(fps.trim())
    const framesVal = Number(frames.trim() === '' ? '0' : frames.trim())

    if (!fps.trim() || !Number.isFinite(fpsVal) || fpsVal <= 0) {
      setErrorMsg('请输入大于 0 的帧率 (FPS)')
      return
    }
    if (!Number.isFinite(framesVal) || framesVal < 0) {
      setErrorMsg('请输入有效的帧数')
      return
    }

    setErrorMsg(null)
    setMs((framesVal / fpsVal) * 1000)
  }

  const handleReset = () => {
    setFps('')
    setFrames('')
    setMs(0)
    setErrorMsg(null)
  }

  const formattedMs = ms.toFixed(2)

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
            : 'rounded-2xl bg-white border border-neutral-200 shadow-xs dark:bg-[#141417] dark:border-white/[0.10] dark:shadow-2xs'
        }`}
      >
        <form
          onSubmit={handleCalculate}
          className={`w-full ${
            embedded ? '' : 'max-w-xl mx-auto'
          } ${compact ? 'p-3.5 space-y-2.5' : 'p-5 sm:p-6 space-y-4'}`}
        >
          {/* 帧率 (FPS) */}
          <div>
            <label
              htmlFor="frames-to-ms-fps"
              className={`block font-medium text-neutral-800 dark:text-neutral-200 ${
                compact ? 'text-[12px] mb-1' : 'text-[13.5px] mb-1.5'
              }`}
            >
              帧率 (FPS):
            </label>
            <input
              id="frames-to-ms-fps"
              type="number"
              step="any"
              value={fps}
              onChange={(e) => {
                setErrorMsg(null)
                setFps(e.target.value)
              }}
              placeholder="0"
              className={`w-full rounded-xl bg-neutral-50 border border-neutral-300 font-mono text-neutral-900 placeholder:text-neutral-400 focus:bg-white focus:placeholder:text-transparent focus:outline-none focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/15 dark:bg-[#0F0F12] dark:border-white/[0.12] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:bg-[#0F0F12] dark:focus:border-[#22D3EE]/70 dark:focus:ring-[#22D3EE]/15 tabular-nums transition-all ${
                compact ? 'px-3 py-1.5 text-[13.5px]' : 'px-4 py-2.5 text-[15px]'
              }`}
            />
          </div>

          {/* 帧数 */}
          <div>
            <label
              htmlFor="frames-to-ms-frames"
              className={`block font-medium text-neutral-800 dark:text-neutral-200 ${
                compact ? 'text-[12px] mb-1' : 'text-[13.5px] mb-1.5'
              }`}
            >
              帧数:
            </label>
            <input
              id="frames-to-ms-frames"
              type="number"
              step="any"
              value={frames}
              onChange={(e) => {
                setErrorMsg(null)
                setFrames(e.target.value)
              }}
              placeholder="0"
              className={`w-full rounded-xl bg-neutral-50 border border-neutral-300 font-mono text-neutral-900 placeholder:text-neutral-400 focus:bg-white focus:placeholder:text-transparent focus:outline-none focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/15 dark:bg-[#0F0F12] dark:border-white/[0.12] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:bg-[#0F0F12] dark:focus:border-[#22D3EE]/70 dark:focus:ring-[#22D3EE]/15 tabular-nums transition-all ${
                compact ? 'px-3 py-1.5 text-[13.5px]' : 'px-4 py-2.5 text-[15px]'
              }`}
            />
          </div>

          {errorMsg && (
            <p className="text-[12px] text-[#BE123C] dark:text-[#FB7185]">{errorMsg}</p>
          )}

          {/* 操作按钮 */}
          <div className="flex items-center gap-3 pt-0.5">
            <button
              type="submit"
              className={`rounded-xl font-semibold bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-950 shadow-2xs transition-colors ${
                compact ? 'px-4 py-1.5 text-[12.5px]' : 'px-5 py-2 text-[13.5px]'
              }`}
            >
              计算
            </button>
            <button
              type="button"
              onClick={handleReset}
              className={`rounded-xl font-medium bg-neutral-100 hover:bg-neutral-200/80 text-neutral-800 border border-neutral-300 dark:bg-[#1C1C21] dark:hover:bg-[#26262C] dark:text-neutral-200 dark:border-white/[0.10] transition-colors ${
                compact ? 'px-4 py-1.5 text-[12.5px]' : 'px-5 py-2 text-[13.5px]'
              }`}
            >
              重置
            </button>
          </div>

          {/* 毫秒 (ms) 输出 */}
          <div>
            <label
              htmlFor="frames-to-ms-result"
              className={`block font-medium text-neutral-800 dark:text-neutral-200 ${
                compact ? 'text-[12px] mb-1' : 'text-[13.5px] mb-1.5'
              }`}
            >
              毫秒 (ms):
            </label>
            <div className="relative flex items-center">
              <input
                id="frames-to-ms-result"
                type="text"
                readOnly
                value={formattedMs}
                className={`w-full rounded-xl bg-neutral-100/80 border border-neutral-300 font-mono text-neutral-900 dark:bg-[#1A1A1F] dark:border-white/[0.10] dark:text-white tabular-nums focus:outline-none ${
                  compact
                    ? 'px-3 py-1.5 pr-9 text-[13.5px]'
                    : 'px-4 py-2.5 pr-10 text-[15px]'
                }`}
              />
              <button
                type="button"
                onClick={handleCopy}
                title="复制结果"
                aria-label="复制毫秒结果"
                className="absolute right-2 p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/70 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.08] transition-colors"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#0E7490] dark:text-[#22D3EE]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
