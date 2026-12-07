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
    <div className="shrink-0 px-3.5 py-2.5 border-b border-[var(--ui-border-subtle)]/80 bg-[var(--ui-background)]/75 dark:border-white/[0.07] dark:bg-[var(--ui-sidebar)]">
      <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] flex items-center">
          <KeyRound className="w-3.5 h-3.5 text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)] absolute left-2.5 z-10 pointer-events-none" />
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
            className="h-8 pl-8 pr-8 rounded-lg bg-white border border-[var(--ui-border-subtle)] text-[12px] font-mono text-[var(--ui-text-primary)] placeholder:font-sans placeholder:text-[var(--ui-text-secondary)] dark:bg-white/[0.04] dark:border-white/[0.09] dark:text-[var(--ui-text-primary)] dark:placeholder:text-[var(--ui-text-placeholder)]"
          />
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            onPress={() => setShowKeyText((v) => !v)}
            aria-label={showKeyText ? '隐藏 Key' : '显示 Key'}
            className="absolute right-1.5 z-10 w-6 h-6 min-w-6 rounded-md text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-secondary)] dark:hover:text-[var(--ui-text-secondary)]"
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
            className="h-8 px-2.5 rounded-lg text-[12px] font-medium text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-secondary)] dark:hover:text-white"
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
          className="w-7 h-7 min-w-7 rounded-lg text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white"
        >
          <X className="w-3.5 h-3.5" />
        </Button>
      </form>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">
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
