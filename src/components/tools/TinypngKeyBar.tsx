import React, { useState } from 'react'
import { KeyRound, Eye, EyeOff, Check, Loader2, X } from 'lucide-react'
import type { KeyFeedback, KeySource } from '../../utils/tinypng'

interface TinypngKeyBarProps {
  keyInput: string
  onKeyInputChange: (val: string) => void
  keySource: KeySource
  envKeyExists: boolean
  isVerifying: boolean
  feedback: KeyFeedback | null
  onSubmit: (e: React.FormEvent) => void
  onClearCustom: () => void
  onClose: () => void
}

export const TinypngKeyBar: React.FC<TinypngKeyBarProps> = ({
  keyInput,
  onKeyInputChange,
  keySource,
  envKeyExists,
  isVerifying,
  feedback,
  onSubmit,
  onClearCustom,
  onClose,
}) => {
  const [showKeyText, setShowKeyText] = useState(false)

  return (
    <div className="shrink-0 px-3.5 py-2.5 border-b border-neutral-200/80 bg-neutral-50/75 dark:border-white/[0.07] dark:bg-[#0D0D10]">
      <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] flex items-center">
          <KeyRound className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 absolute left-2.5 pointer-events-none" />
          <input
            type={showKeyText ? 'text' : 'password'}
            value={keyInput}
            onChange={(e) => onKeyInputChange(e.target.value)}
            placeholder={
              envKeyExists
                ? '输入新 Key 覆盖内置配置…'
                : '输入 TinyPNG API Key…'
            }
            aria-label="TinyPNG API Key"
            className="w-full pl-8 pr-8 py-1.5 rounded-lg bg-white border border-neutral-200 text-[12px] font-mono text-neutral-900 placeholder:font-sans placeholder:text-neutral-400 focus:outline-none focus:border-[#0891B2] focus:ring-1 focus:ring-[#0891B2]/25 dark:bg-white/[0.04] dark:border-white/[0.09] dark:text-neutral-100 dark:placeholder:text-neutral-500 dark:focus:border-[#22D3EE]/60 dark:focus:ring-[#22D3EE]/20"
          />
          <button
            type="button"
            onClick={() => setShowKeyText((v) => !v)}
            aria-label={showKeyText ? '隐藏 Key' : '显示 Key'}
            className="absolute right-2 p-0.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
          >
            {showKeyText ? (
              <EyeOff className="w-3.5 h-3.5" />
            ) : (
              <Eye className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <button
          type="submit"
          disabled={isVerifying}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-950 disabled:opacity-50 transition-colors"
        >
          {isVerifying ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Check className="w-3.5 h-3.5" />
          )}
          <span>验证</span>
        </button>

        {keySource === 'custom' && (
          <button
            type="button"
            onClick={onClearCustom}
            className="px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-neutral-500 hover:text-neutral-950 hover:bg-neutral-200/60 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.07] transition-colors"
          >
            清除
          </button>
        )}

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
        <span className="text-neutral-400 dark:text-neutral-500">
          本地存储，图片压缩与转换共用
        </span>
        {feedback && (
          <span
            className={
              feedback.type === 'success'
                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                : 'text-[#BE123C] dark:text-[#FDA4AF] font-medium'
            }
          >
            {feedback.text}
          </span>
        )}
      </div>
    </div>
  )
}
