import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Alert, Button, Chip, Tabs } from '@heroui/react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  PenTool,
  Play,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { appendCapsules } from '../engine/brush-engine'
import {
  appendTraceStroke,
  beautifyTrace,
  buildTraceBrush,
  traceBrushTransform,
  TRACE_BASE_RADIUS,
  type TraceData,
  type TracePoint,
  type TraceStroke,
  type TraceStrength,
} from '../engine/tracing'
import { canvasGradient, gradientPaint, type GradientConfig } from '../engine/gradient'

interface TraceEditorModalProps {
  open: boolean
  initialTrace?: TraceData
  inkColor: string
  inkGradient?: GradientConfig
  penWidth: number
  duration?: number
  renderPreview?: (
    canvas: HTMLCanvasElement,
    trace: TraceData,
    time: number,
    complete: boolean
  ) => void
  onApply: (trace: TraceData) => void
  onClose: () => void
}

type Mode = 'adjust' | 'draw' | 'preview'
type Guide = { image: HTMLImageElement; url: string; name: string }
type Capture = { id: number; kind: TraceStroke['pointerType']; points: TracePoint[]; display: TracePoint[] }

const BOARD_WIDTH = 1600
const MAX_POINTS = 40000
const MAX_STROKES = 300
const TRACE_GUIDE_KEY = 'tyx-signature.trace-guide-dismissed.v1'
const bounded = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
const newTrace = (): TraceData => ({ version: 1, aspect: 16 / 9, strength: 'standard', strokes: [] })
const strengthLabels: Record<TraceStrength, string> = { light: '轻度', standard: '标准', strong: '强力' }

export const TraceEditorModal: React.FC<TraceEditorModalProps> = ({
  open,
  initialTrace,
  inkColor,
  inkGradient,
  penWidth,
  duration = 5,
  renderPreview,
  onApply,
  onClose,
}) => {
  const id = useId()
  const stage = useRef<HTMLDivElement>(null)
  const guideCanvas = useRef<HTMLCanvasElement>(null)
  const inkCanvas = useRef<HTMLCanvasElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const latest = useRef({ initialTrace, onClose, renderPreview })
  latest.current = { initialTrace, onClose, renderPreview }

  const [strokes, setStrokes] = useState<TraceStroke[]>([])
  const [strength, setStrength] = useState<TraceStrength>('standard')
  const [aspect, setAspect] = useState(16 / 9)
  const [mode, setMode] = useState<Mode>('adjust')
  const [guide, setGuide] = useState<Guide | null>(null)
  const [guideOpacity, setGuideOpacity] = useState(0.3)
  const [guideZoom, setGuideZoom] = useState(1)
  const [guideOffset, setGuideOffset] = useState({ x: 0, y: 0 })
  const [showGuide, setShowGuide] = useState(true)
  const [room, setRoom] = useState({ width: 760, height: 420 })
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const [playhead, setPlayhead] = useState(0)
  const [previewFinished, setPreviewFinished] = useState(false)
  const [previewAspect, setPreviewAspect] = useState(16 / 9)
  const [helpExpanded, setHelpExpanded] = useState(() => {
    try {
      return window.localStorage.getItem(TRACE_GUIDE_KEY) !== '1'
    } catch {
      return true
    }
  })

  const guideRef = useRef<Guide | null>(null)
  const uploadGeneration = useRef(0)
  const capture = useRef<Capture | null>(null)
  const imageDrag = useRef<{ id: number; x: number; y: number; offset: { x: number; y: number } } | null>(null)
  const origin = useRef(0)
  const clearedBackup = useRef<TraceStroke[] | null>(null)
  const paintFrame = useRef(0)
  const lastSampleTime = useRef(0)

  const trace = useMemo<TraceData>(
    () => ({ version: 1, aspect, strength, strokes }),
    [aspect, strength, strokes]
  )
  const pointCount = useMemo(
    () => strokes.reduce((total, stroke) => total + stroke.points.length, 0),
    [strokes]
  )
  const beauty = useMemo(() => (strokes.length ? beautifyTrace(trace) : []), [trace])
  const brush = useMemo(() => (strokes.length ? buildTraceBrush(trace) : null), [trace])
  const brushTransform = useMemo(() => (brush ? traceBrushTransform(trace) : null), [brush, trace])
  const hasInk = strokes.some((stroke) => stroke.points.length > 0)
  const helpStep = mode === 'preview' ? 2 : mode === 'draw' ? 1 : 0

  const rememberHelp = () => {
    try {
      window.localStorage.setItem(TRACE_GUIDE_KEY, '1')
    } catch {
      // Optional
    }
  }

  const displayAspect = mode === 'preview' ? previewAspect : aspect
  const displayWidth = Math.max(1, Math.min(room.width, room.height * displayAspect))
  const displayHeight = displayWidth / displayAspect
  const luminance = [1, 3, 5]
    .map((start) => parseInt(inkColor.slice(start, start + 2), 16) || 0)
    .reduce((n, value, index) => n + value * [0.2126, 0.7152, 0.0722][index], 0)
  const paper = luminance < 120 ? '#fafafa' : '#111214'

  const releaseGuide = useCallback(() => {
    const previous = guideRef.current
    if (previous) URL.revokeObjectURL(previous.url)
    guideRef.current = null
    setGuide(null)
  }, [])

  const cancelGesture = useCallback(() => {
    const canvas = inkCanvas.current
    const ids = [capture.current?.id, imageDrag.current?.id]
    capture.current = null
    imageDrag.current = null
    for (const pointerId of ids) {
      if (pointerId !== undefined && canvas?.hasPointerCapture(pointerId)) {
        canvas.releasePointerCapture(pointerId)
      }
    }
  }, [])

  useEffect(() => {
    if (open) {
      const initial = structuredClone(latest.current.initialTrace ?? newTrace())
      setStrokes(initial.strokes)
      setStrength(initial.strength)
      setAspect(initial.aspect)
      setMode(initial.strokes.length ? 'draw' : 'adjust')
      setError('')
      setPlaying(false)
      setPlayhead(0)
      setPreviewFinished(false)
      setGuideOpacity(0.3)
      setGuideZoom(1)
      setGuideOffset({ x: 0, y: 0 })
      setShowGuide(true)
      releaseGuide()
      cancelGesture()
      clearedBackup.current = null
      lastSampleTime.current = Math.max(0, ...initial.strokes.map((s) => s.points.at(-1)?.t ?? 0))
      origin.current = performance.now() - lastSampleTime.current
    } else {
      uploadGeneration.current++
      cancelGesture()
      setPlaying(false)
      releaseGuide()
    }
  }, [cancelGesture, open, releaseGuide])

  useEffect(() => {
    return () => {
      uploadGeneration.current++
      if (guideRef.current) URL.revokeObjectURL(guideRef.current.url)
      cancelAnimationFrame(paintFrame.current)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useLayoutEffect(() => {
    if (!open || !stage.current) return
    const observer = new ResizeObserver(([entry]) =>
      setRoom({ width: entry.contentRect.width, height: entry.contentRect.height })
    )
    observer.observe(stage.current)
    return () => observer.disconnect()
  }, [open])

  const paintGuide = useCallback(() => {
    const canvas = guideCanvas.current
    if (!canvas) return
    const height = Math.round(BOARD_WIDTH / aspect)
    if (canvas.width !== BOARD_WIDTH) canvas.width = BOARD_WIDTH
    if (canvas.height !== height) canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, canvas.width, canvas.height)
    if (!guide || !showGuide || mode === 'preview') return
    const fit = Math.min(
      canvas.width / guide.image.naturalWidth,
      canvas.height / guide.image.naturalHeight
    )
    const width = guide.image.naturalWidth * fit * guideZoom
    const imageHeight = guide.image.naturalHeight * fit * guideZoom
    context.globalAlpha = guideOpacity
    context.drawImage(
      guide.image,
      (canvas.width - width) / 2 + guideOffset.x * canvas.width,
      (canvas.height - imageHeight) / 2 + guideOffset.y * canvas.height,
      width,
      imageHeight
    )
    context.globalAlpha = 1
  }, [aspect, guide, guideOffset, guideOpacity, guideZoom, mode, showGuide])

  const paintInk = useCallback(() => {
    const canvas = inkCanvas.current
    if (!canvas) return
    if (mode === 'preview' && latest.current.renderPreview && hasInk) {
      try {
        latest.current.renderPreview(canvas, trace, playhead, previewFinished)
        const next = canvas.width / canvas.height
        setPreviewAspect((previous) => (Math.abs(previous - next) < 0.00001 ? previous : next))
      } catch (reason) {
        setPlaying(false)
        setError(reason instanceof Error ? reason.message : '暂时无法预览这份笔迹。')
      }
      return
    }
    const height = Math.round(BOARD_WIDTH / aspect)
    if (canvas.width !== BOARD_WIDTH) canvas.width = BOARD_WIDTH
    if (canvas.height !== height) canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, canvas.width, canvas.height)
    let paint: string | CanvasGradient = inkColor
    if (inkGradient?.enabled) {
      const points = [...strokes.flatMap((stroke) => stroke.points), ...(capture.current?.display ?? [])]
      let minX = canvas.width
      let minY = canvas.height
      let maxX = 0
      let maxY = 0
      for (const point of points) {
        minX = Math.min(minX, point.x * canvas.width)
        minY = Math.min(minY, point.y * canvas.height)
        maxX = Math.max(maxX, point.x * canvas.width)
        maxY = Math.max(maxY, point.y * canvas.height)
      }
      const bounds = points.length
        ? { minX, minY, maxX, maxY }
        : { minX: 0, minY: 0, maxX: canvas.width, maxY: canvas.height }
      paint = canvasGradient(context, gradientPaint(inkGradient, bounds))
    }
    context.fillStyle = paint
    context.strokeStyle = paint
    context.lineCap = 'round'
    context.lineJoin = 'round'
    if (brush && brushTransform) {
      context.save()
      context.translate(brushTransform.offsetX * canvas.width, brushTransform.offsetY * canvas.height * aspect)
      context.scale(canvas.width / brushTransform.scale, (canvas.height * aspect) / brushTransform.scale)
      if (inkGradient?.enabled) context.fillStyle = canvasGradient(context, gradientPaint(inkGradient, brush.box))
      for (const stroke of brush.strokes) {
        context.beginPath()
        appendCapsules(
          context,
          stroke.samples.map((point) => ({ ...point, radius: point.radius * penWidth }))
        )
        context.fill()
      }
      context.restore()
    }
    const width = 2 * TRACE_BASE_RADIUS * BOARD_WIDTH * penWidth
    const drawPoints = (points: readonly TracePoint[]) => {
      if (!points.length) return
      if (points.length === 1) {
        context.beginPath()
        context.arc(points[0].x * canvas.width, points[0].y * canvas.height, width / 2, 0, Math.PI * 2)
        context.fill()
        return
      }
      context.beginPath()
      context.moveTo(points[0].x * canvas.width, points[0].y * canvas.height)
      for (const point of points.slice(1)) {
        context.lineTo(point.x * canvas.width, point.y * canvas.height)
      }
      context.lineWidth = width
      context.stroke()
    }
    if (capture.current) drawPoints(capture.current.display)
  }, [aspect, brush, brushTransform, hasInk, inkColor, inkGradient, mode, penWidth, playhead, previewFinished, trace, strokes])

  const paintInkLatest = useRef(paintInk)
  paintInkLatest.current = paintInk
  const scheduleInk = () => {
    if (paintFrame.current) return
    paintFrame.current = requestAnimationFrame(() => {
      paintFrame.current = 0
      paintInkLatest.current()
    })
  }

  useLayoutEffect(() => {
    if (open) {
      paintGuide()
      paintInk()
    }
  }, [open, paintGuide, paintInk])

  useEffect(() => {
    if (mode !== 'preview' || !playing) return
    const started = performance.now() - playhead * 1000
    let request = 0
    const tick = (now: number) => {
      const next = Math.min(duration, (now - started) / 1000)
      setPlayhead(next)
      if (next >= duration) {
        setPlaying(false)
        setPreviewFinished(true)
        return
      }
      request = requestAnimationFrame(tick)
    }
    request = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(request)
  }, [duration, mode, playing, trace])

  const pointFrom = (event: PointerEvent): TracePoint => {
    const rect = inkCanvas.current!.getBoundingClientRect()
    const stamp = event.timeStamp > performance.now() + 100000 ? performance.now() : event.timeStamp
    const time = Math.max(lastSampleTime.current, bounded(stamp - origin.current, 0, 86400000))
    lastSampleTime.current = time
    const point: TracePoint = {
      x: bounded((event.clientX - rect.left) / rect.width),
      y: bounded((event.clientY - rect.top) / rect.height),
      t: time,
    }
    if (event.pointerType === 'pen' && Number.isFinite(event.pressure) && event.pressure > 0) {
      point.pressure = bounded(event.pressure)
    }
    return point
  }

  const addPoints = (event: PointerEvent) => {
    const current = capture.current
    if (!current) return
    const events = event.getCoalescedEvents?.() ?? []
    const samples = events.length ? events : [event]
    for (const sample of samples) {
      if (pointCount + current.points.length >= MAX_POINTS) {
        setError('笔迹采样已达上限，请完成并应用这份签名。')
        break
      }
      const point = pointFrom(sample)
      const last = current.points.at(-1)
      point.t = Math.max(last?.t ?? 0, point.t)
      current.points.push(point)
      const before = current.display.at(-1)
      if (!before) {
        current.display.push({ ...point })
        continue
      }
      const distance = Math.hypot(point.x - before.x, (point.y - before.y) / aspect)
      const blend = distance > 0.008 ? 0.85 : 0.65
      current.display.push({
        ...point,
        x: before.x + (point.x - before.x) * blend,
        y: before.y + (point.y - before.y) * blend,
      })
    }
    scheduleInk()
  }

  const down = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (mode === 'preview' || !event.isPrimary || event.button !== 0 || capture.current || imageDrag.current) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const point = pointFrom(event.nativeEvent)
    if (mode === 'adjust') {
      if (guide) imageDrag.current = { id: event.pointerId, x: point.x, y: point.y, offset: guideOffset }
      return
    }
    if (strokes.length >= MAX_STROKES) {
      setError('描写次数已达上限，请撤销部分笔迹或先完成应用。')
      return
    }
    if (pointCount >= MAX_POINTS) {
      setError('笔迹采样已达上限，请完成并应用这份签名。')
      return
    }
    setError('')
    const kind = event.pointerType === 'pen' ? 'pen' : event.pointerType === 'touch' ? 'touch' : 'mouse'
    capture.current = { id: event.pointerId, kind, points: [point], display: [{ ...point }] }
    scheduleInk()
  }

  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = imageDrag.current
    if (drag && drag.id === event.pointerId) {
      event.preventDefault()
      const point = pointFrom(event.nativeEvent)
      setGuideOffset({
        x: bounded(drag.offset.x + point.x - drag.x, -1.5, 1.5),
        y: bounded(drag.offset.y + point.y - drag.y, -1.5, 1.5),
      })
      return
    }
    if (capture.current?.id !== event.pointerId) return
    event.preventDefault()
    addPoints(event.nativeEvent)
  }

  const finish = (event: ReactPointerEvent<HTMLCanvasElement>, cancelled = false) => {
    const current = capture.current
    if (current?.id === event.pointerId) {
      if (!cancelled) {
        addPoints(event.nativeEvent)
        const stroke: TraceStroke = { points: current.points, join: false, pointerType: current.kind }
        setStrokes((previous) => appendTraceStroke(previous, stroke, aspect))
        clearedBackup.current = null
      }
      capture.current = null
      scheduleInk()
    }
    if (imageDrag.current?.id === event.pointerId) imageDrag.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const chooseImage = async (file?: File) => {
    if (!file) return
    if (file.size > 16 * 1024 * 1024) {
      setError('参考图请控制在 16 MB 以内。')
      return
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) && !/^.+\.(png|jpe?g|webp)$/i.test(file.name)) {
      setError('请选择 PNG、JPEG 或 WebP 图片。')
      return
    }
    const generation = ++uploadGeneration.current
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.src = url
    try {
      await image.decode()
      if (generation !== uploadGeneration.current) {
        URL.revokeObjectURL(url)
        return
      }
      if (image.naturalWidth * image.naturalHeight > 36000000) {
        throw new Error('参考图尺寸过大，请先缩小图片。')
      }
      releaseGuide()
      const next = { image, url, name: file.name }
      guideRef.current = next
      setGuide(next)
      setGuideZoom(1)
      setGuideOffset({ x: 0, y: 0 })
      setGuideOpacity(0.3)
      setShowGuide(true)
      setMode('adjust')
      setPlaying(false)
      setError('')
    } catch (reason) {
      URL.revokeObjectURL(url)
      if (generation === uploadGeneration.current) {
        setError(
          reason instanceof Error && reason.message.startsWith('参考图')
            ? reason.message
            : '这张图片无法打开，请换一张图片。'
        )
      }
    } finally {
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const changeMode = (next: Mode) => {
    cancelGesture()
    setPlaying(false)
    setMode(next)
  }

  const preview = () => {
    if (!hasInk) return
    setMode('preview')
    setPlayhead(0)
    setPreviewFinished(false)
    setPlaying(true)
  }

  const undo = () => {
    changeMode('draw')
    if (strokes.length) setStrokes((current) => current.slice(0, -1))
    else if (clearedBackup.current) {
      setStrokes(clearedBackup.current)
      clearedBackup.current = null
    }
  }

  const clear = () => {
    if (!strokes.length) return
    clearedBackup.current = strokes
    setStrokes([])
    changeMode('draw')
    setError('')
  }

  if (!open) return null

  return (
    <div
      data-modal-open="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-5xl h-[min(88vh,740px)] rounded-2xl bg-white dark:bg-[#111115] border border-neutral-200 dark:border-white/[0.1] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-neutral-200/80 dark:border-white/[0.08]">
          <div>
            <h2 id={`${id}-title`} className="text-[14px] font-semibold text-neutral-900 dark:text-white">
              描图签名
            </h2>
            <p className="text-[11.5px] text-neutral-500 dark:text-neutral-400">
              沿着参考图描写，或直接在画布上自由手写自己的笔迹。
            </p>
          </div>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            aria-label="关闭描图签名"
            onPress={onClose}
            className="w-8 h-8 rounded-lg"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left Controls */}
          <aside className="w-full md:w-72 shrink-0 border-b md:border-b-0 md:border-r border-neutral-200/80 dark:border-white/[0.08] overflow-y-auto p-3.5 space-y-4">
            {/* Step Help */}
            <div className="rounded-xl p-2.5 bg-neutral-100/80 dark:bg-white/[0.03] border border-neutral-200/70 dark:border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-neutral-800 dark:text-neutral-200">
                  描图引导
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (helpExpanded) rememberHelp()
                    setHelpExpanded((v) => !v)
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-[#0891B2] dark:text-[#22D3EE]"
                >
                  {helpExpanded ? '收起' : '查看步骤'}
                  {helpExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>
              {helpExpanded && (
                <div className="space-y-1.5 text-[11px]">
                  {[
                    { title: '1. 上传或调整底图', done: !!guide || hasInk || mode === 'draw' },
                    { title: '2. 沿图描写 / 自由签名', done: hasInk },
                    { title: '3. 预览并应用', done: false },
                  ].map((step, idx) => (
                    <div
                      key={step.title}
                      className={`flex items-center gap-1.5 ${
                        helpStep === idx
                          ? 'text-[#0891B2] dark:text-[#22D3EE] font-medium'
                          : step.done
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      {step.done && helpStep !== idx ? (
                        <Check className="w-3 h-3 shrink-0" />
                      ) : (
                        <span className="w-3 h-3 text-center font-mono text-[10px] shrink-0">{idx + 1}</span>
                      )}
                      <span>{step.title}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Reference Image */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-neutral-800 dark:text-neutral-200">参考底图</span>
                {guide && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() => setShowGuide((v) => !v)}
                    className="h-6 px-2 text-[11px]"
                  >
                    {showGuide ? <Eye className="w-3 h-3 mr-1" /> : <EyeOff className="w-3 h-3 mr-1" />}
                    {showGuide ? '显示中' : '已隐藏'}
                  </Button>
                )}
              </div>

              <Button
                size="sm"
                variant="outline"
                onPress={() => fileInput.current?.click()}
                className="w-full h-8 rounded-lg text-[12px]"
              >
                <Upload className="w-3.5 h-3.5 mr-1.5" />
                {guide ? '更换参考图' : '上传参考图'}
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  void chooseImage(e.currentTarget.files?.[0])
                }}
              />
              {guide && (
                <p className="text-[11px] text-neutral-500 truncate" title={guide.name}>
                  {guide.name}
                </p>
              )}

              <Tabs.Root
                selectedKey={mode === 'preview' ? 'draw' : mode}
                onSelectionChange={(key) => {
                  if (key === 'adjust' || key === 'draw') changeMode(key)
                }}
              >
                <Tabs.List className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-neutral-200/70 dark:bg-white/[0.05]">
                  <Tabs.Tab
                    id="adjust"
                    className="relative z-10 h-7 rounded-md text-[11.5px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950"
                  >
                    <span className="relative z-10">调整底图</span>
                    <Tabs.Indicator className="rounded-md bg-[#0891B2] dark:bg-[#22D3EE]" />
                  </Tabs.Tab>
                  <Tabs.Tab
                    id="draw"
                    className="relative z-10 h-7 rounded-md text-[11.5px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950"
                  >
                    <span className="relative z-10">{strokes.length ? '继续描写' : '开始描写'}</span>
                    <Tabs.Indicator className="rounded-md bg-[#0891B2] dark:bg-[#22D3EE]" />
                  </Tabs.Tab>
                </Tabs.List>
              </Tabs.Root>

              {guide && mode === 'adjust' && (
                <div className="space-y-2 pt-1">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-neutral-500">
                      <span>底图缩放</span>
                      <span className="font-mono">{guideZoom.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={3}
                      step={0.05}
                      value={guideZoom}
                      onChange={(e) => setGuideZoom(Number(e.target.value))}
                      className="w-full accent-[#0891B2] dark:accent-[#22D3EE] h-1.5"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-neutral-500">
                      <span>底图透明度</span>
                      <span className="font-mono">{Math.round(guideOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(guideOpacity * 100)}
                      onChange={(e) => setGuideOpacity(Number(e.target.value) / 100)}
                      className="w-full accent-[#0891B2] dark:accent-[#22D3EE] h-1.5"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Auto Beautify */}
            <div className="space-y-2 pt-2 border-t border-neutral-200/70 dark:border-white/[0.06]">
              <span className="text-[12px] font-semibold text-neutral-800 dark:text-neutral-200">
                自动美化
              </span>
              <Tabs.Root
                selectedKey={strength}
                onSelectionChange={(key) => {
                  if (key) {
                    setStrength(key as TraceStrength)
                    setPlaying(false)
                  }
                }}
              >
                <Tabs.List className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-neutral-200/70 dark:bg-white/[0.05]">
                  {(['light', 'standard', 'strong'] as const).map((val) => (
                    <Tabs.Tab
                      key={val}
                      id={val}
                      className="relative z-10 h-6 rounded-md text-[11px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950"
                    >
                      <span className="relative z-10">{strengthLabels[val]}</span>
                      <Tabs.Indicator className="rounded-md bg-[#0891B2] dark:bg-[#22D3EE]" />
                    </Tabs.Tab>
                  ))}
                </Tabs.List>
              </Tabs.Root>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                松手后自动圆润笔迹线路，保留字形与粗细。
              </p>
            </div>

            {/* History Actions */}
            <div className="space-y-2 pt-2 border-t border-neutral-200/70 dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  isDisabled={!strokes.length && !clearedBackup.current}
                  onPress={undo}
                  className="flex-1 h-7 rounded-lg text-[11.5px]"
                >
                  <RotateCcw className="w-3 h-3 mr-1" />
                  撤销
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  isDisabled={!strokes.length}
                  onPress={clear}
                  className="flex-1 h-7 rounded-lg text-[11.5px] text-rose-500"
                >
                  <Trash2 className="w-3 h-3 mr-1" />
                  清空
                </Button>
              </div>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                已记录 {strokes.length} 次描写 · {beauty.length} 段笔迹
              </p>
            </div>
          </aside>

          {/* Right Drawing Board */}
          <div className="flex-1 min-h-0 flex flex-col bg-neutral-100/70 dark:bg-black/30 p-3.5 gap-2.5">
            <div className="flex items-center justify-between text-[12px]">
              <div className="flex items-center gap-2">
                <Chip size="sm" variant="soft" color="accent" className="h-5 px-2 text-[11px]">
                  {mode === 'adjust' ? '定位参考图' : mode === 'preview' ? '成品预览' : '沿图描写'}
                </Chip>
                <span className="text-neutral-500 dark:text-neutral-400 text-[11.5px]">
                  {mode === 'adjust'
                    ? '拖动底图调整位置'
                    : mode === 'preview'
                      ? '仅显示签名笔迹，参考图已隐藏'
                      : '按住鼠标或触控笔书写，松开后可续描'}
                </span>
              </div>
            </div>

            <div ref={stage} className="flex-1 min-h-0 flex items-center justify-center">
              <div
                className={`relative rounded-xl overflow-hidden shadow-md border border-black/10 dark:border-white/10 ${
                  mode === 'draw' ? 'cursor-crosshair' : mode === 'adjust' && guide ? 'cursor-grab' : ''
                }`}
                style={{ width: displayWidth, height: displayHeight, backgroundColor: paper }}
              >
                <canvas
                  ref={guideCanvas}
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                />
                <canvas
                  ref={inkCanvas}
                  role="img"
                  aria-label="描摹画布"
                  onPointerDown={down}
                  onPointerMove={move}
                  onPointerUp={(e) => finish(e)}
                  onPointerCancel={(e) => finish(e, true)}
                  onLostPointerCapture={(e) => {
                    if (capture.current?.id === e.pointerId) {
                      capture.current = null
                      scheduleInk()
                    }
                    if (imageDrag.current?.id === e.pointerId) imageDrag.current = null
                  }}
                  className="absolute inset-0 w-full h-full touch-none"
                />
                {!hasInk && !guide && (
                  <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center gap-1.5 text-neutral-400">
                    <PenTool className="w-7 h-7 opacity-60" />
                    <span className="text-[13px] font-medium">上传参考图后开始描写</span>
                    <span className="text-[11px] opacity-75">也可切换到“开始描写”直接在画布上自由签名</span>
                  </div>
                )}
              </div>
            </div>

            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
              {error ? (
                <Alert status="danger" className="py-1.5 px-3 text-[11.5px]">
                  {error}
                </Alert>
              ) : (
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  参考图仅辅助描写，不会进入最终导出的成品或配置文件。
                </span>
              )}

              {mode === 'preview' && (
                <div className="flex items-center gap-2 ml-auto">
                  <Button
                    size="sm"
                    variant="outline"
                    onPress={() => {
                      if (previewFinished) {
                        setPlayhead(0)
                        setPreviewFinished(false)
                      }
                      setPlaying((v) => !v)
                    }}
                    className="h-7 px-2.5 text-[11.5px]"
                  >
                    {playing ? '暂停' : previewFinished ? '重播' : '播放'}
                  </Button>
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={1 / 30}
                    value={playhead}
                    onChange={(e) => {
                      setPlaying(false)
                      setPreviewFinished(false)
                      setPlayhead(Number(e.target.value))
                    }}
                    className="w-28 accent-[#0891B2] dark:accent-[#22D3EE]"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onPress={() => changeMode('draw')}
                    className="h-7 px-2.5 text-[11.5px]"
                  >
                    返回描写
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-between px-4 py-3 border-t border-neutral-200/80 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.02]">
          <span className="text-[12px] text-neutral-500 dark:text-neutral-400">
            一笔签名 · {strengthLabels[strength]}美化
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              isDisabled={!hasInk}
              onPress={preview}
              className="h-8 px-3 rounded-lg text-[12px]"
            >
              <Play className="w-3.5 h-3.5 mr-1.5" />
              预览动画
            </Button>
            <Button
              size="sm"
              variant="primary"
              isDisabled={!hasInk}
              onPress={() => {
                setPlaying(false)
                setHelpExpanded(false)
                rememberHelp()
                onApply(structuredClone(trace))
              }}
              className="h-8 px-3.5 rounded-lg text-[12px] font-medium"
            >
              完成并应用
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
