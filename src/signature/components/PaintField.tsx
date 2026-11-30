import React, { useId, useRef, useState, useEffect } from 'react'
import { Button, Input, Tabs } from '@heroui/react'
import { Plus, Trash2 } from 'lucide-react'
import {
  addRecentColor,
  loadRecentColors,
  RECENT_COLORS_KEY,
  SIGNATURE_COLORS,
} from '../engine/color-history'
import {
  defaultGradient,
  gradientCss,
  mixHex,
  sortedGradientStops,
  type GradientConfig,
} from '../engine/gradient'

interface ColorFieldProps {
  title: string
  value: string
  onChange: (color: string) => void
  onCommit?: (color: string) => void
  pickerRef?: React.RefObject<HTMLInputElement | null>
}

function normalizeHex(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) return `#${cleaned.toUpperCase()}`
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((c) => c + c)
      .join('')
    return `#${expanded.toUpperCase()}`
  }
  return null
}

const ColorInputRow: React.FC<ColorFieldProps> = ({
  title,
  value,
  onChange,
  onCommit,
  pickerRef,
}) => {
  const internalPicker = useRef<HTMLInputElement>(null)
  const picker = pickerRef ?? internalPicker
  const [draft, setDraft] = useState(value.toUpperCase())

  useEffect(() => {
    setDraft(value.toUpperCase())
  }, [value])

  const commitDraft = () => {
    const normalized = normalizeHex(draft)
    if (normalized) {
      setDraft(normalized)
      onChange(normalized)
      onCommit?.(normalized)
    } else {
      setDraft(value.toUpperCase())
    }
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        title={`选择${title}`}
        aria-label={`选择${title}`}
        onClick={() => picker.current?.click()}
        className="relative w-7 h-7 rounded-lg shrink-0 border border-neutral-200 dark:border-white/[0.14] shadow-xs overflow-hidden cursor-pointer"
        style={{ backgroundColor: value }}
      >
        <input
          ref={picker}
          type="color"
          aria-label={title}
          value={normalizeHex(value) ?? '#111111'}
          onChange={(e) => {
            const next = e.target.value.toUpperCase()
            setDraft(next)
            onChange(next)
          }}
          onBlur={(e) => onCommit?.(e.target.value.toUpperCase())}
          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
        />
      </button>
      <Input
        aria-label={`${title}色值`}
        value={draft}
        maxLength={7}
        spellCheck={false}
        onChange={(e) => {
          const raw = e.target.value
          setDraft(raw)
          const normalized = normalizeHex(raw)
          if (normalized) onChange(normalized)
        }}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commitDraft()
        }}
        className="h-7 flex-1 font-mono text-[11.5px] uppercase rounded-lg bg-neutral-100/80 dark:bg-white/[0.05] border border-neutral-200/80 dark:border-white/[0.08] px-2"
      />
    </div>
  )
}

interface PaintFieldProps {
  value: string
  gradient?: GradientConfig
  onChange: (color: string) => void
  onGradientChange: (gradient: GradientConfig) => void
  onEditCommit?: () => void
  editingKey?: 0 | 1
  title?: string
}

const DIRECTION_PRESETS = [
  { angle: 90, label: '向右', arrow: '→' },
  { angle: 180, label: '向下', arrow: '↓' },
  { angle: 135, label: '右下', arrow: '↘' },
  { angle: 45, label: '右上', arrow: '↗' },
] as const

export const PaintField: React.FC<PaintFieldProps> = (props) => {
  return <PaintEditor key={`${props.title ?? '颜色'}-${props.editingKey ?? 0}`} {...props} />
}

const PaintEditor: React.FC<PaintFieldProps> = ({
  value,
  gradient,
  onChange,
  onGradientChange,
  onEditCommit,
  title = '颜色',
}) => {
  const id = useId()
  const pickerRef = useRef<HTMLInputElement>(null)
  const [activeStop, setActiveStop] = useState(0)
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return loadRecentColors(window.localStorage)
    } catch {
      return []
    }
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(recent))
    } catch {
      // Storage optional
    }
  }, [recent])

  const paint = gradient ?? defaultGradient(value)
  const enabled = gradient?.enabled === true
  const selected = Math.min(activeStop, paint.stops.length - 1)
  const stop = paint.stops[selected]
  const orderedStops = paint.stops
    .map((item, index) => ({ item, index }))
    .sort((a, b) => a.item.offset - b.item.offset)

  const change = (edit: (next: GradientConfig) => void, commit = false) => {
    const next = structuredClone(paint)
    edit(next)
    onGradientChange(next)
    if (commit) onEditCommit?.()
  }

  const remember = (color: string) => {
    setRecent((current) => addRecentColor(current, color))
    onEditCommit?.()
  }

  const chooseSolid = (color: string) => {
    onChange(color)
    remember(color)
  }

  const addStop = () => {
    const ordered = sortedGradientStops(paint)
    let left = ordered[0]
    let right = ordered[1]
    let gap = -1
    for (let i = 1; i < ordered.length; i++) {
      const distance = ordered[i].offset - ordered[i - 1].offset
      if (distance > gap) {
        left = ordered[i - 1]
        right = ordered[i]
        gap = distance
      }
    }
    const added = {
      offset: (left.offset + right.offset) / 2,
      color: mixHex(left.color, right.color, 0.5),
    }
    setActiveStop(paint.stops.length)
    change((next) => {
      next.stops.push(added)
    }, true)
  }

  const removeStop = () => {
    setActiveStop(Math.max(0, selected - 1))
    change((next) => {
      next.stops.splice(selected, 1)
    }, true)
  }

  return (
    <div className="space-y-2.5" role="group" aria-label={`${title}设置`}>
      <div className="flex items-center justify-between gap-2">
        <span id={`${id}-title`} className="text-[12px] font-medium text-neutral-700 dark:text-neutral-300">
          {title}
        </span>
        <Tabs.Root
          selectedKey={enabled ? 'gradient' : 'solid'}
          onSelectionChange={(key) => {
            if (!key) return
            const wantGradient = key === 'gradient'
            if (wantGradient !== enabled) {
              change((next) => {
                next.enabled = wantGradient
              }, true)
            }
          }}
        >
          <Tabs.List
            aria-labelledby={`${id}-title`}
            className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-neutral-200/70 border border-neutral-200/90 dark:bg-white/[0.04] dark:border-white/[0.08]"
          >
            <Tabs.Tab
              id="solid"
              className="relative z-10 h-5 px-2 rounded-md text-[11px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950 transition-colors"
            >
              <span className="relative z-10">纯色</span>
              <Tabs.Indicator className="rounded-md bg-[#0891B2] dark:bg-[#22D3EE]" />
            </Tabs.Tab>
            <Tabs.Tab
              id="gradient"
              className="relative z-10 h-5 px-2 rounded-md text-[11px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950 transition-colors"
            >
              <span className="relative z-10">渐变</span>
              <Tabs.Indicator className="rounded-md bg-[#0891B2] dark:bg-[#22D3EE]" />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      </div>

      {!enabled ? (
        <div className="space-y-2.5">
          <ColorInputRow
            title={title}
            value={value}
            onChange={onChange}
            onCommit={remember}
            pickerRef={pickerRef}
          />
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
              <span>常用颜色</span>
              <button
                type="button"
                onClick={() => pickerRef.current?.click()}
                className="text-[#0891B2] dark:text-[#22D3EE] hover:underline font-medium"
              >
                自定义
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="常用颜色">
              {SIGNATURE_COLORS.map((color) => {
                const active = value.toUpperCase() === color
                return (
                  <button
                    key={color}
                    type="button"
                    title={color}
                    aria-label={`常用颜色 ${color}`}
                    aria-pressed={active}
                    onClick={() => chooseSolid(color)}
                    className={`w-6 h-6 rounded-full border transition-transform ${
                      active
                        ? 'scale-110 ring-2 ring-[#0891B2] dark:ring-[#22D3EE] ring-offset-1 ring-offset-white dark:ring-offset-[#111115] border-white/60'
                        : 'border-neutral-300/80 dark:border-white/[0.16] hover:scale-105'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                )
              })}
            </div>
          </div>

          {recent.length > 0 && (
            <div className="space-y-1.5">
              <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">最近使用</span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="最近使用">
                {recent.map((color) => {
                  const active = value.toUpperCase() === color
                  return (
                    <button
                      key={color}
                      type="button"
                      title={color}
                      aria-label={`最近使用 ${color}`}
                      aria-pressed={active}
                      onClick={() => chooseSolid(color)}
                      className={`w-5 h-5 rounded-full border transition-transform ${
                        active
                          ? 'scale-110 ring-2 ring-[#0891B2] dark:ring-[#22D3EE] ring-offset-1 ring-offset-white dark:ring-offset-[#111115] border-white/60'
                          : 'border-neutral-300/80 dark:border-white/[0.16] hover:scale-105'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  )
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2.5 rounded-xl p-2.5 bg-neutral-100/70 dark:bg-white/[0.03] border border-neutral-200/80 dark:border-white/[0.06]">
          <div
            className="h-5 w-full rounded-md border border-neutral-200/80 dark:border-white/[0.1]"
            role="img"
            aria-label={`${title}渐变预览`}
            style={{ background: gradientCss(paint) }}
          />
          <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
            <span>渐变色标</span>
            <span className="font-mono">{paint.stops.length} / 5</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`${title}渐变色标`}>
            {orderedStops.map(({ item, index }) => {
              const active = index === selected
              return (
                <button
                  key={index}
                  type="button"
                  aria-label={`${title}色标 ${index + 1}，位置 ${Math.round(item.offset * 100)}%`}
                  aria-pressed={active}
                  onClick={() => {
                    onEditCommit?.()
                    setActiveStop(index)
                  }}
                  className={`inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-[11px] font-mono border transition-colors ${
                    active
                      ? 'bg-white dark:bg-white/[0.1] border-[#0891B2] dark:border-[#22D3EE] text-neutral-900 dark:text-white shadow-2xs'
                      : 'bg-white/60 dark:bg-white/[0.04] border-neutral-200/80 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-400'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full border border-black/15"
                    style={{ backgroundColor: item.color }}
                  />
                  {Math.round(item.offset * 100)}%
                </button>
              )
            })}
            {paint.stops.length < 5 && (
              <Button
                size="sm"
                variant="outline"
                onPress={addStop}
                aria-label={`${title}添加渐变颜色`}
                className="h-6 min-w-6 px-1.5 rounded-md text-[11px]"
              >
                <Plus className="w-3 h-3" />
              </Button>
            )}
          </div>

          <div className="space-y-2 pt-1 border-t border-neutral-200/70 dark:border-white/[0.06]">
            <ColorInputRow
              key={selected}
              title={`${title}渐变色 ${selected + 1}`}
              value={stop.color}
              onChange={(color) =>
                change((next) => {
                  next.stops[selected].color = color
                })
              }
              onCommit={() => onEditCommit?.()}
            />
            <div className="flex items-center gap-2">
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span>色标位置</span>
                  <span className="font-mono">{Math.round(stop.offset * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(stop.offset * 100)}
                  onChange={(e) =>
                    change((next) => {
                      next.stops[selected].offset = Number(e.target.value) / 100
                    })
                  }
                  className="w-full accent-[#0891B2] dark:accent-[#22D3EE] h-1.5 cursor-pointer"
                />
              </div>
              <Button
                size="sm"
                variant="ghost"
                isDisabled={paint.stops.length <= 2}
                onPress={removeStop}
                aria-label={`${title}删除当前色标`}
                className="h-7 px-2 text-[11px] text-rose-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          <div className="space-y-1.5 pt-1 border-t border-neutral-200/70 dark:border-white/[0.06]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400">渐变方向</span>
              <div className="flex items-center gap-1" role="group" aria-label={`${title}渐变方向`}>
                {DIRECTION_PRESETS.map((preset) => {
                  const active = paint.angle === preset.angle
                  return (
                    <button
                      key={preset.angle}
                      type="button"
                      title={preset.label}
                      aria-label={`${title}渐变${preset.label}`}
                      aria-pressed={active}
                      onClick={() =>
                        change((next) => {
                          next.angle = preset.angle
                        }, true)
                      }
                      className={`w-6 h-6 rounded-md text-[12px] flex items-center justify-center border transition-colors ${
                        active
                          ? 'bg-[#0891B2] text-white border-[#0891B2] dark:bg-[#22D3EE] dark:text-neutral-950 dark:border-[#22D3EE]'
                          : 'bg-white/70 dark:bg-white/[0.04] border-neutral-200/80 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      {preset.arrow}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                <span>渐变角度</span>
                <span className="font-mono">{paint.angle}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={1}
                value={paint.angle}
                onChange={(e) =>
                  change((next) => {
                    next.angle = Number(e.target.value)
                  })
                }
                className="w-full accent-[#0891B2] dark:accent-[#22D3EE] h-1.5 cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
