import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import {
  ArrowLeftRight,
  Copy,
  Check,
  Volume2,
  X,
  ChevronUp,
  Trash2,
} from 'lucide-react'
import { Button, Card, ListBox, Select, TextArea, Tooltip } from '@heroui/react'
import { usePersistedHistory } from '../../utils/storage'

type LangCode = 'auto' | 'en' | 'zh' | 'ja' | 'es' | 'fr' | 'de'
type ConcreteLang = Exclude<LangCode, 'auto'>

interface LanguageOption {
  code: ConcreteLang
  label: string
  speechLang: string
}

const LANGUAGES: LanguageOption[] = [
  { code: 'zh', label: '中文', speechLang: 'zh-CN' },
  { code: 'en', label: '英文', speechLang: 'en-US' },
  { code: 'ja', label: '日文', speechLang: 'ja-JP' },
  { code: 'es', label: '西语', speechLang: 'es-ES' },
  { code: 'fr', label: '法语', speechLang: 'fr-FR' },
  { code: 'de', label: '德语', speechLang: 'de-DE' },
]

interface CorpusEntry {
  translations: Record<ConcreteLang, string>
  phonetics?: Partial<Record<ConcreteLang, string>>
}

const PHRASE_CORPUS: CorpusEntry[] = [
  {
    translations: {
      en: 'Welcome to Cola tools. Everything you need in one fast desktop workspace.',
      zh: '欢迎使用 Cola tools。在一个高效的桌面工作区中汇聚您所需的一切工具。',
      ja: 'Cola tools へようこそ。必要なすべてのツールをひとつの高速なデスクトップ空間に。',
      es: 'Bienvenido a Cola tools. Todo lo que necesitas en un espacio de escritorio rápido.',
      fr: 'Bienvenue sur Cola tools. Tout ce dont vous avez besoin dans un espace bureau rapide.',
      de: 'Willkommen bei Cola tools. Alles, was Sie brauchen, in einem schnellen Desktop-Arbeitsbereich.',
    },
    phonetics: {
      zh: 'Huānyíng shǐyòng Cola tools. Zài yīgè gāoxiào de zhuōmiàn gōngzuòqū zhōng huìjù nín suǒ xū de yīqiè gōngjù.',
      ja: 'Cola tools e yōkoso. Hitsuyō na subete no tsūru o hitotsu no kōsoku na desukutoppu kūkan ni.',
    },
  },
  {
    translations: {
      en: 'Could we schedule a design review meeting tomorrow afternoon?',
      zh: '我们明天下午可以安排一次设计评审会议吗？',
      ja: '明日の午後、デザインレビューのミーティングを設定できますか？',
      es: '¿Podríamos programar una reunión de revisión de diseño mañana por la tarde?',
      fr: 'Pourrions-nous planifier une réunion de revue de design demain après-midi ?',
      de: 'Könnten wir morgen Nachmittag ein Design-Review-Treffen vereinbaren?',
    },
    phonetics: {
      zh: 'Wǒmen míngtiān xiàwǔ kěyǐ ānpái yīcì shèjì píngshěn huìyì ma?',
      ja: 'Ashita no gogo, dezain rebyū no mītingu o settei dekimasu ka?',
    },
  },
  {
    translations: {
      en: 'Simplicity is the ultimate sophistication in software craftsmanship.',
      zh: '至繁归于至简，是软件匠心的最高境界。',
      ja: 'シンプルさこそ、ソフトウェア職人技における究極の洗練である。',
      es: 'La simplicidad es la máxima sofisticación en la artesanía del software.',
      fr: 'La simplicité est la sophistication suprême dans l’artisanat logiciel.',
      de: 'Einfachheit ist die höchste Form der Raffinesse in der Softwarekunst.',
    },
    phonetics: {
      zh: 'Zhì fán guīyú zhì jiǎn, shì ruǎnjiàn jiàngxīn de zuìgāo jìngjiè.',
      ja: 'Shinpuru-sa koso, sofutowea shokunin-waza ni okeru kyūkyoku no senren de aru.',
    },
  },
  {
    translations: {
      en: 'Thank you for your quick feedback. I have updated the latest build.',
      zh: '感谢您的及时反馈，我已经更新了最新构建版本。',
      ja: '迅速なフィードバックをありがとうございます。最新のビルドを更新しました。',
      es: 'Gracias por tus rápidos comentarios. He actualizado la última compilación.',
      fr: 'Merci pour vos retours rapides. J’ai mis à jour la dernière version.',
      de: 'Vielen Dank für Ihr schnelles Feedback. Ich habe den neuesten Build aktualisiert.',
    },
    phonetics: {
      zh: 'Gǎnxiè nín de jíshí fǎnkuì, wǒ yǐjīng gēngxīn le zuìxīn gòujiàn bǎnběn.',
      ja: 'Jinsoku na fīdobakku o arigatō gozaimasu. Saishin no birudo o kōshin shimashita.',
    },
  },
  {
    translations: {
      en: 'Hello, how are you doing today?',
      zh: '你好，你今天过得怎么样？',
      ja: 'こんにちは、今日はお元気ですか？',
      es: 'Hola, ¿cómo estás hoy?',
      fr: 'Bonjour, comment allez-vous aujourd’hui ?',
      de: 'Hallo, wie geht es Ihnen heute?',
    },
    phonetics: {
      zh: 'Nǐ hǎo, nǐ jīntiān guò de zěnmeyàng?',
      ja: 'Konnichiwa, kyō wa ogenki desu ka?',
    },
  },
]

const WORD_GLOSSARY: Record<string, Record<ConcreteLang, string>> = {
  hello: { en: 'Hello', zh: '你好', ja: 'こんにちは', es: 'Hola', fr: 'Bonjour', de: 'Hallo' },
  thanks: { en: 'Thanks', zh: '谢谢', ja: 'ありがとう', es: 'Gracias', fr: 'Merci', de: 'Danke' },
  'thank you': { en: 'Thank you', zh: '谢谢您', ja: 'ありがとうございます', es: 'Muchas gracias', fr: 'Merci beaucoup', de: 'Vielen Dank' },
  good: { en: 'Good', zh: '好', ja: '良い', es: 'Bueno', fr: 'Bon', de: 'Gut' },
  morning: { en: 'Morning', zh: '早上', ja: '朝', es: 'Mañana', fr: 'Matin', de: 'Morgen' },
  'good morning': { en: 'Good morning', zh: '早上好', ja: 'おはようございます', es: 'Buenos días', fr: 'Bonjour', de: 'Guten Morgen' },
  world: { en: 'World', zh: '世界', ja: '世界', es: 'Mundo', fr: 'Monde', de: 'Welt' },
  'hello world': { en: 'Hello World', zh: '你好，世界', ja: 'ハロー・ワールド', es: 'Hola Mundo', fr: 'Bonjour le monde', de: 'Hallo Welt' },
  translator: { en: 'Translator', zh: '翻译器', ja: '翻訳ツール', es: 'Traductor', fr: 'Traducteur', de: 'Übersetzer' },
  calculator: { en: 'Calculator', zh: '计算器', ja: '電卓', es: 'Calculadora', fr: 'Calculatrice', de: 'Taschenrechner' },
  desktop: { en: 'Desktop', zh: '桌面端', ja: 'デスクトップ', es: 'Escritorio', fr: 'Bureau', de: 'Desktop' },
}

function detectLanguage(text: string): ConcreteLang {
  const trimmed = text.trim()
  if (!trimmed) return 'en'
  // Japanese Hiragana / Katakana check
  if (/[\u3040-\u30ff]/.test(trimmed)) return 'ja'
  // CJK Unified Ideographs check
  if (/[\u4e00-\u9fff]/.test(trimmed)) return 'zh'
  const lower = trimmed.toLowerCase()
  if (/[¿¡ñ]|\b(hola|gracias|diseño|reunión|mañana|cómo|estás)\b/.test(lower)) return 'es'
  if (/\b(bonjour|merci|aujourd’hui|après-midi|besoin|vous)\b|[çœ]/.test(lower)) return 'fr'
  if (/[äöüß]|\b(willkommen|danke|heute|morgen|ihnen|könnten)\b/.test(lower)) return 'de'
  return 'en'
}

function lookupLocalTranslation(
  text: string,
  from: ConcreteLang,
  to: ConcreteLang
): { output: string; phonetic?: string } | null {
  const normalized = text.trim()
  if (!normalized) return { output: '' }
  if (from === to) return { output: normalized }

  // Check exact corpus match across any language
  const match = PHRASE_CORPUS.find(
    (entry) => entry.translations[from].toLowerCase() === normalized.toLowerCase()
  )
  if (match) {
    return {
      output: match.translations[to],
      phonetic: match.phonetics?.[to],
    }
  }

  // Check word glossary
  const glossaryHit = WORD_GLOSSARY[normalized.toLowerCase()]
  if (glossaryHit) {
    return { output: glossaryHit[to] }
  }

  // Check reverse glossary from non-English source
  for (const key of Object.keys(WORD_GLOSSARY)) {
    const entry = WORD_GLOSSARY[key]
    if (entry[from].toLowerCase() === normalized.toLowerCase()) {
      return { output: entry[to] }
    }
  }

  return null
}

interface HistoryRecord {
  id: string
  sourceText: string
  translatedText: string
  from: ConcreteLang
  to: ConcreteLang
}

const TRANSLATOR_HISTORY_STORAGE_KEY = 'prism-tools-translator-history'

function isValidHistoryRecord(item: unknown): item is HistoryRecord {
  if (!item || typeof item !== 'object') return false
  const record = item as Record<string, unknown>
  const validLangs = new Set(LANGUAGES.map((l) => l.code))
  return (
    typeof record.id === 'string' &&
    typeof record.sourceText === 'string' &&
    typeof record.translatedText === 'string' &&
    typeof record.from === 'string' &&
    validLangs.has(record.from as ConcreteLang) &&
    typeof record.to === 'string' &&
    validLangs.has(record.to as ConcreteLang)
  )
}

interface TranslatorToolProps {
  compact?: boolean
  embedded?: boolean
  autoFocusInput?: boolean
}

export const TranslatorTool: React.FC<TranslatorToolProps> = ({
  compact = false,
  embedded = false,
  autoFocusInput = false,
}) => {
  const [sourceLang, setSourceLang] = useState<LangCode>('auto')
  const [targetLang, setTargetLang] = useState<ConcreteLang>('en')
  const [inputText, setInputText] = useState<string>('')
  const [translatedText, setTranslatedText] = useState<string>('')
  const [phoneticText, setPhoneticText] = useState<string | undefined>(undefined)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [isComposing, setIsComposing] = useState<boolean>(false)
  const [copied, setCopied] = useState<boolean>(false)
  const [copiedHistoryId, setCopiedHistoryId] = useState<string | null>(null)
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState<boolean>(false)
  const [pendingRecord, setPendingRecord] = useState<Omit<HistoryRecord, 'id'> | null>(null)
  const historyTimerRef = useRef<number | null>(null)
  const copiedHistoryTimerRef = useRef<number | null>(null)
  const [history, setHistory, clearHistory] = usePersistedHistory(
    TRANSLATOR_HISTORY_STORAGE_KEY,
    isValidHistoryRecord
  )

  useEffect(() => {
    if (compact) {
      setHistoryDrawerOpen(false)
    }
  }, [compact])

  const effectiveSourceLang: ConcreteLang = useMemo(() => {
    return sourceLang === 'auto' ? detectLanguage(inputText) : sourceLang
  }, [sourceLang, inputText])

  const commitHistoryRecord = useCallback(
    (record: Omit<HistoryRecord, 'id'> | null) => {
      if (!record) return
      if (!record.sourceText || !record.translatedText || record.from === record.to) {
        return
      }
      if (historyTimerRef.current !== null) {
        window.clearTimeout(historyTimerRef.current)
        historyTimerRef.current = null
      }
      setHistory((prev) => {
        if (
          prev[0]?.sourceText === record.sourceText &&
          prev[0]?.from === record.from &&
          prev[0]?.to === record.to &&
          prev[0]?.translatedText === record.translatedText
        ) {
          return prev
        }
        const deduped = prev.filter(
          (item) =>
            !(
              item.sourceText === record.sourceText &&
              item.from === record.from &&
              item.to === record.to
            )
        )
        return [{ id: `${Date.now()}`, ...record }, ...deduped].slice(0, 6)
      })
      setPendingRecord(null)
    },
    [setHistory]
  )

  useEffect(() => {
    if (isComposing) return

    const trimmed = inputText.trim()
    if (!trimmed) {
      setTranslatedText('')
      setPhoneticText(undefined)
      setIsLoading(false)
      setPendingRecord(null)
      return
    }

    const localHit = lookupLocalTranslation(trimmed, effectiveSourceLang, targetLang)
    if (localHit) {
      setTranslatedText(localHit.output)
      setPhoneticText(localHit.phonetic)
      setIsLoading(false)
      setPendingRecord(
        localHit.output && effectiveSourceLang !== targetLang
          ? {
              sourceText: trimmed,
              translatedText: localHit.output,
              from: effectiveSourceLang,
              to: targetLang,
            }
          : null
      )
      return
    }

    const abortController = new AbortController()
    let cancelled = false
    setIsLoading(true)
    setPhoneticText(undefined)
    setPendingRecord(null)

    const timer = window.setTimeout(async () => {
      try {
        const langPair = `${effectiveSourceLang}|${targetLang}`
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
          trimmed
        )}&langpair=${encodeURIComponent(langPair)}`
        const res = await fetch(url, { signal: abortController.signal })
        if (!res.ok) throw new Error('翻译服务暂不可用')
        const data = await res.json()
        const result: string | undefined = data?.responseData?.translatedText
        if (!cancelled && result) {
          setTranslatedText(result)
          setPendingRecord(
            effectiveSourceLang !== targetLang
              ? {
                  sourceText: trimmed,
                  translatedText: result,
                  from: effectiveSourceLang,
                  to: targetLang,
                }
              : null
          )
        }
      } catch {
        if (!cancelled && !abortController.signal.aborted) {
          const targetLabel =
            LANGUAGES.find((l) => l.code === targetLang)?.label ?? targetLang
          setTranslatedText(`[${targetLabel}] ${trimmed}`)
          setPendingRecord(null)
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }, 400)

    return () => {
      cancelled = true
      abortController.abort()
      window.clearTimeout(timer)
    }
  }, [inputText, effectiveSourceLang, targetLang, isComposing])

  useEffect(() => {
    if (historyTimerRef.current !== null) {
      window.clearTimeout(historyTimerRef.current)
      historyTimerRef.current = null
    }
    if (isComposing || isLoading || !pendingRecord) return

    historyTimerRef.current = window.setTimeout(() => {
      historyTimerRef.current = null
      commitHistoryRecord(pendingRecord)
    }, 1500)

    return () => {
      if (historyTimerRef.current !== null) {
        window.clearTimeout(historyTimerRef.current)
        historyTimerRef.current = null
      }
    }
  }, [isComposing, isLoading, pendingRecord, commitHistoryRecord])

  const handleSwapLanguages = () => {
    const currentFrom = effectiveSourceLang
    const currentTo = targetLang
    setSourceLang(currentTo)
    setTargetLang(currentFrom)
    if (translatedText.trim()) {
      setInputText(translatedText)
    }
  }

  const handleCopy = async () => {
    if (!translatedText) return
    commitHistoryRecord(pendingRecord)
    await navigator.clipboard.writeText(translatedText)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const handleCopyHistoryItem = async (item: HistoryRecord) => {
    if (!item.translatedText) return
    try {
      await navigator.clipboard.writeText(item.translatedText)
      setCopiedHistoryId(item.id)
      if (copiedHistoryTimerRef.current !== null) {
        window.clearTimeout(copiedHistoryTimerRef.current)
      }
      copiedHistoryTimerRef.current = window.setTimeout(() => {
        copiedHistoryTimerRef.current = null
        setCopiedHistoryId(null)
      }, 1500)
    } catch {
      // Ignore clipboard permission errors
    }
  }

  useEffect(() => {
    return () => {
      if (copiedHistoryTimerRef.current !== null) {
        window.clearTimeout(copiedHistoryTimerRef.current)
      }
    }
  }, [])

  const handleSpeak = (text: string, lang: ConcreteLang) => {
    if (!text.trim() || typeof window === 'undefined' || !('speechSynthesis' in window)) return
    commitHistoryRecord(pendingRecord)
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    const langConfig = LANGUAGES.find((l) => l.code === lang)
    if (langConfig) utterance.lang = langConfig.speechLang
    utterance.rate = 0.98
    window.speechSynthesis.speak(utterance)
  }

  const getLangName = (code: ConcreteLang) =>
    LANGUAGES.find((l) => l.code === code)?.label ?? code

  return (
    <div className={`@container h-full min-h-0 flex flex-col ${embedded ? 'gap-0' : 'gap-2.5'}`}>
      {/* Unified Modern Split Studio */}
      <Card.Root
        className={`flex-1 min-h-0 flex flex-col overflow-hidden p-0 ${
          embedded
            ? 'bg-transparent border-0 shadow-none rounded-none'
            : 'rounded-xl bg-white border border-[var(--ui-border-subtle)]/90 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[var(--ui-surface-card)] dark:border-white/[0.08] dark:shadow-none'
        }`}
      >
        {/* Integrated Language Header */}
        <div
          className={`${
            compact ? 'h-9 px-2.5' : 'h-10 px-3'
          } shrink-0 border-b border-[var(--ui-border-subtle)]/80 bg-[var(--ui-background)]/75 dark:border-white/[0.07] dark:bg-[var(--ui-sidebar)] flex items-center justify-between gap-2`}
        >
          <div className="flex-1 max-w-[200px]">
            <Select.Root
              aria-label="源语言"
              selectedKey={sourceLang}
              onSelectionChange={(key) => {
                if (key) setSourceLang(key as LangCode)
              }}
              variant="secondary"
              fullWidth
            >
              <Select.Trigger className="min-h-7 h-7 py-0 px-2.5 items-center text-[12.5px] font-medium rounded-lg bg-transparent hover:bg-[var(--ui-surface-selected)]/60 text-[var(--ui-text-primary)] dark:hover:bg-white/[0.06] dark:text-[var(--ui-text-primary)] border-0 shadow-none">
                <Select.Value>
                  {sourceLang === 'auto'
                    ? inputText.trim()
                      ? `自动 · ${getLangName(effectiveSourceLang)}`
                      : '自动'
                    : getLangName(sourceLang)}
                </Select.Value>
                <Select.Indicator className="w-3.5 h-3.5 text-[var(--ui-text-secondary)]" />
              </Select.Trigger>
              <Select.Popover>
                <ListBox.Root>
                  <ListBox.Item id="auto" textValue="自动">
                    {inputText.trim()
                      ? `自动 · ${getLangName(effectiveSourceLang)}`
                      : '自动'}
                  </ListBox.Item>
                  {LANGUAGES.map((lang) => (
                    <ListBox.Item key={lang.code} id={lang.code} textValue={lang.label}>
                      {lang.label}
                    </ListBox.Item>
                  ))}
                </ListBox.Root>
              </Select.Popover>
            </Select.Root>
          </div>

          <Tooltip.Root delay={300}>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              onPress={handleSwapLanguages}
              aria-label="互换语言"
              className="w-7 h-7 min-w-7 rounded-lg text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-secondary)] dark:hover:text-white"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </Button>
            <Tooltip.Content placement="bottom" offset={6}>
              互换
            </Tooltip.Content>
          </Tooltip.Root>

          <div className="flex-1 max-w-[200px] flex justify-end">
            <Select.Root
              aria-label="目标语言"
              selectedKey={targetLang}
              onSelectionChange={(key) => {
                if (key) setTargetLang(key as ConcreteLang)
              }}
              variant="secondary"
              fullWidth
            >
              <Select.Trigger className="min-h-7 h-7 py-0 px-2.5 items-center text-[12.5px] font-medium rounded-lg bg-transparent hover:bg-[var(--ui-surface-selected)]/60 text-[var(--ui-text-primary)] dark:hover:bg-white/[0.06] dark:text-[var(--ui-text-primary)] border-0 shadow-none">
                <Select.Value />
                <Select.Indicator className="w-3.5 h-3.5 text-[var(--ui-text-secondary)]" />
              </Select.Trigger>
              <Select.Popover>
                <ListBox.Root>
                  {LANGUAGES.map((lang) => (
                    <ListBox.Item key={lang.code} id={lang.code} textValue={lang.label}>
                      {lang.label}
                    </ListBox.Item>
                  ))}
                </ListBox.Root>
              </Select.Popover>
            </Select.Root>
          </div>
        </div>

        {/* Dual Panes */}
        <div className="flex-1 min-h-0 grid grid-cols-1 grid-rows-2 @xl:grid-cols-2 @xl:grid-rows-1 divide-y @xl:divide-y-0 @xl:divide-x divide-neutral-200/80 dark:divide-white/[0.07]">
          {/* Input Pane */}
          <div className="flex flex-col min-h-0">
            <div className="relative flex-1 min-h-0 flex">
              <TextArea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onCompositionStart={() => setIsComposing(true)}
                onCompositionEnd={(e) => {
                  setIsComposing(false)
                  setInputText(e.currentTarget.value)
                }}
                onBlur={() => {
                  if (!isComposing && !isLoading) {
                    commitHistoryRecord(pendingRecord)
                  }
                }}
                placeholder="输入文本…"
                autoFocus={autoFocusInput}
                fullWidth
                className={`flex-1 w-full h-full ${
                  compact
                    ? 'px-3 py-1.5 pr-8 text-[13.5px] leading-snug'
                    : 'p-4 pr-10 text-[15px] leading-relaxed'
                } bg-transparent border-0 shadow-none rounded-none resize-none text-[var(--ui-text-primary)] placeholder:text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-primary)] dark:placeholder:text-[var(--ui-text-placeholder)] focus:outline-none focus:ring-0`}
              />
              {inputText && (
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  onPress={() => setInputText('')}
                  aria-label="清空"
                  className={`absolute ${
                    compact ? 'top-1.5 right-1.5' : 'top-2.5 right-2.5'
                  } w-6 h-6 min-w-6 rounded-lg text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white`}
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>

            <div className={`${compact ? 'h-6 px-2.5' : 'h-9 px-4'} shrink-0 flex items-center justify-between`}>
              <span className="text-[11px] font-mono text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)] tabular-nums">
                {inputText.length > 0 ? inputText.length : ''}
              </span>
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                onPress={() => handleSpeak(inputText, effectiveSourceLang)}
                isDisabled={!inputText.trim()}
                aria-label="朗读"
                className="w-6 h-6 min-w-6 rounded-lg text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white disabled:opacity-0"
              >
                <Volume2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {/* Output Pane */}
          <div className="flex flex-col min-h-0 bg-[var(--ui-surface-output)]">
            <div className={`flex-1 min-h-0 ${compact ? 'px-3 py-1.5' : 'p-4'} overflow-y-auto`}>
              {translatedText ? (
                <div className="space-y-2">
                  <p
                    className={`${
                      compact ? 'text-[13.5px] leading-snug' : 'text-[15px] leading-relaxed'
                    } text-[var(--ui-text-primary)] dark:text-[var(--ui-text-primary)] whitespace-pre-wrap select-text`}
                  >
                    {translatedText}
                  </p>
                  {phoneticText && (
                    <p className="text-[12px] text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] font-mono leading-relaxed pt-2 border-t border-[var(--ui-border-subtle)]/80 dark:border-white/[0.07]">
                      {phoneticText}
                    </p>
                  )}
                </div>
              ) : (
                <span
                  className={`${
                    compact ? 'text-[13.5px] leading-snug' : 'text-[15px] leading-relaxed'
                  } text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)] select-none`}
                >
                  {isLoading ? '翻译中…' : '译文'}
                </span>
              )}
            </div>

            <div className={`${compact ? 'h-6 px-2.5' : 'h-9 px-4'} shrink-0 flex items-center justify-between`}>
              <span className="text-[11px] text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)]">
                {isLoading && translatedText ? '更新中…' : ''}
              </span>

              <div
                className={`flex items-center gap-1 transition-opacity ${
                  translatedText.trim() ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  onPress={() => handleSpeak(translatedText, targetLang)}
                  aria-label="朗读译文"
                  className="w-6 h-6 min-w-6 rounded-lg text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => void handleCopy()}
                  className="h-6 px-2 gap-1 rounded-md text-[11.5px] font-medium text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white"
                >
                  {copied ? (
                    <>
                      <Check className="w-3 h-3 text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)]" />
                      <span className="text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)]">已复制</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>复制</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </Card.Root>

      {/* Persistent Translation History Panel (Collapsible Drawer in 4-Grid Compact Mode) */}
      {(() => {
        const isHistoryExpanded = !compact || historyDrawerOpen
        return (
          <div
            className={`shrink-0 flex flex-col overflow-hidden ${
              compact
                ? `transition-[height] duration-200 ease-out ${
                    isHistoryExpanded ? 'h-[76px]' : 'h-8'
                  }`
                : embedded
                  ? 'h-[144px] px-3.5 py-2.5'
                  : 'h-[172px] px-4 py-3'
            } ${
              embedded
                ? 'border-t border-[var(--ui-border-subtle)]/80 bg-[var(--ui-background)]/60 dark:border-white/[0.07] dark:bg-[var(--ui-sidebar)]/70'
                : 'rounded-xl bg-white border border-[var(--ui-border-subtle)]/90 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[var(--ui-surface-card)] dark:border-white/[0.08] dark:shadow-none'
            }`}
          >
            <div
              className={`shrink-0 flex items-center justify-between ${
                compact ? 'h-8 px-2.5' : 'mb-2'
              }`}
            >
              {compact ? (
                <button
                  type="button"
                  onClick={() => setHistoryDrawerOpen((v) => !v)}
                  aria-expanded={isHistoryExpanded}
                  className="flex-1 min-w-0 h-full flex items-center gap-1.5 text-left text-[12px] font-medium text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white transition-colors select-none"
                >
                  <span>历史</span>
                  {history.length > 0 && (
                    <span className="font-mono text-[10.5px] text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">
                      {history.length}
                    </span>
                  )}
                  <ChevronUp
                    className={`w-3.5 h-3.5 text-[var(--ui-text-secondary)] transition-transform duration-200 ${
                      isHistoryExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              ) : (
                <span className="text-[12px] font-medium text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] select-none">
                  历史
                </span>
              )}

              <Button
                size="sm"
                variant="ghost"
                onPress={clearHistory}
                isDisabled={history.length === 0}
                className="h-6 px-2 gap-1 rounded-md text-[11.5px] font-medium text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white shrink-0"
              >
                <Trash2 className="w-3 h-3" />
                <span>清空</span>
              </Button>
            </div>

            {isHistoryExpanded && (
              <div className={`flex-1 min-h-0 flex flex-col ${compact ? 'px-2.5 pb-2 pt-0.5' : ''}`}>
                {history.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center">
                    <span className="text-[12px] text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)] select-none">
                      暂无
                    </span>
                  </div>
                ) : (
                  <div
                    className={`flex-1 min-h-0 grid grid-cols-2 ${
                      compact ? 'gap-1.5' : 'gap-2'
                    } content-start overflow-y-auto pr-0.5`}
                  >
                    {history.slice(0, 6).map((item) => {
                      const isItemCopied = copiedHistoryId === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleCopyHistoryItem(item)}
                          title={item.translatedText}
                          aria-label={`复制 ${item.translatedText}`}
                          className={`min-w-0 text-left ${
                            compact ? 'h-8 px-2 gap-2' : 'px-3 py-2 gap-3'
                          } rounded-lg border transition-colors flex items-center justify-between ${
                            isItemCopied
                              ? 'bg-[var(--ui-action-wash)] border-[var(--ui-action-primary)]/45 dark:bg-[var(--ui-action-wash)] dark:border-[var(--ui-action-primary)]/40'
                              : 'bg-[var(--ui-background)]/80 hover:bg-[var(--ui-surface-tinted)] border-[var(--ui-border-subtle)]/80 hover:border-[var(--ui-border-control)] dark:bg-white/[0.03] dark:hover:bg-white/[0.06] dark:border-white/[0.07] dark:hover:border-white/[0.14]'
                          }`}
                        >
                          <span
                            className={`${
                              compact ? 'text-[12px]' : 'text-[12.5px]'
                            } text-[var(--ui-text-primary)] dark:text-[var(--ui-text-secondary)] truncate flex-1 min-w-0`}
                          >
                            {item.sourceText}
                          </span>
                          {isItemCopied ? (
                            <span className="inline-flex items-center justify-end gap-1 text-[11px] font-medium text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] shrink-0">
                              <Check className="w-3 h-3" />
                              <span>已复制</span>
                            </span>
                          ) : (
                            <span
                              className={`${
                                compact ? 'text-[12px]' : 'text-[12.5px]'
                              } text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] truncate flex-1 min-w-0 text-right`}
                            >
                              {item.translatedText}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })()}
    </div>
  )
}
