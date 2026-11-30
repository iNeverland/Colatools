import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Card, Chip, Input, Tabs, Tooltip } from '@heroui/react'
import {
  Ban,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  Frame,
  Music,
  PenTool,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import {
  canvasSize,
  clamp,
  defaultWebConfig,
  loadConfig,
  saveConfig,
  validateConfig,
  type PersonConfig,
  type WebConfig,
} from '../../signature/engine/model'
import { prepareScene, renderScene, type PreparedScene } from '../../signature/engine/renderer'
import { gradientCss } from '../../signature/engine/gradient'
import type { TraceData } from '../../signature/engine/tracing'
import { useEditorHistory } from '../../signature/engine/useEditorHistory'
import {
  categoryForDecoration,
  decorationCatalog,
  decorationCategories,
  isDecorationId,
  type DecorationCategory,
} from '../../signature/engine/decoration-catalog'
import {
  introPresets,
  outroPresets,
  resolveMotionSelection,
  type IntroPreset,
  type OutroPreset,
} from '../../signature/engine/animation-catalog'
import { PaintField } from '../../signature/components/PaintField'
import { AnimationPicker } from '../../signature/components/AnimationPicker'
import { DecorationThumbnail } from '../../signature/components/DecorationThumbnail'
import { PreviewStage, type AnimationPreviewRequest } from '../../signature/components/PreviewStage'
import { TraceEditorModal } from '../../signature/components/TraceEditorModal'
import { ExportModal, type ExportJob, type OutputFormat } from '../../signature/components/ExportModal'

type InspectorTab = 'signature' | 'decoration' | 'animation' | 'canvas'
type EditorDesign = { config: WebConfig; audio: File | null; projectName: string }

const PROJECT_NAME_KEY = 'tyx-signature.project-name.v1'
const IDLE_JOB: ExportJob = { status: 'idle', progress: 0, stage: '' }

function directFontConfig(config: WebConfig): WebConfig {
  const next = structuredClone(config)
  next.people.forEach((person) => {
    person.scheme = 'classic'
    person.font.family = 'tyx-brush'
    person.font.size = 240
  })
  return next
}

interface RangeRowProps {
  title: string
  value: number
  min: number
  max: number
  step: number
  suffix?: string
  displayDecimals?: number
  onChange: (value: number) => void
}

const RangeRow: React.FC<RangeRowProps> = ({
  title,
  value,
  min,
  max,
  step,
  suffix = '',
  displayDecimals,
  onChange,
}) => {
  const formatted =
    displayDecimals !== undefined
      ? value.toFixed(displayDecimals)
      : step < 1
        ? value.toFixed(2).replace(/\.?0+$/, '')
        : String(Math.round(value))

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11.5px]">
        <span className="text-neutral-700 dark:text-neutral-300">{title}</span>
        <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
          {formatted}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#0891B2] dark:accent-[#22D3EE] h-1.5 cursor-pointer"
      />
    </div>
  )
}

const CollapsibleSection: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-xl border border-neutral-200/80 dark:border-white/[0.06] bg-neutral-50/70 dark:bg-white/[0.02] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-2.5 py-2 text-[11.5px] font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100/70 dark:hover:bg-white/[0.03] transition-colors"
      >
        <span>{title}</span>
        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <div className="px-2.5 pb-2.5 pt-1 space-y-2.5 border-t border-neutral-200/60 dark:border-white/[0.05]">
          {children}
        </div>
      )}
    </div>
  )
}

interface SignatureGeneratorToolProps {
  compact?: boolean
  embedded?: boolean
}

export const SignatureGeneratorTool: React.FC<SignatureGeneratorToolProps> = ({
  compact = false,
  embedded = false,
}) => {
  const [initial] = useState(() => {
    try {
      const loaded = loadConfig(window.localStorage)
      return { ...loaded, config: directFontConfig(loaded.config) }
    } catch {
      return {
        config: defaultWebConfig(),
        warning: '浏览器暂时无法保存配置，你仍可设计并下载作品。',
      }
    }
  })

  const [initialProjectName] = useState(() => {
    try {
      return window.localStorage.getItem(PROJECT_NAME_KEY)?.slice(0, 80) || '我的动态签名'
    } catch {
      return '我的动态签名'
    }
  })

  const {
    value: design,
    update: updateDesign,
    undo,
    redo,
    canUndo,
    canRedo,
    beginGesture,
    endGesture,
  } = useEditorHistory<EditorDesign>({
    config: initial.config,
    audio: null,
    projectName: initialProjectName,
  })

  const { config, audio: audioFile, projectName } = design
  const setConfig = (action: React.SetStateAction<WebConfig>) =>
    updateDesign((current) => ({
      ...current,
      config: typeof action === 'function' ? action(current.config) : action,
    }))
  const setAudioFile = (audio: File | null) =>
    updateDesign((current) => (current.audio === audio ? current : { ...current, audio }))

  const [selected, setSelected] = useState<0 | 1>(0)
  const [tab, setTab] = useState<InspectorTab>('signature')
  const [format, setFormat] = useState<OutputFormat>(initial.config.canvas.transparent ? 'gif' : 'mp4')
  const [decorationCategory, setDecorationCategory] = useState<DecorationCategory>(
    () => categoryForDecoration(initial.config.people[0].decoration.id) ?? 'pets'
  )
  const [exportOpen, setExportOpen] = useState(false)
  const [traceTarget, setTraceTarget] = useState<0 | 1 | null>(null)
  const [notice, setNotice] = useState(initial.warning ?? '')
  const [saved, setSaved] = useState('已保存')
  const [audioUrl, setAudioUrl] = useState<string>()
  const [audioDuration, setAudioDuration] = useState(0)
  const [job, setJob] = useState<ExportJob>(IDLE_JOB)
  const [pauseToken, setPauseToken] = useState(0)
  const [completeToken, setCompleteToken] = useState(0)
  const [motionPreview, setMotionPreview] = useState<AnimationPreviewRequest>()

  const motionPreviewSerial = useRef(0)
  const audition = useRef<HTMLAudioElement>(null)
  const abort = useRef<AbortController | null>(null)
  const lastUrl = useRef<string | undefined>(undefined)
  const lastGood = useRef<PreparedScene | null>(null)

  const prepared = useMemo(() => {
    try {
      return { scene: prepareScene(validateConfig(config)), error: '' }
    } catch (error) {
      return {
        scene: null,
        error: error instanceof Error ? error.message : '暂时无法绘制，请检查参数',
      }
    }
  }, [config])

  if (prepared.scene) lastGood.current = prepared.scene
  const scene = prepared.scene ?? lastGood.current
  const person = config.people[selected]
  const motionSelection = resolveMotionSelection(config.animation)
  const busy = job.status === 'checking' || job.status === 'working'

  const openPanel = (panel: InspectorTab) => setTab(panel)

  const travel = (direction: 'undo' | 'redo') => {
    if (busy) return
    ;(direction === 'undo' ? undo : redo)()
    setPauseToken((v) => v + 1)
    setCompleteToken((v) => v + 1)
  }

  const update = (fn: (next: WebConfig) => void) =>
    setConfig((current) => {
      const next = structuredClone(current)
      fn(next)
      return next
    })

  const changePerson = (fn: (next: PersonConfig) => void) =>
    update((next) => fn(next.people[selected]))

  const changeMotion = (patch: { intro?: IntroPreset; outro?: OutroPreset }) =>
    update((next) => {
      const selection = { ...resolveMotionSelection(next.animation), ...patch }
      next.animation = {
        ...next.animation,
        ...selection,
        introOutroEnabled: selection.intro !== 'none' || selection.outro !== 'none',
      }
    })

  const previewMotion = (phase: AnimationPreviewRequest['phase'], none: boolean) => {
    if (prepared.error) {
      setMotionPreview(undefined)
      setPauseToken((v) => v + 1)
      return
    }
    if (none) {
      setMotionPreview(undefined)
      setCompleteToken((v) => v + 1)
      return
    }
    setMotionPreview({ token: ++motionPreviewSerial.current, phase })
  }

  const chooseIntro = (intro: IntroPreset) => {
    if (busy) return
    if (motionSelection.intro !== intro) changeMotion({ intro })
    previewMotion('intro', intro === 'none')
  }

  const chooseOutro = (outro: OutroPreset) => {
    if (busy) return
    if (motionSelection.outro !== outro) changeMotion({ outro })
    previewMotion('outro', outro === 'none')
  }

  useEffect(() => {
    if (tab !== 'animation') setMotionPreview(undefined)
  }, [tab])

  const renderTracePreview = useMemo(() => {
    let previous: TraceData | undefined
    let previewScene: PreparedScene | undefined
    return (canvas: HTMLCanvasElement, trace: TraceData, time: number, complete: boolean) => {
      if (previous !== trace || !previewScene) {
        const snapshot = structuredClone(config)
        const target = traceTarget ?? selected
        snapshot.mode = 'single'
        snapshot.canvas.aspect = 'landscape'
        snapshot.people[0] = structuredClone(snapshot.people[target])
        snapshot.people[0].signatureSource = 'trace'
        snapshot.people[0].trace = trace
        snapshot.people[0].position = { x: 0, y: 0, scale: 1, rotation: 0 }
        previewScene = prepareScene(validateConfig(snapshot))
        previous = trace
      }
      renderScene(canvas, previewScene, time, complete)
    }
  }, [config, selected, traceTarget])

  const openTrace = () => {
    setPauseToken((v) => v + 1)
    audition.current?.pause()
    setTraceTarget(selected)
  }

  useEffect(() => {
    if (config.mode === 'single') setSelected(0)
  }, [config.mode])

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        busy ||
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        !(event.ctrlKey || event.metaKey) ||
        document.querySelector('dialog[open],[data-modal-open="true"]')
      ) {
        return
      }
      if (
        event.target instanceof Element &&
        event.target.closest('input,textarea,select,[contenteditable="true"],[data-editor-shortcuts="off"]')
      ) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === 'z') {
        event.preventDefault()
        ;(event.shiftKey ? redo : undo)()
      } else if (key === 'y' && !event.shiftKey) {
        event.preventDefault()
        redo()
      } else {
        return
      }
      setPauseToken((v) => v + 1)
      setCompleteToken((v) => v + 1)
    }
    window.addEventListener('keydown', shortcut)
    window.addEventListener('blur', endGesture)
    return () => {
      window.removeEventListener('keydown', shortcut)
      window.removeEventListener('blur', endGesture)
    }
  }, [busy, undo, redo, endGesture])

  useEffect(() => {
    const category = categoryForDecoration(person.decoration.id)
    setDecorationCategory((current) =>
      category ?? (decorationCategories.some((item) => item.id === current) ? current : 'pets')
    )
  }, [selected, person.decoration.id])

  useEffect(() => {
    if (config.people.every((next) => isDecorationId(next.decoration.id))) return
    setConfig((current) => {
      const next = structuredClone(current)
      next.people.forEach((p) => {
        if (!isDecorationId(p.decoration.id)) p.decoration.id = 'none'
      })
      return next
    })
  }, [config.people[0].decoration.id, config.people[1].decoration.id])

  useEffect(() => {
    if (config.canvas.transparent) setFormat('gif')
  }, [config.canvas.transparent])

  useEffect(() => {
    if (prepared.error) {
      setSaved('修改尚未保存')
      return
    }
    setSaved('正在保存…')
    const timer = setTimeout(() => {
      try {
        saveConfig(window.localStorage, config)
        window.localStorage.setItem(PROJECT_NAME_KEY, projectName)
        setSaved('已保存')
      } catch {
        setSaved('本地保存不可用')
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [config, projectName, prepared.error])

  useEffect(() => {
    if (!audioFile) {
      setAudioUrl(undefined)
      setAudioDuration(0)
      return
    }
    const url = URL.createObjectURL(audioFile)
    setAudioUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [audioFile])

  useEffect(() => {
    if (lastUrl.current) {
      URL.revokeObjectURL(lastUrl.current)
      lastUrl.current = undefined
    }
    setJob((current) => (current.status === 'done' ? IDLE_JOB : current))
  }, [config, audioFile, format])

  useEffect(() => {
    return () => {
      abort.current?.abort()
      if (lastUrl.current) URL.revokeObjectURL(lastUrl.current)
    }
  }, [])

  const reset = () => {
    updateDesign((current) => ({ ...current, config: defaultWebConfig(), audio: null }))
    setSelected(0)
    setNotice('已恢复初始设计，可用顶部撤销返回。')
  }

  const chooseAudio = (file?: File) => {
    if (!file || busy) return
    if (file.size > 200 * 1024 * 1024) {
      setNotice('这段音频超过 200 MB，请选择较短的音频片段。')
      return
    }
    setAudioDuration(0)
    updateDesign((current) => ({
      ...current,
      audio: file,
      config: { ...current.config, audio: { ...current.config.audio, start: 0 } },
    }))
  }

  const generate = async () => {
    if (busy || prepared.error) return
    const outputFormat: OutputFormat = config.canvas.transparent ? 'gif' : format
    setPauseToken((v) => v + 1)
    audition.current?.pause()
    setJob({
      status: 'checking',
      progress: 0,
      stage: outputFormat === 'gif' ? '正在准备 GIF…' : '正在检查当前浏览器…',
    })
    const controller = new AbortController()
    abort.current = controller

    try {
      const snapshot = validateConfig(structuredClone(config))
      const onProgress = (progress: number, stage: string) =>
        setJob({ status: 'working', progress: clamp(progress, 0, 1), stage })

      let blob: Blob
      if (outputFormat === 'gif') {
        const { exportGif } = await import('../../signature/engine/gif-export')
        if (controller.signal.aborted) throw new DOMException('已取消', 'AbortError')
        blob = await exportGif(snapshot, { signal: controller.signal, onProgress })
      } else {
        const { checkExportSupport, exportVideo } = await import('../../signature/engine/export')
        const support = await checkExportSupport(snapshot, audioFile)
        if (controller.signal.aborted) throw new DOMException('已取消', 'AbortError')
        if (!support.supported) {
          throw new Error(support.reason ?? '当前浏览器无法导出 MP4，请换系统浏览器或电脑重试。')
        }
        setJob({ status: 'working', progress: 0, stage: '准备绘制…' })
        blob = await exportVideo(snapshot, { audioFile, signal: controller.signal, onProgress })
      }

      if (controller.signal.aborted) throw new DOMException('已取消', 'AbortError')
      if (lastUrl.current) URL.revokeObjectURL(lastUrl.current)
      const url = URL.createObjectURL(blob)
      lastUrl.current = url
      const names = snapshot.people
        .slice(0, snapshot.mode === 'couple' ? 2 : 1)
        .map((next) => next.name.replace(/[^a-z0-9-]/gi, ''))
        .filter(Boolean)
        .join('-')

      setJob({
        status: 'done',
        progress: 1,
        stage: outputFormat === 'gif' ? 'GIF 已生成，可以下载了。' : '视频已生成，可以下载了。',
        url,
        format: outputFormat,
        transparent: outputFormat === 'gif' && snapshot.canvas.transparent,
        fileName: `tyx-${names || 'signature'}-${snapshot.canvas.aspect}.${outputFormat}`,
      })
    } catch (error) {
      if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
        setJob({ status: 'cancelled', progress: 0, stage: '已取消，设计已保留。' })
      } else {
        setJob({
          status: 'error',
          progress: 0,
          stage: error instanceof Error ? error.message : '导出失败，请重试。',
        })
      }
    } finally {
      abort.current = null
    }
  }

  const ratio = canvasSize(config.canvas.aspect)
  const gifScale = 960 / Math.max(ratio.width, ratio.height)
  const outputSize =
    format === 'gif'
      ? { width: Math.round(ratio.width * gifScale), height: Math.round(ratio.height * gifScale) }
      : ratio

  const personPicker = config.mode === 'couple' && (
    <div className="flex items-center gap-1.5" role="group" aria-label="编辑哪一组签名">
      {([0, 1] as const).map((index) => {
        const active = selected === index
        return (
          <Button
            key={index}
            size="sm"
            variant={active ? 'primary' : 'outline'}
            onPress={() => setSelected(index)}
            className="flex-1 h-7 rounded-lg text-[11.5px]"
          >
            <span
              className="w-2.5 h-2.5 rounded-full mr-1.5 border border-black/15 shrink-0"
              style={{
                background: config.people[index].ink.gradient?.enabled
                  ? gradientCss(config.people[index].ink.gradient)
                  : config.people[index].ink.color,
              }}
            />
            {index === 0 ? '第一位' : '第二位'}
          </Button>
        )
      })}
    </div>
  )

  const content = (
    <div
      className="@container h-full min-h-0 flex flex-col overflow-hidden"
      onFocusCapture={(event) => {
        if (
          event.target instanceof HTMLElement &&
          event.target.matches('input:not([type="checkbox"]):not([type="file"]),textarea')
        ) {
          beginGesture()
        }
      }}
      onBlurCapture={endGesture}
      onPointerDownCapture={(event) => {
        if (
          event.target instanceof HTMLElement &&
          event.target.matches('input[type="range"],input[type="color"]')
        ) {
          beginGesture()
        }
      }}
      onInputCapture={(event) => {
        if (event.target instanceof HTMLElement && event.target.matches('input[type="color"]')) {
          beginGesture()
        }
      }}
      onPointerUpCapture={(event) => {
        if (event.target instanceof HTMLElement && event.target.matches('input[type="range"]')) {
          endGesture()
        }
      }}
      onPointerCancelCapture={endGesture}
    >
      {/* Top Toolbar */}
      <div
        className={`shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200/80 dark:border-white/[0.08] ${
          compact ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#0891B2]/10 dark:bg-[#22D3EE]/15 text-[#0891B2] dark:text-[#22D3EE] flex items-center justify-center shrink-0">
            <PenTool className="w-3.5 h-3.5" />
          </div>
          <Input
            aria-label="项目名称"
            value={projectName}
            maxLength={80}
            spellCheck={false}
            disabled={busy}
            onChange={(e) => updateDesign((c) => ({ ...c, projectName: e.target.value }))}
            onBlur={() => {
              if (!projectName.trim()) updateDesign((c) => ({ ...c, projectName: '未命名签名' }))
            }}
            className={`h-7 ${
              compact ? 'w-28 @[420px]:w-36' : 'w-32 @[460px]:w-44'
            } text-[12.5px] font-semibold bg-transparent hover:bg-neutral-100/70 dark:hover:bg-white/[0.05] rounded-lg px-2 border border-transparent focus:border-[#0891B2]/50`}
          />
          {!compact && (
            <Chip size="sm" variant="soft" className="hidden @[520px]:inline-flex h-5 px-2 text-[10.5px]">
              <span
                className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
                  prepared.error ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
              />
              {saved}
            </Chip>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Tooltip delay={300}>
            <Button
              isIconOnly
              size="sm"
              variant="outline"
              isDisabled={busy || !canUndo}
              aria-label="撤销"
              onPress={() => travel('undo')}
              className="w-7 h-7 rounded-lg"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </Button>
            <Tooltip.Content>撤销 (Ctrl/⌘ + Z)</Tooltip.Content>
          </Tooltip>

          <Tooltip delay={300}>
            <Button
              isIconOnly
              size="sm"
              variant="outline"
              isDisabled={busy || !canRedo}
              aria-label="重做"
              onPress={() => travel('redo')}
              className="w-7 h-7 rounded-lg"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </Button>
            <Tooltip.Content>重做 (Ctrl/⌘ + Shift + Z)</Tooltip.Content>
          </Tooltip>

          <Tooltip delay={300}>
            <Button
              isIconOnly
              size="sm"
              variant="outline"
              isDisabled={busy}
              aria-label="重置设计"
              onPress={reset}
              className="w-7 h-7 rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </Button>
            <Tooltip.Content>重置设计</Tooltip.Content>
          </Tooltip>

          <Button
            size="sm"
            variant="primary"
            onPress={() => setExportOpen(true)}
            className="h-7 px-3 rounded-lg text-[11.5px] font-medium ml-0.5"
          >
            <Download className="w-3.5 h-3.5 mr-1" />
            {busy ? '正在导出' : '导出'}
          </Button>
        </div>
      </div>

      {/* Main Workspace — container-aware for 1-pane, 2-pane, and 4-pane layouts */}
      <div className="flex-1 min-h-0 flex flex-col @[640px]:flex-row overflow-hidden">
        {/* Inspector Panel (below preview in narrow 2-pane/4-pane, left side in wide panes) */}
        <aside
          className={`order-2 @[640px]:order-1 shrink-0 flex flex-col min-h-0 border-t @[640px]:border-t-0 @[640px]:border-r border-neutral-200/80 dark:border-white/[0.08] ${
            compact
              ? 'h-[44%] @[640px]:h-auto @[640px]:w-[236px] @[820px]:w-[268px]'
              : 'h-[42%] @[640px]:h-auto @[640px]:w-[272px] @[880px]:w-[316px]'
          }`}
        >
          {/* Inspector Section Tabs */}
          <div
            className={`shrink-0 border-b border-neutral-200/60 dark:border-white/[0.06] ${
              compact ? 'px-2 pt-2 pb-1.5' : 'px-3 pt-2.5 pb-2'
            }`}
          >
            <Tabs.Root
              selectedKey={tab}
              onSelectionChange={(key) => {
                if (key) openPanel(key as InspectorTab)
              }}
            >
              <Tabs.List
                aria-label="编辑面板"
                className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-neutral-200/65 border border-neutral-200/90 dark:bg-white/[0.04] dark:border-white/[0.08]"
              >
                {[
                  { id: 'signature', label: '签名', icon: PenTool },
                  { id: 'decoration', label: '装饰', icon: Sparkles },
                  { id: 'animation', label: '动画', icon: Film },
                  { id: 'canvas', label: '画面', icon: Frame },
                ].map((item) => {
                  const IconComp = item.icon
                  return (
                    <Tabs.Tab
                      key={item.id}
                      id={item.id}
                      className="relative z-10 h-7 px-1 rounded-lg text-[11.5px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950 transition-colors flex items-center justify-center gap-1"
                    >
                      <IconComp className="relative z-10 w-3 h-3 shrink-0" />
                      <span className="relative z-10">{item.label}</span>
                      <Tabs.Indicator className="rounded-lg bg-[#0891B2] dark:bg-[#22D3EE]" />
                    </Tabs.Tab>
                  )
                })}
              </Tabs.List>
            </Tabs.Root>
          </div>

          {/* Inspector Scroll Area */}
          <fieldset
            disabled={busy}
            className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4 border-0 m-0"
          >
            {tab === 'signature' && (
              <>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[12.5px] font-semibold text-neutral-800 dark:text-neutral-200">
                      签名内容
                    </h3>
                    <Tabs.Root
                      selectedKey={config.mode}
                      onSelectionChange={(key) => {
                        if (!key) return
                        const mode = key as 'single' | 'couple'
                        update((next) => {
                          next.mode = mode
                        })
                        if (mode === 'single') setSelected(0)
                      }}
                    >
                      <Tabs.List className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-neutral-200/70 dark:bg-white/[0.05]">
                        <Tabs.Tab
                          id="single"
                          className="relative z-10 h-5 px-2 rounded-md text-[11px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950"
                        >
                          <span className="relative z-10">单人</span>
                          <Tabs.Indicator className="rounded-md bg-[#0891B2] dark:bg-[#22D3EE]" />
                        </Tabs.Tab>
                        <Tabs.Tab
                          id="couple"
                          className="relative z-10 h-5 px-2 rounded-md text-[11px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950"
                        >
                          <span className="relative z-10">双人</span>
                          <Tabs.Indicator className="rounded-md bg-[#0891B2] dark:bg-[#22D3EE]" />
                        </Tabs.Tab>
                      </Tabs.List>
                    </Tabs.Root>
                  </div>

                  <div className="space-y-2.5">
                    {([0, 1] as const)
                      .filter((index) => config.mode === 'couple' || index === 0)
                      .map((index) => {
                        const editingPerson = config.people[index]
                        const invalid =
                          editingPerson.signatureSource !== 'trace' &&
                          (!/[a-z]/i.test(editingPerson.name) ||
                            !/^[A-Za-z '\-]+$/.test(editingPerson.name))
                        const title = config.mode === 'couple' ? (index === 0 ? '第一位' : '第二位') : '姓名'
                        const active = selected === index
                        return (
                          <div
                            key={index}
                            onClick={() => setSelected(index)}
                            className={`rounded-xl p-2.5 border transition-colors space-y-1.5 ${
                              active
                                ? 'border-[#0891B2]/60 bg-[#0891B2]/[0.04] dark:border-[#22D3EE]/50 dark:bg-[#22D3EE]/[0.05]'
                                : 'border-neutral-200/80 dark:border-white/[0.06] bg-neutral-50/60 dark:bg-white/[0.02]'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11.5px]">
                              <label
                                htmlFor={`signature-name-${index}`}
                                className="font-medium text-neutral-700 dark:text-neutral-300"
                              >
                                {title}
                              </label>
                              <div className="flex items-center gap-1.5">
                                {active && config.mode === 'couple' && (
                                  <span className="text-[10.5px] text-[#0891B2] dark:text-[#22D3EE] font-medium">
                                    正在编辑
                                  </span>
                                )}
                                <span
                                  className="w-3 h-3 rounded-full border border-black/15"
                                  style={{
                                    background: editingPerson.ink.gradient?.enabled
                                      ? gradientCss(editingPerson.ink.gradient)
                                      : editingPerson.ink.color,
                                  }}
                                />
                              </div>
                            </div>
                            <Input
                              id={`signature-name-${index}`}
                              value={editingPerson.name}
                              maxLength={40}
                              placeholder={
                                editingPerson.signatureSource === 'trace'
                                  ? '称呼（可选）'
                                  : '英文名字或拼音'
                              }
                              spellCheck={false}
                              autoComplete="off"
                              onFocus={() => setSelected(index)}
                              onChange={(e) =>
                                update((next) => {
                                  next.people[index].name = e.target.value
                                })
                              }
                              className="h-8 w-full rounded-lg bg-white dark:bg-white/[0.05] border border-neutral-200/90 dark:border-white/[0.08] px-2.5 text-[12.5px]"
                            />
                            {invalid && (
                              <p className="text-[11px] text-rose-500">
                                请输入英文字母或拼音，可保留空格、撇号和连字符。
                              </p>
                            )}
                          </div>
                        )
                      })}
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-200/70 dark:border-white/[0.06] space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[12.5px] font-semibold text-neutral-800 dark:text-neutral-200">
                      签名样式
                    </h3>
                    <Chip size="sm" variant="soft" className="h-5 px-2 text-[10.5px]">
                      {config.mode === 'couple' ? (selected === 0 ? '第一位' : '第二位') : '单人签名'}
                    </Chip>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[11.5px] font-medium text-neutral-700 dark:text-neutral-300">
                      签名来源
                    </span>
                    <Tabs.Root
                      selectedKey={person.signatureSource}
                      onSelectionChange={(key) => {
                        if (key === 'typed') {
                          changePerson((next) => {
                            next.signatureSource = 'typed'
                          })
                        } else if (key === 'trace') {
                          if (person.trace?.strokes.length) {
                            changePerson((next) => {
                              next.signatureSource = 'trace'
                            })
                          } else {
                            openTrace()
                          }
                        }
                      }}
                    >
                      <Tabs.List className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-neutral-200/70 dark:bg-white/[0.05]">
                        <Tabs.Tab
                          id="typed"
                          className="relative z-10 h-7 rounded-md text-[11.5px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950"
                        >
                          <span className="relative z-10">英文字母</span>
                          <Tabs.Indicator className="rounded-md bg-[#0891B2] dark:bg-[#22D3EE]" />
                        </Tabs.Tab>
                        <Tabs.Tab
                          id="trace"
                          className="relative z-10 h-7 rounded-md text-[11.5px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950"
                        >
                          <span className="relative z-10">描图签名</span>
                          <Tabs.Indicator className="rounded-md bg-[#0891B2] dark:bg-[#22D3EE]" />
                        </Tabs.Tab>
                      </Tabs.List>
                    </Tabs.Root>

                    {person.signatureSource === 'trace' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onPress={openTrace}
                        className="w-full h-7 rounded-lg text-[11.5px] mt-1"
                      >
                        <PenTool className="w-3 h-3 mr-1.5" />
                        继续描摹 / 调整美化
                      </Button>
                    )}
                  </div>

                  <PaintField
                    title="签名颜色"
                    editingKey={selected}
                    value={person.ink.color}
                    gradient={person.ink.gradient}
                    onEditCommit={endGesture}
                    onChange={(value) =>
                      changePerson((next) => {
                        next.ink.color = value
                        next.glow.color = value
                      })
                    }
                    onGradientChange={(gradient) =>
                      changePerson((next) => {
                        next.ink.gradient = gradient
                      })
                    }
                  />

                  <div className="space-y-3" key={`signature-style-${selected}`}>
                    <RangeRow
                      title="签名大小"
                      value={person.position.scale}
                      min={0.45}
                      max={3}
                      step={0.05}
                      suffix="×"
                      onChange={(value) =>
                        changePerson((next) => {
                          next.position.scale = value
                        })
                      }
                    />
                    <RangeRow
                      title="笔迹粗细"
                      value={person.font.penWidth}
                      min={0.5}
                      max={2}
                      step={0.05}
                      suffix="×"
                      onChange={(value) =>
                        changePerson((next) => {
                          next.font.penWidth = value
                        })
                      }
                    />
                    <CollapsibleSection title="签名位置">
                      <RangeRow
                        title="水平位置"
                        value={person.position.x * 100}
                        min={-45}
                        max={45}
                        step={0.5}
                        suffix="%"
                        displayDecimals={1}
                        onChange={(value) =>
                          changePerson((next) => {
                            next.position.x = value / 100
                          })
                        }
                      />
                      <RangeRow
                        title="垂直位置"
                        value={person.position.y * 100}
                        min={-45}
                        max={45}
                        step={0.5}
                        suffix="%"
                        displayDecimals={1}
                        onChange={(value) =>
                          changePerson((next) => {
                            next.position.y = value / 100
                          })
                        }
                      />
                    </CollapsibleSection>
                  </div>
                </div>
              </>
            )}

            {tab === 'decoration' && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-[12.5px] font-semibold text-neutral-800 dark:text-neutral-200">
                    装饰设置
                  </h3>
                  <Button
                    size="sm"
                    variant={person.decoration.id === 'none' ? 'primary' : 'outline'}
                    onPress={() =>
                      changePerson((next) => {
                        next.decoration.id = 'none'
                      })
                    }
                    className="h-6 px-2 rounded-md text-[11px]"
                  >
                    <Ban className="w-3 h-3 mr-1" />
                    无装饰
                  </Button>
                </div>

                {personPicker}

                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  当前：{decorationCatalog.find((item) => item.id === person.decoration.id)?.label ?? '无装饰'}
                </div>

                {person.decoration.id !== 'none' && (
                  <div className="space-y-2.5">
                    <RangeRow
                      key={`decoration-scale-${selected}`}
                      title="装饰大小"
                      value={person.decoration.scale}
                      min={0.5}
                      max={1.5}
                      step={0.05}
                      suffix="×"
                      onChange={(value) =>
                        changePerson((next) => {
                          next.decoration.scale = value
                        })
                      }
                    />
                    <CollapsibleSection title="装饰位置">
                      <RangeRow
                        title="水平位置"
                        value={person.decoration.offsetX * 100}
                        min={-45}
                        max={45}
                        step={0.5}
                        suffix="%"
                        displayDecimals={1}
                        onChange={(value) =>
                          changePerson((next) => {
                            next.decoration.offsetX = value / 100
                          })
                        }
                      />
                      <RangeRow
                        title="垂直位置"
                        value={person.decoration.offsetY * 100}
                        min={-45}
                        max={45}
                        step={0.5}
                        suffix="%"
                        displayDecimals={1}
                        onChange={(value) =>
                          changePerson((next) => {
                            next.decoration.offsetY = value / 100
                          })
                        }
                      />
                    </CollapsibleSection>
                  </div>
                )}

                <div className="flex flex-wrap gap-1" role="group" aria-label="装饰分类">
                  {decorationCategories.map((category) => {
                    const active = decorationCategory === category.id
                    return (
                      <button
                        key={category.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDecorationCategory(category.id)}
                        className={`h-6 px-2 rounded-md text-[11px] font-medium border transition-colors ${
                          active
                            ? 'bg-[#0891B2] text-white border-[#0891B2] dark:bg-[#22D3EE] dark:text-neutral-950 dark:border-[#22D3EE]'
                            : 'bg-neutral-100/80 dark:bg-white/[0.04] border-neutral-200/80 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300'
                        }`}
                      >
                        {category.label}
                      </button>
                    )
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2" role="group" aria-label="装饰图案">
                  {decorationCatalog
                    .filter((item) => item.category === decorationCategory)
                    .map((item) => {
                      const active = person.decoration.id === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            changePerson((next) => {
                              next.decoration.id = item.id
                            })
                          }
                          className={`flex flex-col items-center gap-1 p-1.5 rounded-xl border transition-all ${
                            active
                              ? 'border-[#0891B2] bg-[#0891B2]/[0.06] dark:border-[#22D3EE] dark:bg-[#22D3EE]/[0.08]'
                              : 'border-neutral-200/80 bg-neutral-50/60 hover:border-neutral-300 dark:border-white/[0.08] dark:bg-white/[0.02]'
                          }`}
                        >
                          <DecorationThumbnail
                            id={item.id}
                            person={person}
                            background={config.canvas.background}
                            backgroundGradient={config.canvas.gradient}
                            transparent={config.canvas.transparent}
                          />
                          <span className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300 truncate w-full text-center">
                            {item.label}
                          </span>
                        </button>
                      )
                    })}
                </div>

                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  点击画布中的装饰即可拖动；选中后也可用方向键微调位置。
                </p>
              </div>
            )}

            {tab === 'animation' && (
              <div className="space-y-4">
                <div className="space-y-3">
                  <h3 className="text-[12.5px] font-semibold text-neutral-800 dark:text-neutral-200">
                    动画设置
                  </h3>
                  <RangeRow
                    title="动画时长"
                    value={config.timing.duration}
                    min={3}
                    max={15}
                    step={0.5}
                    suffix="秒"
                    onChange={(value) =>
                      update((next) => {
                        next.timing.duration = value
                        next.timing.hold = Math.min(next.timing.hold, value - 2)
                      })
                    }
                  />

                  <div className="space-y-1.5">
                    <span className="block text-[11.5px] font-medium text-neutral-700 dark:text-neutral-300">
                      帧率
                    </span>
                    <Tabs.Root
                      selectedKey={String(config.canvas.fps)}
                      onSelectionChange={(key) => {
                        if (key) {
                          update((next) => {
                            next.canvas.fps = Number(key) as 30 | 60
                          })
                        }
                      }}
                    >
                      <Tabs.List className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-neutral-200/70 dark:bg-white/[0.05]">
                        {([30, 60] as const).map((fps) => (
                          <Tabs.Tab
                            key={fps}
                            id={String(fps)}
                            className="relative z-10 h-7 rounded-md text-[11.5px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950"
                          >
                            <span className="relative z-10">{fps} 帧</span>
                            <Tabs.Indicator className="rounded-md bg-[#0891B2] dark:bg-[#22D3EE]" />
                          </Tabs.Tab>
                        ))}
                      </Tabs.List>
                    </Tabs.Root>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      应用于预览和 MP4 视频。
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-200/70 dark:border-white/[0.06]">
                  <AnimationPicker
                    kind="intro"
                    presets={introPresets}
                    value={motionSelection.intro}
                    config={config}
                    onChoose={chooseIntro}
                  />
                </div>

                <div className="pt-3 border-t border-neutral-200/70 dark:border-white/[0.06]">
                  <AnimationPicker
                    kind="outro"
                    presets={outroPresets}
                    value={motionSelection.outro}
                    config={config}
                    onChoose={chooseOutro}
                  />
                </div>

                <div className="pt-3 border-t border-neutral-200/70 dark:border-white/[0.06] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[12.5px] font-semibold text-neutral-800 dark:text-neutral-200">
                      背景音乐
                    </h3>
                    <span className="text-[10.5px] text-neutral-400">可选</span>
                  </div>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    配乐用于预览与 MP4；GIF 不包含音频。
                  </p>

                  <label
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault()
                      chooseAudio(e.dataTransfer.files[0])
                    }}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-dashed border-neutral-300 dark:border-white/[0.14] bg-neutral-50/70 dark:bg-white/[0.02] hover:border-[#0891B2] dark:hover:border-[#22D3EE] cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2 text-[12px] text-neutral-700 dark:text-neutral-300">
                      <Music className="w-4 h-4 text-[#0891B2] dark:text-[#22D3EE]" />
                      <span>{audioFile ? '更换音乐' : '添加本地音乐'}</span>
                    </div>
                    <Upload className="w-3.5 h-3.5 text-neutral-400" />
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        chooseAudio(e.target.files?.[0])
                        e.target.value = ''
                      }}
                    />
                  </label>

                  {audioFile && (
                    <div className="rounded-xl p-2.5 bg-neutral-100/80 dark:bg-white/[0.03] border border-neutral-200/80 dark:border-white/[0.06] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11.5px] font-medium text-neutral-800 dark:text-neutral-200 truncate">
                          {audioFile.name}
                        </span>
                        <Button
                          isIconOnly
                          size="sm"
                          variant="ghost"
                          aria-label="移除音乐"
                          onPress={() => setAudioFile(null)}
                          className="w-6 h-6 rounded-md text-rose-500 shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                      {audioUrl && (
                        <audio
                          key={audioUrl}
                          ref={audition}
                          onPlay={() => setPauseToken((v) => v + 1)}
                          src={audioUrl}
                          controls
                          preload="metadata"
                          onLoadedMetadata={(e) => setAudioDuration(e.currentTarget.duration)}
                          onError={() =>
                            setNotice('无法读取这段音频，请换一段浏览器能播放的音频。')
                          }
                          className="w-full h-8"
                        />
                      )}
                      <CollapsibleSection title="音乐设置">
                        <RangeRow
                          title="音乐起点"
                          value={config.audio.start}
                          min={0}
                          max={Math.max(1, Math.min(3600, audioDuration || 60))}
                          step={0.1}
                          suffix="秒"
                          onChange={(value) =>
                            update((next) => {
                              next.audio.start = value
                            })
                          }
                        />
                        <RangeRow
                          title="音乐音量"
                          value={config.audio.volume}
                          min={0}
                          max={1}
                          step={0.05}
                          onChange={(value) =>
                            update((next) => {
                              next.audio.volume = value
                            })
                          }
                        />
                        <RangeRow
                          title="淡入"
                          value={config.audio.fadeIn}
                          min={0}
                          max={3}
                          step={0.05}
                          suffix="秒"
                          onChange={(value) =>
                            update((next) => {
                              next.audio.fadeIn = value
                            })
                          }
                        />
                        <RangeRow
                          title="淡出"
                          value={config.audio.fadeOut}
                          min={0}
                          max={3}
                          step={0.05}
                          suffix="秒"
                          onChange={(value) =>
                            update((next) => {
                              next.audio.fadeOut = value
                            })
                          }
                        />
                      </CollapsibleSection>
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'canvas' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <h3 className="text-[12.5px] font-semibold text-neutral-800 dark:text-neutral-200">
                    画面设置
                  </h3>
                  <span className="block text-[11.5px] font-medium text-neutral-700 dark:text-neutral-300">
                    画幅比例
                  </span>
                  <Tabs.Root
                    selectedKey={config.canvas.aspect}
                    onSelectionChange={(key) => {
                      if (key) {
                        update((next) => {
                          next.canvas.aspect = key as WebConfig['canvas']['aspect']
                        })
                      }
                    }}
                  >
                    <Tabs.List className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-neutral-200/70 dark:bg-white/[0.05]">
                      {([
                        ['landscape', '横屏 16:9'],
                        ['portrait', '竖屏 9:16'],
                        ['square', '方形 1:1'],
                      ] as const).map(([id, label]) => (
                        <Tabs.Tab
                          key={id}
                          id={id}
                          className="relative z-10 h-7 rounded-md text-[11px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950"
                        >
                          <span className="relative z-10">{label}</span>
                          <Tabs.Indicator className="rounded-md bg-[#0891B2] dark:bg-[#22D3EE]" />
                        </Tabs.Tab>
                      ))}
                    </Tabs.List>
                  </Tabs.Root>
                </div>

                <PaintField
                  title="背景"
                  value={config.canvas.background}
                  gradient={config.canvas.gradient}
                  onEditCommit={endGesture}
                  onChange={(value) =>
                    update((next) => {
                      next.canvas.background = value
                    })
                  }
                  onGradientChange={(gradient) =>
                    update((next) => {
                      next.canvas.gradient = gradient
                    })
                  }
                />

                <div className="pt-2 border-t border-neutral-200/70 dark:border-white/[0.06] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium text-neutral-700 dark:text-neutral-300">
                      透明背景
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={config.canvas.transparent}
                      onClick={() => {
                        const nextValue = !config.canvas.transparent
                        update((next) => {
                          next.canvas.transparent = nextValue
                        })
                        if (nextValue) setFormat('gif')
                      }}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                        config.canvas.transparent
                          ? 'bg-[#0891B2] dark:bg-[#22D3EE]'
                          : 'bg-neutral-300 dark:bg-white/20'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white dark:bg-neutral-950 transition-transform ${
                          config.canvas.transparent ? 'translate-x-4.5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                  {config.canvas.transparent && (
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      已开启透明背景，导出格式将自动使用 GIF。
                    </p>
                  )}
                </div>
              </div>
            )}
          </fieldset>
        </aside>

        {/* Right / Top Canvas Preview */}
        <section
          className={`order-1 @[640px]:order-2 flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden ${
            compact ? 'p-2 gap-1.5' : 'p-2.5 @[640px]:p-3.5 gap-2 @[640px]:gap-2.5'
          }`}
          aria-label="作品预览"
        >
          {(notice || prepared.error) && (
            <Alert
              status={prepared.error ? 'danger' : 'warning'}
              className="shrink-0 py-2 px-3 text-[12px] flex items-center justify-between"
            >
              <span>{prepared.error || notice}</span>
              {!prepared.error && (
                <button
                  type="button"
                  aria-label="关闭提示"
                  onClick={() => setNotice('')}
                  className="ml-2 opacity-70 hover:opacity-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </Alert>
          )}

          {scene ? (
            <PreviewStage
              compact={compact}
              disabled={busy}
              onStartPlayback={() => audition.current?.pause()}
              scene={scene}
              selected={selected}
              config={config}
              audioUrl={audioUrl}
              pauseToken={pauseToken}
              completeToken={completeToken}
              previewRequest={motionPreview}
              onSelect={setSelected}
              onSelectElement={(index, target) => {
                setSelected(index)
                setTab(target === 'decoration' ? 'decoration' : 'signature')
              }}
              onGestureStart={beginGesture}
              onGestureEnd={endGesture}
              onDrag={(index, target, dx, dy) => {
                if (busy) return
                setSelected(index)
                update((next) => {
                  const moving = next.people[index]
                  if (target === 'signature') {
                    moving.position.x = clamp(moving.position.x + dx, -0.45, 0.45)
                    moving.position.y = clamp(moving.position.y + dy, -0.45, 0.45)
                  } else {
                    moving.decoration.offsetX = clamp(moving.decoration.offsetX + dx, -0.45, 0.45)
                    moving.decoration.offsetY = clamp(moving.decoration.offsetY + dy, -0.45, 0.45)
                  }
                })
              }}
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 text-neutral-400">
              <PenTool className="w-8 h-8 opacity-60" />
              <p className="text-[13.5px] font-medium text-neutral-600 dark:text-neutral-300">
                写下名字，开始设计
              </p>
              <p className="text-[12px]">在签名设置中输入英文名字或拼音，即可生成预览。</p>
            </div>
          )}
        </section>
      </div>

      {/* Export Modal */}
      <ExportModal
        open={exportOpen}
        busy={busy}
        config={config}
        format={format}
        outputSize={outputSize}
        audioFile={audioFile}
        preparedError={prepared.error}
        job={job}
        onFormatChange={setFormat}
        onOpenAudioSettings={() => {
          setExportOpen(false)
          openPanel('animation')
        }}
        onGenerate={() => {
          void generate()
        }}
        onCancelJob={() => {
          abort.current?.abort()
          setJob((current) => ({ ...current, stage: '正在取消…' }))
        }}
        onClose={() => {
          setExportOpen(false)
          audition.current?.pause()
        }}
      />

      {/* Trace Editor Modal */}
      <TraceEditorModal
        open={traceTarget !== null}
        initialTrace={config.people[traceTarget ?? selected].trace}
        inkColor={config.people[traceTarget ?? selected].ink.color}
        inkGradient={config.people[traceTarget ?? selected].ink.gradient}
        penWidth={config.people[traceTarget ?? selected].font.penWidth}
        duration={config.timing.duration}
        renderPreview={renderTracePreview}
        onClose={() => setTraceTarget(null)}
        onApply={(trace) => {
          if (traceTarget === null) return
          const target = traceTarget
          update((next) => {
            next.people[target].signatureSource = 'trace'
            next.people[target].trace = trace
            next.people[target].position.rotation = 0
          })
          setSelected(target)
          setCompleteToken((v) => v + 1)
          setTraceTarget(null)
        }}
      />
    </div>
  )

  return (
    <div className="h-full min-h-0 flex flex-col">
      {embedded ? (
        <div className="flex-1 min-h-0">{content}</div>
      ) : (
        <Card.Root className="flex-1 min-h-0 rounded-xl bg-white border border-neutral-200/90 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#111115] dark:border-white/[0.08] dark:shadow-none overflow-hidden">
          {content}
        </Card.Root>
      )}
    </div>
  )
}
