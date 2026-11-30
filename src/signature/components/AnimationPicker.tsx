import React, { useEffect, useId, useRef, useState } from 'react'
import { Button, Chip } from '@heroui/react'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { resolveMotionSelection, type IntroPreset, type OutroPreset } from '../engine/animation-catalog'
import type { WebConfig } from '../engine/model'
import { renderAnimationThumbnail, type AnimationThumbnailKind } from '../engine/animation-thumbnail-renderer'

const queue = new Set<() => void>()
let scheduled: number | undefined

function paintNext() {
  scheduled = undefined
  const next = queue.values().next().value
  if (next) {
    queue.delete(next)
    next()
  }
  if (queue.size) scheduled = requestAnimationFrame(paintNext)
}

function enqueue(paint: () => void) {
  queue.add(paint)
  scheduled ??= requestAnimationFrame(paintNext)
  return () => {
    queue.delete(paint)
    if (!queue.size && scheduled !== undefined) {
      cancelAnimationFrame(scheduled)
      scheduled = undefined
    }
  }
}

export const AnimationThumbnail: React.FC<{
  kind: AnimationThumbnailKind
  preset: IntroPreset | OutroPreset
  config: WebConfig
}> = ({ kind, preset, config }) => {
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef(config)
  latest.current = config
  const person = config.people[0]
  const intro = kind === 'outro' && preset === 'vortex' ? resolveMotionSelection(config.animation).intro : ''

  useEffect(() => {
    const target = canvas.current
    if (!target) return
    let cancel: (() => void) | undefined
    const paint = () => {
      cancel = enqueue(() => {
        try {
          renderAnimationThumbnail(target, kind, preset, latest.current)
        } catch {
          // Ignore invalid intermediate states
        }
      })
    }
    if (typeof IntersectionObserver === 'undefined') {
      paint()
      return () => cancel?.()
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        paint()
      },
      { rootMargin: '80px' }
    )
    observer.observe(target)
    return () => {
      observer.disconnect()
      cancel?.()
    }
  }, [
    kind,
    preset,
    intro,
    person.name,
    person.signatureSource,
    person.trace,
    person.ink.color,
    person.ink.gradient,
    person.font.penWidth,
    person.glow.enabled,
    person.glow.color,
    person.glow.strength,
    person.glow.radius,
  ])

  return (
    <canvas
      ref={canvas}
      width={220}
      height={156}
      aria-hidden="true"
      className="w-full aspect-[220/156] rounded-md object-cover bg-neutral-900/5 dark:bg-black/30"
    />
  )
}

type Preset<Id extends string> = { id: Id; label: string; description: string }

interface AnimationPickerProps<Id extends IntroPreset | OutroPreset> {
  kind: 'intro' | 'outro'
  presets: readonly Preset<Id>[]
  value: Id
  config: WebConfig
  onChoose: (value: Id) => void
}

export function AnimationPicker<Id extends IntroPreset | OutroPreset>({
  kind,
  presets,
  value,
  config,
  onChoose,
}: AnimationPickerProps<Id>) {
  const heading = useId()
  const grid = useId()
  const [expanded, setExpanded] = useState(false)
  const selected = presets.find((preset) => preset.id === value)
  const title = kind === 'intro' ? '开场动画' : '收尾动画'

  const compact = presets.filter((preset) => preset.id !== 'none').slice(0, 3)
  if (selected && selected.id !== 'none' && !compact.some((preset) => preset.id === value)) {
    compact[compact.length - 1] = selected
  }
  const none = presets.find((preset) => preset.id === 'none')
  if (none) compact.push(none)

  const visible = expanded || presets.length <= 4 ? presets : compact

  return (
    <section className="space-y-2" aria-labelledby={heading}>
      <div className="flex items-center justify-between gap-2">
        <h3 id={heading} className="text-[12px] font-semibold text-neutral-800 dark:text-neutral-200">
          {title}
        </h3>
        <Chip size="sm" variant="soft" className="h-5 px-2 text-[10.5px]">
          {selected?.label ?? '无'}
        </Chip>
      </div>

      <div
        id={grid}
        role="group"
        aria-label={title}
        className="grid grid-cols-2 gap-2"
      >
        {visible.map((preset) => {
          const active = value === preset.id
          return (
            <button
              key={preset.id}
              type="button"
              title={preset.description}
              aria-pressed={active}
              onClick={() => onChoose(preset.id)}
              className={`group relative flex flex-col items-start gap-1.5 p-1.5 rounded-xl border text-left transition-all ${
                active
                  ? 'border-[#0891B2] bg-[#0891B2]/[0.06] dark:border-[#22D3EE] dark:bg-[#22D3EE]/[0.08] shadow-xs'
                  : 'border-neutral-200/80 bg-neutral-50/60 hover:border-neutral-300 dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:border-white/[0.16]'
              }`}
            >
              <AnimationThumbnail kind={kind} preset={preset.id} config={config} />
              <div className="w-full flex items-center justify-between px-0.5">
                <span className="text-[11px] font-medium text-neutral-800 dark:text-neutral-200 truncate">
                  {preset.label}
                </span>
                {active && (
                  <span className="w-4 h-4 rounded-full bg-[#0891B2] dark:bg-[#22D3EE] text-white dark:text-neutral-950 flex items-center justify-center shrink-0">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>
            </button>
          )
        })}
      </div>

      {presets.length > 4 && (
        <Button
          size="sm"
          variant="ghost"
          onPress={() => setExpanded((current) => !current)}
          className="w-full h-7 text-[11px] text-neutral-600 dark:text-neutral-400"
        >
          {expanded ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 mr-1" />
              收起更多动画
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 mr-1" />
              查看全部 {presets.length} 款
            </>
          )}
        </Button>
      )}

      {selected?.description && (
        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
          {selected.description}
        </p>
      )}
    </section>
  )
}
