import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent,
} from 'react'
import { Button, Chip } from '@heroui/react'
import { Pause, Play, Repeat, RotateCcw } from 'lucide-react'
import { hitTest, renderScene, type Hit, type PreparedScene } from '../engine/renderer'
import type { WebConfig } from '../engine/model'
import { audioEnvelope, audioWindow } from '../engine/audio'
import { resolveMotionSelection } from '../engine/animation-catalog'
import { previewPhases, previewRange, type PreviewPhase } from '../engine/preview-timeline'

export type DragTarget = 'signature' | 'decoration'
export type AnimationPreviewRequest = { token: number; phase: 'intro' | 'outro' }

interface PreviewStageProps {
  scene: PreparedScene
  selected: 0 | 1
  config: WebConfig
  compact?: boolean
  audioUrl?: string
  pauseToken: number
  completeToken?: number
  previewRequest?: AnimationPreviewRequest
  disabled?: boolean
  repeat?: boolean
  onStartPlayback?: () => void
  onSelect: (i: 0 | 1) => void
  onSelectElement?: (index: 0 | 1, target: DragTarget) => void
  onGestureStart?: () => void
  onGestureEnd?: () => void
  onDrag: (index: 0 | 1, target: DragTarget, dx: number, dy: number) => void
}

export const PreviewStage: React.FC<PreviewStageProps> = ({
  scene,
  selected,
  config,
  compact = false,
  audioUrl,
  pauseToken,
  completeToken = 0,
  previewRequest,
  disabled = false,
  repeat = true,
  onStartPlayback,
  onSelect,
  onSelectElement,
  onGestureStart,
  onGestureEnd,
  onDrag,
}) => {
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const audio = useRef<HTMLAudioElement>(null)

  const [display, setDisplay] = useState({ width: 640, height: 360 })
  const stageRoom = useRef({ width: 0, height: 0 })
  const [time, setTime] = useState(scene.editingTime)
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(repeat)
  const [selectedTarget, setSelectedTarget] = useState<DragTarget | null>(null)
  const [segment, setSegment] = useState<PreviewPhase['id'] | null>(null)
  const segmentRef = useRef<PreviewPhase['id'] | null>(null)
  const [completePreview, setCompletePreview] = useState(true)
  const completePreviewRef = useRef(true)

  const clock = useRef(0)
  const currentScene = useRef(scene)
  const playingRef = useRef(false)
  const musicEnabled = useRef(false)
  const latest = useRef({
    config,
    audioUrl,
    disabled,
    repeat: loop,
    onStartPlayback,
    pauseToken,
    onGestureStart,
    onGestureEnd,
  })
  const anchor = useRef<{ startedAt: number; offset: number; finishedAt: number | null }>({
    startedAt: 0,
    offset: 0,
    finishedAt: null,
  })
  const drag = useRef<{
    id: number
    x: number
    y: number
    index: 0 | 1
    target: DragTarget
    element: HTMLElement
  } | null>(null)
  const keyboardGesture = useRef(false)
  const previousIdentity = useRef<object | null>(null)
  const previousPauseToken = useRef(pauseToken)
  const previousCompleteToken = useRef(completeToken)
  const previousPreviewRequest = useRef<number | undefined>(undefined)

  currentScene.current = scene
  latest.current = {
    config,
    audioUrl,
    disabled,
    repeat: loop,
    onStartPlayback,
    pauseToken,
    onGestureStart,
    onGestureEnd,
  }

  const motionSelection = resolveMotionSelection(scene.config.animation)
  const motionIdentity = `${motionSelection.intro}/${motionSelection.outro}`
  const identity = useMemo(
    () => ({}),
    [scene.config.mode, motionIdentity, scene.people[0]?.brush, scene.people[1]?.brush]
  )
  const phases = useMemo(() => previewPhases(scene), [scene])

  useEffect(() => setLoop(repeat), [repeat])

  const setPlayback = useCallback((value: boolean) => {
    playingRef.current = value
    setPlaying(value)
  }, [])

  const resetAnchor = useCallback((offset: number) => {
    anchor.current = { startedAt: performance.now(), offset, finishedAt: null }
  }, [])

  const showFrame = useCallback((value: number, skipUnchanged = false) => {
    const current = currentScene.current
    const fps = current.config.canvas.fps
    const bounded = Math.max(0, Math.min(current.duration, value))
    const t = completePreviewRef.current
      ? current.editingTime
      : bounded >= current.duration
        ? current.duration
        : Math.floor(bounded * fps + 1e-7) / fps
    if (skipUnchanged && t === clock.current) return
    clock.current = t
    setTime(t)
    if (canvas.current) renderScene(canvas.current, current, t, completePreviewRef.current)
  }, [])

  const pause = useCallback(() => {
    musicEnabled.current = false
    setPlayback(false)
    audio.current?.pause()
  }, [setPlayback])

  const showComplete = useCallback(() => {
    if (latest.current.disabled) return
    pause()
    completePreviewRef.current = true
    setCompletePreview(true)
    segmentRef.current = null
    setSegment(null)
    const editingTime = currentScene.current.editingTime
    resetAnchor(editingTime)
    showFrame(editingTime)
  }, [pause, resetAnchor, showFrame])

  useEffect(() => {
    if (previousCompleteToken.current === completeToken) return
    previousCompleteToken.current = completeToken
    showComplete()
  }, [completeToken, showComplete])

  const syncAudio = useCallback((t: number, play: boolean) => {
    const player = audio.current
    const props = latest.current
    if (!player || !props.audioUrl) return
    if (!play || !musicEnabled.current) {
      player.pause()
      return
    }
    if (!Number.isFinite(player.duration)) {
      player.pause()
      return
    }
    let windowInfo
    try {
      windowInfo = audioWindow(player.duration, currentScene.current.duration, props.config.audio.start)
    } catch {
      player.pause()
      return
    }
    if (t >= windowInfo.duration) {
      player.pause()
      return
    }
    const target = windowInfo.offset + t
    if (Math.abs(player.currentTime - target) > 0.18) player.currentTime = target
    const points = audioEnvelope(windowInfo.duration, props.config.audio)
    let volume = points[0].gain
    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1]
      const to = points[i]
      if (t <= to.time) {
        const u = Math.max(0, Math.min(1, (t - from.time) / (to.time - from.time || 1)))
        volume = from.gain + (to.gain - from.gain) * u
        break
      }
      volume = to.gain
    }
    player.volume = Math.max(0, Math.min(1, volume))
    if (player.paused) void player.play().catch(() => {})
  }, [])

  const fitDisplay = useCallback(() => {
    const room = stageRoom.current
    if (room.width <= 0 || room.height <= 0) return
    const current = currentScene.current
    const ratio = current.width / current.height
    const width = Math.max(1, Math.floor(Math.min(room.width, room.height * ratio)))
    const height = width / ratio
    setDisplay((previous) =>
      previous.width === width && Math.abs(previous.height - height) < 0.01
        ? previous
        : { width, height }
    )
  }, [])

  useLayoutEffect(() => {
    if (!stage.current) return
    const observer = new ResizeObserver(([entry]) => {
      stageRoom.current = { width: entry.contentRect.width, height: entry.contentRect.height }
      fitDisplay()
    })
    observer.observe(stage.current)
    return () => observer.disconnect()
  }, [fitDisplay])

  useLayoutEffect(() => {
    fitDisplay()
  }, [scene.width, scene.height, fitDisplay])

  useLayoutEffect(() => {
    if (previousIdentity.current === identity) return
    previousIdentity.current = identity
    musicEnabled.current = false
    audio.current?.pause()
    const pointer = drag.current
    if (pointer?.element.hasPointerCapture(pointer.id)) pointer.element.releasePointerCapture(pointer.id)
    if (pointer) latest.current.onGestureEnd?.()
    drag.current = null
    segmentRef.current = null
    setSegment(null)
    completePreviewRef.current = true
    setCompletePreview(true)
    const next = currentScene.current.editingTime
    resetAnchor(next)
    showFrame(next)
    setPlayback(false)
  }, [identity, motionIdentity, resetAnchor, setPlayback, showFrame])

  useLayoutEffect(() => {
    if (completePreviewRef.current || drag.current) {
      pause()
      resetAnchor(scene.editingTime)
      showFrame(scene.editingTime)
      return
    }
    const previous = clock.current
    const next = Math.max(0, Math.min(scene.duration, previous))
    if (next !== previous || (anchor.current.finishedAt !== null && next < scene.duration)) {
      resetAnchor(next)
    }
    showFrame(next)
  }, [scene, pause, resetAnchor, showFrame])

  useEffect(() => {
    if (previousPauseToken.current === pauseToken) return
    previousPauseToken.current = pauseToken
    pause()
  }, [pauseToken, pause])

  useEffect(() => {
    if (!disabled) return
    pause()
    const pointer = drag.current
    drag.current = null
    if (pointer?.element.hasPointerCapture(pointer.id)) pointer.element.releasePointerCapture(pointer.id)
    if (pointer) latest.current.onGestureEnd?.()
  }, [disabled, pause])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = (now: number) => {
      if (!playingRef.current || latest.current.disabled) return
      const current = currentScene.current
      const transport = anchor.current
      const range = previewRange(current, segmentRef.current)
      const elapsed = transport.offset + (now - transport.startedAt) / 1000
      const span = range.end - range.start
      if (span <= 0) {
        pause()
        return
      }
      const t = latest.current.repeat
        ? range.start + (Math.max(0, elapsed - range.start) % span)
        : Math.min(range.end, elapsed)
      showFrame(t, true)
      syncAudio(t, t < range.end)
      if (!latest.current.repeat && t >= range.end) pause()
      if (playingRef.current) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      audio.current?.pause()
    }
  }, [playing, pause, resetAnchor, showFrame, syncAudio])

  const toggle = useCallback(() => {
    if (latest.current.disabled) return
    if (playingRef.current) {
      pause()
      return
    }
    const wasComplete = completePreviewRef.current
    completePreviewRef.current = false
    setCompletePreview(false)
    latest.current.onStartPlayback?.()
    musicEnabled.current = true
    const range = previewRange(currentScene.current, segmentRef.current)
    const t =
      wasComplete || clock.current >= range.end - 0.01 || clock.current < range.start
        ? range.start
        : clock.current
    resetAnchor(t)
    showFrame(t)
    syncAudio(t, true)
    setPlayback(true)
  }, [pause, resetAnchor, setPlayback, showFrame, syncAudio])

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        document.querySelector('dialog[open],[data-modal-open="true"]') ||
        event.code !== 'Space' ||
        (event.target as HTMLElement)?.closest(
          'input,button,select,textarea,summary,a,audio,video,[contenteditable=true],[data-editor-shortcuts="off"]'
        )
      ) {
        return
      }
      event.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [toggle])

  useEffect(() => {
    return () => {
      musicEnabled.current = false
      audio.current?.pause()
    }
  }, [])

  useEffect(() => {
    const visibility = () => {
      if (document.hidden) pause()
    }
    const blur = () => {
      if (!keyboardGesture.current) return
      keyboardGesture.current = false
      latest.current.onGestureEnd?.()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('blur', blur)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('blur', blur)
    }
  }, [pause])

  const finishGesture = useCallback(() => {
    if (!drag.current) return
    drag.current = null
    latest.current.onGestureEnd?.()
  }, [])

  const selectElement = (hit: Hit, openPanel = true) => {
    setSelectedTarget(hit.target)
    onSelect(hit.index)
    if (openPanel) onSelectElement?.(hit.index, hit.target)
    showComplete()
  }

  const down = (event: PointerEvent<HTMLElement>, target?: Hit) => {
    if (disabled || !event.isPrimary || event.button !== 0) return
    const rect = canvas.current?.getBoundingClientRect()
    if (!rect) return
    const x = ((event.clientX - rect.left) / rect.width) * scene.width
    const y = ((event.clientY - rect.top) / rect.height) * scene.height
    const hit = target ?? hitTest(scene, x, y)
    if (!hit) {
      setSelectedTarget(null)
      return
    }
    event.preventDefault()
    selectElement(hit)
    event.currentTarget.focus({ preventScroll: true })
    onGestureStart?.()
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      index: hit.index,
      target: hit.target,
      element: event.currentTarget,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const move = (event: PointerEvent<HTMLElement>) => {
    const pointer = drag.current
    if (disabled || !pointer || pointer.id !== event.pointerId) return
    const rect = canvas.current?.getBoundingClientRect()
    if (!rect) return
    onDrag(
      pointer.index,
      pointer.target,
      (event.clientX - pointer.x) / rect.width,
      (event.clientY - pointer.y) / rect.height
    )
    pointer.x = event.clientX
    pointer.y = event.clientY
  }

  const up = (event: PointerEvent<HTMLElement>) => {
    if (drag.current?.id === event.pointerId) finishGesture()
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const endKeyboardGesture = () => {
    if (!keyboardGesture.current) return
    keyboardGesture.current = false
    onGestureEnd?.()
  }

  const nudge = (event: ReactKeyboardEvent<HTMLButtonElement>, hit: Hit) => {
    if (disabled || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    selectElement(hit, false)
    if (!keyboardGesture.current) {
      keyboardGesture.current = true
      onGestureStart?.()
    }
    const step = event.shiftKey ? 10 : 1
    onDrag(
      hit.index,
      hit.target,
      (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0) / scene.width,
      (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0) / scene.height
    )
  }

  const startRange = useCallback(
    (id: PreviewPhase['id'] | null) => {
      if (latest.current.disabled) return
      const range = previewRange(currentScene.current, id)
      if (range.end <= range.start) return
      pause()
      segmentRef.current = id
      setSegment(id)
      completePreviewRef.current = false
      setCompletePreview(false)
      latest.current.onStartPlayback?.()
      musicEnabled.current = true
      resetAnchor(range.start)
      showFrame(range.start)
      syncAudio(range.start, true)
      setPlayback(true)
    },
    [pause, resetAnchor, showFrame, syncAudio, setPlayback]
  )

  useEffect(() => {
    if (!previewRequest || previousPreviewRequest.current === previewRequest.token) return
    previousPreviewRequest.current = previewRequest.token
    if (
      latest.current.disabled ||
      document.hidden ||
      document.querySelector('dialog[open],[data-modal-open="true"]')
    ) {
      return
    }
    const range = previewRange(currentScene.current, previewRequest.phase)
    if (range.end - range.start <= 1e-6) {
      showComplete()
      return
    }
    startRange(previewRequest.phase)
  }, [previewRequest, startRange, showComplete])

  const goStart = () => {
    pause()
    completePreviewRef.current = false
    setCompletePreview(false)
    const start = previewRange(currentScene.current, segmentRef.current).start
    resetAnchor(start)
    showFrame(start)
  }

  return (
    <div className={`h-full min-h-0 flex flex-col ${compact ? 'gap-1.5' : 'gap-2.5'}`}>
      {/* Preview Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-1.5 px-0.5">
        <div className="flex items-center gap-1.5">
          <span className={`${compact ? 'text-[11.5px]' : 'text-[12.5px]'} font-semibold text-neutral-800 dark:text-neutral-200`}>
            签名画布
          </span>
          <Chip size="sm" variant="soft" className="h-5 px-2 font-mono text-[10.5px]">
            {scene.width} × {scene.height}
          </Chip>
          {scene.config.canvas.transparent && (
            <Chip size="sm" variant="soft" color="accent" className="h-5 px-2 text-[10.5px]">
              透明背景
            </Chip>
          )}
        </div>

        <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
          {completePreview ? '正在编辑' : '动画预览'}
        </span>
      </div>

      {/* Canvas Stage */}
      <div
        ref={stage}
        className={`flex-1 flex items-center justify-center rounded-xl bg-neutral-100/80 dark:bg-black/35 border border-neutral-200/80 dark:border-white/[0.06] overflow-hidden ${
          compact ? 'min-h-[80px] p-1.5' : 'min-h-[100px] p-2.5 @[640px]:p-3'
        }`}
      >
        <div
          className={`relative rounded-lg overflow-hidden shadow-md border border-black/10 dark:border-white/10 ${
            scene.config.canvas.transparent
              ? 'bg-[length:16px_16px] bg-[linear-gradient(45deg,rgba(128,128,128,0.14)_25%,transparent_25%),linear-gradient(-45deg,rgba(128,128,128,0.14)_25%,transparent_25%),linear-gradient(45deg,transparent_75%,rgba(128,128,128,0.14)_75%),linear-gradient(-45deg,transparent_75%,rgba(128,128,128,0.14)_75%)] bg-[position:0_0,0_8px,8px_-8px,-8px_0] bg-white dark:bg-[#141418]'
              : ''
          }`}
          style={{
            width: display.width,
            height: display.height,
            aspectRatio: scene.width / scene.height,
          }}
        >
          <canvas
            ref={canvas}
            width={scene.width}
            height={scene.height}
            tabIndex={-1}
            role="img"
            aria-label={`${config.mode === 'couple' ? '情侣' : '单人'}动态签名预览`}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onLostPointerCapture={finishGesture}
            className="w-full h-full block touch-none"
          />

          {completePreview && !playing && (
            <div className="absolute inset-0 pointer-events-none" role="group" aria-label="画布元素">
              {[...scene.hitAreas]
                .sort((a, b) => (a.target === 'decoration' ? 1 : 0) - (b.target === 'decoration' ? 1 : 0))
                .map((area) => {
                  const name =
                    (config.mode === 'couple' ? (area.index === 0 ? '第一位' : '第二位') : '') +
                    (area.target === 'signature' ? '签名' : '装饰')
                  const active = selected === area.index && selectedTarget === area.target
                  const b = area.bounds
                  return (
                    <button
                      key={`${area.index}-${area.target}`}
                      type="button"
                      disabled={disabled}
                      aria-label={`选择${name}，方向键移动，Shift 加速`}
                      aria-pressed={active}
                      style={{
                        left: `${(b.minX / scene.width) * 100}%`,
                        top: `${(b.minY / scene.height) * 100}%`,
                        width: `${((b.maxX - b.minX) / scene.width) * 100}%`,
                        height: `${((b.maxY - b.minY) / scene.height) * 100}%`,
                      }}
                      onFocus={() => {
                        setSelectedTarget(area.target)
                        onSelect(area.index)
                      }}
                      onClick={() => selectElement(area)}
                      onPointerDown={(event) => down(event, area)}
                      onPointerMove={move}
                      onPointerUp={up}
                      onPointerCancel={up}
                      onLostPointerCapture={finishGesture}
                      onKeyDown={(event) => nudge(event, area)}
                      onKeyUp={(event) => {
                        if (event.key.startsWith('Arrow')) endKeyboardGesture()
                      }}
                      onBlur={endKeyboardGesture}
                      className={`pointer-events-auto absolute cursor-move rounded transition-colors ${
                        active
                          ? 'ring-2 ring-[#0891B2] dark:ring-[#22D3EE] bg-[#0891B2]/[0.05]'
                          : 'hover:ring-1 hover:ring-[#0891B2]/50 dark:hover:ring-[#22D3EE]/50'
                      }`}
                    >
                      {active && (
                        <>
                          <span
                            aria-hidden="true"
                            className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-[#0891B2] dark:bg-[#22D3EE] text-white dark:text-neutral-950 text-[10px] font-medium whitespace-nowrap shadow-xs"
                          >
                            {name}
                          </span>
                          <span className="absolute -top-1 -left-1 w-2 h-2 rounded-full bg-white border-2 border-[#0891B2] dark:border-[#22D3EE]" />
                          <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-white border-2 border-[#0891B2] dark:border-[#22D3EE]" />
                          <span className="absolute -bottom-1 -left-1 w-2 h-2 rounded-full bg-white border-2 border-[#0891B2] dark:border-[#22D3EE]" />
                          <span className="absolute -bottom-1 -right-1 w-2 h-2 rounded-full bg-white border-2 border-[#0891B2] dark:border-[#22D3EE]" />
                        </>
                      )}
                    </button>
                  )
                })}
            </div>
          )}
        </div>
      </div>

      {!compact && (
        <p className="hidden @[640px]:block shrink-0 text-[11px] text-neutral-500 dark:text-neutral-400 px-1">
          {completePreview
            ? '点击签名或装饰选中，直接拖动调整位置；方向键微调（Shift 加速）。'
            : '点击阶段单独预览，或播放完整动画；空格键播放 / 暂停。'}
        </p>
      )}

      {/* Animation Controls */}
      <div
        className={`shrink-0 rounded-xl bg-neutral-50/90 dark:bg-white/[0.03] border border-neutral-200/80 dark:border-white/[0.06] ${
          compact ? 'p-2 space-y-1.5' : 'p-2.5 space-y-2'
        }`}
        role="group"
        aria-label="动画控制区"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button
              isIconOnly
              size="sm"
              variant="outline"
              isDisabled={disabled}
              aria-label="回到片段开头"
              onPress={goStart}
              className="w-7 h-7 rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </Button>
            <Button
              isIconOnly
              size="sm"
              variant="primary"
              isDisabled={disabled}
              aria-label={playing ? '暂停' : '播放动画'}
              onPress={toggle}
              className="w-8 h-7 rounded-lg"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </Button>
            <span className="ml-1 font-mono text-[11.5px] text-neutral-700 dark:text-neutral-300">
              <strong>{time.toFixed(2)}</strong>
              <span className="text-neutral-400 dark:text-neutral-500">
                {' '}
                / {scene.duration.toFixed(2)}s
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant={loop ? 'primary' : 'outline'}
              isDisabled={disabled}
              onPress={() => setLoop((v) => !v)}
              className="h-7 px-2 rounded-lg text-[11px]"
            >
              <Repeat className="w-3 h-3 mr-1" />
              循环
            </Button>
            <Chip size="sm" variant="soft" className="h-6 px-2 font-mono text-[10.5px]">
              {config.canvas.fps} 帧
            </Chip>
          </div>
        </div>

        {/* Phase Track */}
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="选择动画预览片段">
          <button
            type="button"
            disabled={disabled}
            aria-pressed={segment === null && !completePreview}
            onClick={() => startRange(null)}
            className={`inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-[11px] font-medium border transition-colors ${
              segment === null && !completePreview
                ? 'bg-[#0891B2] text-white border-[#0891B2] dark:bg-[#22D3EE] dark:text-neutral-950 dark:border-[#22D3EE]'
                : 'bg-white dark:bg-white/[0.04] border-neutral-200/80 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300 hover:border-neutral-300'
            }`}
          >
            <span>完整动画</span>
            <span className="opacity-75 font-mono text-[10px]">{scene.duration.toFixed(1)}s</span>
          </button>

          {phases.map((phase, index) => {
            const available = phase.end - phase.start > 1e-6
            const active = segment === phase.id && !completePreview
            const current = !completePreview && time >= phase.start && time < phase.end
            return (
              <button
                key={phase.id}
                type="button"
                disabled={disabled || !available}
                aria-pressed={active}
                title={available ? `单独播放${phase.label}` : `未设置${phase.label}动画`}
                onClick={() => startRange(phase.id)}
                className={`inline-flex items-center gap-1 h-6 px-2 rounded-md text-[11px] border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  active
                    ? 'bg-[#0891B2] text-white border-[#0891B2] dark:bg-[#22D3EE] dark:text-neutral-950 dark:border-[#22D3EE]'
                    : current
                      ? 'bg-[#0891B2]/10 border-[#0891B2]/40 text-[#0891B2] dark:bg-[#22D3EE]/15 dark:border-[#22D3EE]/40 dark:text-[#22D3EE]'
                      : 'bg-white dark:bg-white/[0.04] border-neutral-200/80 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300 hover:border-neutral-300'
                }`}
              >
                <span className="font-mono text-[9.5px] opacity-60">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span>{phase.label}</span>
                <span className="opacity-70 font-mono text-[10px]">
                  {available ? `${(phase.end - phase.start).toFixed(1)}s` : '未设置'}
                </span>
              </button>
            )
          })}
        </div>

        {/* Timeline Scrubber */}
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10.5px] text-neutral-400 w-6">0s</span>
          <input
            type="range"
            disabled={disabled}
            aria-label="动画进度"
            min={0}
            max={scene.duration}
            step={1 / config.canvas.fps}
            value={time}
            onChange={(event) => {
              pause()
              segmentRef.current = null
              setSegment(null)
              completePreviewRef.current = false
              setCompletePreview(false)
              const next = Number(event.target.value)
              resetAnchor(next)
              showFrame(next)
            }}
            className="flex-1 accent-[#0891B2] dark:accent-[#22D3EE] h-1.5 cursor-pointer"
          />
          <span className="font-mono text-[10.5px] text-neutral-400 w-9 text-right">
            {scene.duration.toFixed(1)}s
          </span>
        </div>
      </div>

      {audioUrl && <audio ref={audio} src={audioUrl} preload="metadata" />}
    </div>
  )
}
