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
            : 'rounded-2xl bg-white border border-slate-300/80 shadow-xs dark:bg-[#151820] dark:border-white/[0.10] dark:shadow-2xs'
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
              className={`block font-medium text-slate-800 dark:text-slate-200 ${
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
              className={`w-full rounded-xl bg-slate-50 border border-[#7B8B9E] font-mono text-slate-900 placeholder:text-slate-500 focus:bg-white focus:placeholder:text-transparent focus:outline-none focus:border-[#B45309] focus:ring-2 focus:ring-[#F59E0B]/25 dark:bg-[#11141B] dark:border-white/[0.12] dark:text-slate-100 dark:placeholder:text-[#8695AC] dark:focus:bg-[#11141B] dark:focus:border-[#FBBF24] dark:focus:ring-[#F59E0B]/25 tabular-nums transition-all ${
                compact ? 'px-3 py-1.5 text-[13.5px]' : 'px-4 py-2.5 text-[15px]'
              }`}
            />
          </div>

          {/* 帧数 */}
          <div>
            <label
              htmlFor="frames-to-ms-frames"
              className={`block font-medium text-slate-800 dark:text-slate-200 ${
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
              className={`w-full rounded-xl bg-slate-50 border border-[#7B8B9E] font-mono text-slate-900 placeholder:text-slate-500 focus:bg-white focus:placeholder:text-transparent focus:outline-none focus:border-[#B45309] focus:ring-2 focus:ring-[#F59E0B]/25 dark:bg-[#11141B] dark:border-white/[0.12] dark:text-slate-100 dark:placeholder:text-[#8695AC] dark:focus:bg-[#11141B] dark:focus:border-[#FBBF24] dark:focus:ring-[#F59E0B]/25 tabular-nums transition-all ${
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
              className={`rounded-xl font-semibold bg-[#F59E0B] hover:bg-[#D97706] text-[#11141B] dark:hover:bg-[#FBBF24] shadow-[0_2px_10px_rgba(245,158,11,0.22)] transition-colors ${
                compact ? 'px-4 py-1.5 text-[12.5px]' : 'px-5 py-2 text-[13.5px]'
              }`}
            >
              计算
            </button>
            <button
              type="button"
              onClick={handleReset}
              className={`rounded-xl font-medium bg-slate-100 hover:bg-slate-200/80 text-slate-800 border border-[#7B8B9E] dark:bg-[#222735] dark:hover:bg-[#2B3142] dark:text-slate-200 dark:border-white/[0.08] transition-colors ${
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
              className={`block font-medium text-slate-800 dark:text-slate-200 ${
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
                className={`w-full rounded-xl bg-slate-100/80 border border-[#7B8B9E] font-mono text-slate-900 dark:bg-[#1B1F2A]/75 dark:border-white/[0.10] dark:text-white tabular-nums focus:outline-none ${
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
                className="absolute right-2 p-1.5 rounded-lg text-slate-600 hover:text-[#92400E] hover:bg-[#F59E0B]/14 dark:text-[#8695AC] dark:hover:text-[#FBBF24] dark:hover:bg-[#F59E0B]/12 transition-colors"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#92400E] dark:text-[#FBBF24]" />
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
