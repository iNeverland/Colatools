import React, { useState } from 'react'
import { KeyRound, Eye, EyeOff, Check, X } from 'lucide-react'
import { Button, Chip, Input, Spinner } from '@heroui/react'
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
          <KeyRound className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 absolute left-2.5 z-10 pointer-events-none" />
          <Input
            type={showKeyText ? 'text' : 'password'}
            fullWidth
            variant="secondary"
            value={keyInput}
            onChange={(e) => onKeyInputChange(e.target.value)}
            placeholder={
              envKeyExists
                ? '输入新 Key 覆盖内置配置…'
                : '输入 TinyPNG API Key…'
            }
            aria-label="TinyPNG API Key"
            className="h-8 pl-8 pr-8 rounded-lg bg-white border border-neutral-200 text-[12px] font-mono text-neutral-900 placeholder:font-sans placeholder:text-neutral-400 dark:bg-white/[0.04] dark:border-white/[0.09] dark:text-neutral-100 dark:placeholder:text-neutral-500"
          />
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            onPress={() => setShowKeyText((v) => !v)}
            aria-label={showKeyText ? '隐藏 Key' : '显示 Key'}
            className="absolute right-1.5 z-10 w-6 h-6 min-w-6 rounded-md text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
          >
            {showKeyText ? (
              <EyeOff className="w-3.5 h-3.5" />
            ) : (
              <Eye className="w-3.5 h-3.5" />
            )}
          </Button>
        </div>

        <Button
          type="submit"
          size="sm"
          variant="primary"
          isDisabled={isVerifying}
          className="h-8 px-3 rounded-lg text-[12px] font-medium"
        >
          {isVerifying ? (
            <Spinner size="sm" color="current" />
          ) : (
            <Check className="w-3.5 h-3.5" />
          )}
          <span>验证</span>
        </Button>

        {keySource === 'custom' && (
          <Button
            size="sm"
            variant="ghost"
            onPress={onClearCustom}
            className="h-8 px-2.5 rounded-lg text-[12px] font-medium text-neutral-500 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white"
          >
            清除
          </Button>
        )}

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
        <span className="text-neutral-400 dark:text-neutral-500">
          本地存储，图片压缩与转换共用
        </span>
        {feedback && (
          <Chip
            size="sm"
            variant="soft"
            color={feedback.type === 'success' ? 'success' : 'danger'}
            className="text-[11px]"
          >
            <Chip.Label>{feedback.text}</Chip.Label>
          </Chip>
        )}
      </div>
    </div>
  )
}
