import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Delete, Copy, Check, Trash2, History } from 'lucide-react'
import { Button, Card, Chip, Tabs } from '@heroui/react'
import { create, all, type BigNumber } from 'mathjs'
import { usePersistedHistory } from '../../utils/storage'

type AngleMode = 'DEG' | 'RAD'

interface TapeEntry {
  id: string
  expression: string
  result: string
}

const CALCULATOR_HISTORY_STORAGE_KEY = 'prism-tools-calculator-history'

function isValidTapeEntry(item: unknown): item is TapeEntry {
  if (!item || typeof item !== 'object') return false
  const record = item as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.expression === 'string' &&
    typeof record.result === 'string'
  )
}

const math = create(all, {
  number: 'BigNumber',
  precision: 32,
})

const ZERO_BN = math.bignumber(0)

function toBigNumber(val: unknown): BigNumber {
  if (math.isBigNumber(val)) return val
  if (typeof val === 'number' || typeof val === 'string') return math.bignumber(val)
  throw new Error('算式语法错误')
}

function expandPostfixPercent(expr: string): string {
  let result = expr
  let idx = result.indexOf('%')
  while (idx !== -1) {
    let start = idx - 1
    if (start < 0) throw new Error('算式语法错误')

    if (result[start] === ')') {
      let depth = 1
      start--
      while (start >= 0 && depth > 0) {
        if (result[start] === ')') depth++
        else if (result[start] === '(') depth--
        start--
      }
      if (depth !== 0) throw new Error('括号不匹配')
      start++
    } else {
      while (start >= 0 && /[0-9a-zA-Z._!]/.test(result[start])) {
        // Stop before binary + / - unless part of scientific notation like 1e-7
        start--
      }
      if (
        start >= 1 &&
        (result[start] === '-' || result[start] === '+') &&
        /[eE]/.test(result[start - 1]) &&
        /[0-9]/.test(result[start + 1] ?? '')
      ) {
        start--
        while (start >= 0 && /[0-9a-zA-Z._!]/.test(result[start])) {
          start--
        }
      }
      start++
    }

    if (start >= idx) throw new Error('算式语法错误')
    const operand = result.slice(start, idx)
    result = `${result.slice(0, start)}(${operand}/100)${result.slice(idx + 1)}`
    idx = result.indexOf('%', start + operand.length + 6)
  }
  return result
}

function preprocessExpression(rawExpr: string): string {
  let expr = rawExpr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '')

  if (!expr) return ''

  // Normalize constants & functions from UI tokens
  expr = expr
    .replace(/π/g, 'pi')
    .replace(/\bAns\b/gi, 'ans')
    .replace(/√\(/g, 'sqrt(')
    .replace(/√([0-9]+(?:\.[0-9]+)?|pi|e|ans)/gi, 'sqrt($1)')

  // Convert calculator postfix '%' into '(/100)' before mathjs evaluation
  expr = expandPostfixPercent(expr)

  // Allow unclosed trailing '(' during live input when followed by a complete token
  let openParens = 0
  for (const ch of expr) {
    if (ch === '(') openParens++
    else if (ch === ')') openParens--
  }
  if (openParens > 0 && !/[+\-*/^(]$/.test(expr)) {
    expr += ')'.repeat(openParens)
  }

  return expr
}

function normalizeTrigNoise(val: BigNumber): BigNumber {
  if (!val.isFinite()) return val
  if (val.abs().lt('1e-26')) return ZERO_BN
  return val
}

function createTrigScope(angleMode: AngleMode, ansValue: BigNumber) {
  const degToRad = (deg: BigNumber) => deg.times(math.pi).div(180)
  const mod360 = (deg: BigNumber) => {
    const r = deg.mod(360)
    return r.isNegative() ? r.plus(360) : r
  }

  return {
    ans: ansValue,
    ln: (x: unknown) => {
      const bn = toBigNumber(x)
      if (bn.lte(0)) throw new Error('对数真数须大于零')
      return toBigNumber(math.log(bn))
    },
    log: (x: unknown) => {
      const bn = toBigNumber(x)
      if (bn.lte(0)) throw new Error('对数真数须大于零')
      return toBigNumber(math.log10(bn))
    },
    sqrt: (x: unknown) => {
      const bn = toBigNumber(x)
      if (bn.lt(0)) throw new Error('负数无法开平方')
      return toBigNumber(math.sqrt(bn))
    },
    abs: (x: unknown) => toBigNumber(x).abs(),
    sin: (x: unknown) => {
      const bn = toBigNumber(x)
      if (angleMode === 'DEG') {
        const rem = mod360(bn)
        if (rem.eq(0) || rem.eq(180)) return ZERO_BN
        if (rem.eq(30) || rem.eq(150)) return math.bignumber('0.5')
        if (rem.eq(210) || rem.eq(330)) return math.bignumber('-0.5')
        return normalizeTrigNoise(toBigNumber(math.sin(degToRad(bn))))
      }
      return normalizeTrigNoise(toBigNumber(math.sin(bn)))
    },
    cos: (x: unknown) => {
      const bn = toBigNumber(x)
      if (angleMode === 'DEG') {
        const rem = mod360(bn)
        if (rem.eq(90) || rem.eq(270)) return ZERO_BN
        if (rem.eq(60) || rem.eq(300)) return math.bignumber('0.5')
        if (rem.eq(120) || rem.eq(240)) return math.bignumber('-0.5')
        return normalizeTrigNoise(toBigNumber(math.cos(degToRad(bn))))
      }
      return normalizeTrigNoise(toBigNumber(math.cos(bn)))
    },
    tan: (x: unknown) => {
      const bn = toBigNumber(x)
      if (angleMode === 'DEG') {
        const rem = mod360(bn)
        if (rem.eq(90) || rem.eq(270)) throw new Error('正切在该角度无定义')
        if (rem.eq(0) || rem.eq(180)) return ZERO_BN
        if (rem.eq(45) || rem.eq(225)) return math.bignumber(1)
        if (rem.eq(135) || rem.eq(315)) return math.bignumber(-1)
        return normalizeTrigNoise(toBigNumber(math.tan(degToRad(bn))))
      }
      const cosVal = toBigNumber(math.cos(bn))
      if (cosVal.abs().lt('1e-26')) throw new Error('正切在该弧度无定义')
      return normalizeTrigNoise(toBigNumber(math.tan(bn)))
    },
  }
}

function mapMathError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : ''
  if (
    msg.includes('除') ||
    msg.includes('负数') ||
    msg.includes('对数') ||
    msg.includes('正切') ||
    msg.includes('括号') ||
    msg.includes('算式') ||
    msg.includes('数值')
  ) {
    return err instanceof Error ? err : new Error(msg)
  }
  if (msg.includes('Integer') || msg.includes('non-negative')) {
    return new Error('阶乘须为非负整数')
  }
  if (msg.includes('Undefined symbol')) {
    const sym = msg.split('Undefined symbol').pop()?.trim() ?? ''
    return new Error(sym ? `无法识别的符号：${sym}` : '存在未知符号')
  }
  return new Error('算式语法错误')
}

function evaluateMathExpression(
  rawExpr: string,
  angleMode: AngleMode,
  ansValue: BigNumber
): BigNumber {
  const expr = preprocessExpression(rawExpr)
  if (!expr) return ZERO_BN

  try {
    const rawResult = math.evaluate(expr, createTrigScope(angleMode, ansValue))
    if (math.isComplex(rawResult)) {
      throw new Error('计算结果超出实数范围')
    }
    const bn = toBigNumber(rawResult)
    if (!bn.isFinite()) {
      throw new Error('除数不能为零或数值溢出')
    }
    return bn.toSignificantDigits(20)
  } catch (err) {
    throw mapMathError(err)
  }
}

function formatResult(num: BigNumber): string {
  if (!num.isFinite()) return '计算溢出'
  const cleaned = num.toSignificantDigits(20)
  if (cleaned.isZero()) return '0'

  const abs = cleaned.abs()
  if (abs.gte('1e12') || abs.lt('1e-7')) {
    return cleaned.toExponential()
  }

  const fixed = cleaned.toFixed()
  const [intPart, fracPart] = fixed.split('.')
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  if (!fracPart) return formattedInt
  const trimmedFrac = fracPart.replace(/0+$/, '')
  return trimmedFrac ? `${formattedInt}.${trimmedFrac}` : formattedInt
}

interface CalculatorToolProps {
  compact?: boolean
  embedded?: boolean
  isActivePane?: boolean
}

export const CalculatorTool: React.FC<CalculatorToolProps> = ({
  compact = false,
  embedded = false,
  isActivePane = true,
}) => {
  const [expression, setExpression] = useState<string>('')
  const [angleMode, setAngleMode] = useState<AngleMode>('DEG')
  const [scientificOpen, setScientificOpen] = useState<boolean>(false)
  const [showTapeOverlay, setShowTapeOverlay] = useState<boolean>(false)
  const [memory, setMemory] = useState<BigNumber>(ZERO_BN)
  const [ans, setAns] = useState<BigNumber>(ZERO_BN)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [copiedResult, setCopiedResult] = useState<boolean>(false)
  const [tape, setTape, clearTape] = usePersistedHistory(
    CALCULATOR_HISTORY_STORAGE_KEY,
    isValidTapeEntry
  )

  const livePreview = useMemo(() => {
    if (!expression.trim()) return { valid: true, formatted: '0', raw: ZERO_BN }
    try {
      const val = evaluateMathExpression(expression, angleMode, ans)
      if (!val.isFinite()) {
        return { valid: false, formatted: '', raw: ZERO_BN }
      }
      return { valid: true, formatted: formatResult(val), raw: val }
    } catch {
      return { valid: false, formatted: '', raw: ZERO_BN }
    }
  }, [expression, angleMode, ans])

  const insertToken = useCallback((token: string) => {
    setErrorMsg(null)
    setExpression((prev) => prev + token)
  }, [])

  const handleBackspace = useCallback(() => {
    setErrorMsg(null)
    setExpression((prev) => prev.slice(0, -1))
  }, [])

  const handleClear = useCallback(() => {
    setErrorMsg(null)
    setExpression('')
  }, [])

  const handleToggleSign = useCallback(() => {
    setErrorMsg(null)
    setExpression((prev) => {
      const trimmed = prev.trimEnd()
      if (!trimmed) return '−'
      if (trimmed === '−' || trimmed === '-') return ''

      const wrappedMatch = trimmed.match(/\([−-](\d+(?:\.\d*)?)\)$/)
      if (wrappedMatch) {
        return trimmed.slice(0, -wrappedMatch[0].length) + wrappedMatch[1]
      }

      const openParenNegMatch = trimmed.match(/\([−-](\d+(?:\.\d*)?)$/)
      if (openParenNegMatch) {
        return trimmed.slice(0, -openParenNegMatch[0].length) + '(' + openParenNegMatch[1]
      }

      const leadingNegMatch = trimmed.match(/^[−-](\d+(?:\.\d*)?)$/)
      if (leadingNegMatch) {
        return leadingNegMatch[1]
      }

      const trailingNumMatch = trimmed.match(/(\d+(?:\.\d*)?)$/)
      if (trailingNumMatch) {
        const num = trailingNumMatch[1]
        const prefix = trimmed.slice(0, -num.length)
        if (!prefix) return `−${num}`
        if (prefix.endsWith('(')) return `${prefix}−${num}`
        return `${prefix}(−${num})`
      }

      if (trimmed.endsWith('(−') || trimmed.endsWith('(-')) {
        return trimmed.slice(0, -2)
      }
      return prev
    })
  }, [])

  const handleEvaluate = useCallback(() => {
    if (!expression.trim()) return
    try {
      const val = evaluateMathExpression(expression, angleMode, ans)
      if (!val.isFinite()) {
        setErrorMsg('数值超出计算范围')
        return
      }
      const formatted = formatResult(val)
      const rawCleaned = val.toString()
      setAns(val)
      setErrorMsg(null)
      setTape((prev) => [
        {
          id: `${Date.now()}`,
          expression,
          result: formatted,
        },
        ...prev.slice(0, 29),
      ])
      setExpression(rawCleaned)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '算式语法错误')
    }
  }, [expression, angleMode, ans])

  // Hardware keyboard bindings when not typing inside an input/textarea
  useEffect(() => {
    if (!isActivePane) return
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase()
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return
      if (e.metaKey || e.ctrlKey || e.altKey) return

      if (/^[0-9.]$/.test(e.key)) {
        e.preventDefault()
        insertToken(e.key)
      } else if (e.key === '+') {
        e.preventDefault()
        insertToken('+')
      } else if (e.key === '-') {
        e.preventDefault()
        insertToken('−')
      } else if (e.key === '*') {
        e.preventDefault()
        insertToken('×')
      } else if (e.key === '/') {
        e.preventDefault()
        insertToken('÷')
      } else if (['(', ')', '%', '^', '!'].includes(e.key)) {
        e.preventDefault()
        insertToken(e.key)
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault()
        handleEvaluate()
      } else if (e.key === 'Backspace') {
        e.preventDefault()
        handleBackspace()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        handleClear()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isActivePane, insertToken, handleEvaluate, handleBackspace, handleClear])

  const handleCopyResult = async () => {
    const textToCopy = livePreview.valid ? livePreview.raw.toString() : expression
    if (!textToCopy) return
    await navigator.clipboard.writeText(textToCopy)
    setCopiedResult(true)
    setTimeout(() => setCopiedResult(false), 1500)
  }

  const keyHeightClass = compact
    ? 'flex items-center justify-center min-h-[28px] text-[14px] rounded-lg'
    : 'flex items-center justify-center min-h-[38px] text-[17px] rounded-xl'

  const numBtnClass = `${keyHeightClass} font-mono font-medium bg-white text-[var(--ui-text-primary)] border border-[var(--ui-border-control)]/90 hover:bg-[var(--ui-background)] shadow-[0_1px_1px_rgba(0,0,0,0.03)] dark:bg-[var(--ui-surface-tinted)] dark:text-[var(--ui-text-primary)] dark:border-white/[0.08] dark:hover:bg-[var(--ui-surface-selected)] dark:shadow-none transition-colors tabular-nums`
  const opBtnClass = `${keyHeightClass} font-mono font-semibold bg-[var(--ui-surface-selected)]/80 text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/80 border border-[var(--ui-border-control)] dark:bg-[var(--ui-sidebar)] dark:text-[var(--ui-text-primary)] dark:hover:bg-[var(--ui-surface-selected)] dark:border-white/[0.10] transition-colors`
  const fnBtnClass = `${keyHeightClass} font-mono font-medium bg-[var(--ui-surface-tinted)] text-[var(--ui-text-primary)] border border-[var(--ui-border-subtle)] hover:bg-[var(--ui-surface-selected)]/80 dark:bg-[var(--ui-surface-tinted)] dark:text-[var(--ui-text-secondary)] dark:border-white/[0.06] dark:hover:bg-[var(--ui-surface-selected)] transition-colors`
  const eqBtnClass = `${keyHeightClass} font-mono font-bold bg-[var(--ui-action-surface)] hover:bg-[var(--ui-action-pressed)] text-[var(--ui-action-on-primary)] dark:bg-[var(--ui-action-surface)] dark:hover:bg-[var(--ui-action-pressed)] dark:text-[var(--ui-action-on-primary)] shadow-2xs transition-all`

  return (
    <div className="@container h-full min-h-0">
      <div
        className={`h-full min-h-0 grid grid-cols-1 ${
          embedded ? '' : '@md:grid-cols-12 gap-3'
        }`}
      >
        {/* Main Calculator Deck */}
      <div
        className={`${
          embedded
            ? 'bg-transparent min-h-0'
            : '@md:col-span-8 min-h-[460px] @md:min-h-0 rounded-xl bg-white border border-[var(--ui-border-subtle)]/90 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[var(--ui-surface-card)] dark:border-white/[0.08] dark:shadow-none'
        } relative flex flex-col min-w-0 h-full overflow-hidden`}
      >
        {/* Mode Bar */}
        <div
          className={`${
            compact ? 'h-9 px-3' : 'h-10 px-4'
          } shrink-0 border-b border-[var(--ui-border-subtle)]/80 bg-[var(--ui-background)]/75 dark:border-white/[0.07] dark:bg-[var(--ui-sidebar)] flex items-center justify-between`}
        >
          <div className="flex items-center gap-1.5">
            <Tabs.Root
              selectedKey={angleMode}
              onSelectionChange={(key) => {
                if (key) setAngleMode(key as AngleMode)
              }}
            >
              <Tabs.List
                aria-label="角度单位"
                className="inline-flex rounded-lg p-0.5 bg-[var(--ui-surface-selected)]/65 border border-[var(--ui-border-subtle)]/90 dark:bg-white/[0.04] dark:border-white/[0.07] gap-0.5"
              >
                {(['DEG', 'RAD'] as AngleMode[]).map((mode) => (
                  <Tabs.Tab
                    key={mode}
                    id={mode}
                    className="relative z-10 w-auto whitespace-nowrap shrink-0 h-5 px-2 text-[11px] font-mono font-semibold rounded-md text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] data-[selected=true]:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:data-[selected=true]:text-white transition-colors"
                  >
                    <span className="relative z-10">{mode}</span>
                    <Tabs.Indicator className="rounded-md bg-[var(--ui-surface-selected)] shadow-2xs dark:bg-[var(--ui-surface-selected)]" />
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            </Tabs.Root>

            <Button
              size="sm"
              variant={scientificOpen ? 'primary' : 'outline'}
              onPress={() => setScientificOpen((v) => !v)}
              className="h-6 px-2 text-[11px] font-medium rounded-lg"
            >
              科学
            </Button>

            {!memory.isZero() && (
              <Chip size="sm" variant="soft" color="accent" className="text-[11px] font-mono font-medium">
                <Chip.Label>M {formatResult(memory)}</Chip.Label>
              </Chip>
            )}
          </div>

          <div className="flex items-center gap-1">
            {embedded && (
              <Button
                size="sm"
                variant={showTapeOverlay ? 'primary' : 'ghost'}
                onPress={() => setShowTapeOverlay((v) => !v)}
                aria-label="历史"
                className="h-6 px-2 gap-1 rounded-md text-[11.5px] font-medium"
              >
                <History className="w-3.5 h-3.5" />
                {tape.length > 0 && <span className="font-mono">{tape.length}</span>}
              </Button>
            )}

            <Button
              size="sm"
              variant="ghost"
              onPress={() => void handleCopyResult()}
              className="h-6 px-2 gap-1 rounded-md text-[11.5px] font-medium text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-secondary)] dark:hover:text-white"
            >
              {copiedResult ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)]" />
                  <span className="text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)]">已复制</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> 复制
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Scrollable Calculator Body (prevents keypad squishing in compact multi-pane views) */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
        {/* Expression & Live Result Display */}
        <div
          className={`${
            compact ? 'px-3 py-1.5 min-h-[54px]' : 'px-5 py-4 min-h-[104px]'
          } shrink-0 border-b border-[var(--ui-border-subtle)]/80 dark:border-white/[0.07] flex flex-col justify-end`}
        >
          <input
            type="text"
            value={expression}
            onChange={(e) => {
              setErrorMsg(null)
              setExpression(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleEvaluate()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                handleClear()
              }
            }}
            placeholder="0"
            aria-label="算式"
            className={`w-full text-right font-mono ${
              compact ? 'text-[13.5px]' : 'text-[18px]'
            } text-[var(--ui-text-secondary)] placeholder:text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-secondary)] dark:placeholder:text-[var(--ui-text-placeholder)] bg-transparent focus:outline-none tabular-nums`}
          />

          <div
            className={`mt-0.5 text-right font-mono ${
              compact ? 'text-[21px]' : 'text-[32px] sm:text-[36px]'
            } font-semibold tracking-tight tabular-nums truncate ${
              errorMsg
                ? 'text-[var(--ui-status-error)] dark:text-[var(--ui-status-error)] !text-[15px] font-sans'
                : 'text-[var(--ui-text-primary)] dark:text-white'
            }`}
          >
            {errorMsg
              ? errorMsg
              : !expression.trim()
                ? '0'
                : livePreview.valid
                  ? livePreview.formatted
                  : '…'}
          </div>
        </div>

        {/* Memory Row */}
        <div className={`shrink-0 grid grid-cols-5 ${compact ? 'gap-1 px-2.5 pt-1.5 pb-0.5' : 'gap-1.5 px-4 pt-2.5 pb-1'}`}>
          {[
            { label: 'MC', title: '清空记忆', action: () => setMemory(ZERO_BN), disabled: memory.isZero() },
            {
              label: 'MR',
              title: '读取记忆',
              action: () => insertToken(memory.toString()),
              disabled: memory.isZero(),
            },
            {
              label: 'M+',
              title: '记忆累加',
              action: () => {
                if (livePreview.valid) setMemory((m) => m.plus(livePreview.raw))
              },
            },
            {
              label: 'M−',
              title: '记忆累减',
              action: () => {
                if (livePreview.valid) setMemory((m) => m.minus(livePreview.raw))
              },
            },
            { label: 'Ans', title: '上回结果', action: () => insertToken(ans.toString()) },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              title={btn.title}
              disabled={btn.disabled}
              onClick={btn.action}
              className={`${
                compact ? 'py-0.5 text-[10.5px]' : 'py-1.5 text-[12px]'
              } rounded-lg font-mono font-medium bg-[var(--ui-surface-tinted)] text-[var(--ui-text-primary)] border border-[var(--ui-border-subtle)] hover:bg-[var(--ui-surface-selected)]/80 hover:text-[var(--ui-text-primary)] dark:bg-[var(--ui-surface-card)] dark:text-[var(--ui-text-secondary)] dark:border-white/[0.08] dark:hover:bg-[var(--ui-surface-selected)] dark:hover:text-white disabled:opacity-40 transition-colors`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {/* Scientific Row (Collapsible) */}
        {scientificOpen && (
          <div
            className={`shrink-0 grid grid-cols-5 @lg:grid-cols-10 ${
              compact ? 'gap-1 px-2.5 py-1' : 'gap-1.5 px-4 py-1.5'
            }`}
          >
            {[
              { label: 'sin', token: 'sin(' },
              { label: 'cos', token: 'cos(' },
              { label: 'tan', token: 'tan(' },
              { label: '√', token: '√(' },
              { label: 'x²', token: '^2' },
              { label: 'xʸ', token: '^' },
              { label: 'log', token: 'log(' },
              { label: 'ln', token: 'ln(' },
              { label: 'π', token: 'π' },
              { label: 'n!', token: '!' },
            ].map((fn) => (
              <button
                key={fn.label}
                type="button"
                onClick={() => insertToken(fn.token)}
                className={`${
                  compact ? 'py-0.5 text-[11px]' : 'py-1.5 text-[12px]'
                } rounded-lg font-mono font-medium bg-[var(--ui-surface-tinted)] text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/80 border border-[var(--ui-border-subtle)] dark:bg-[var(--ui-surface-card)] dark:text-[var(--ui-text-secondary)] dark:hover:bg-[var(--ui-surface-selected)] dark:border-white/[0.08] transition-colors`}
              >
                {fn.label}
              </button>
            ))}
          </div>
        )}

        {/* Primary Keypad Grid */}
        <div
          className={`flex-1 grid grid-cols-4 grid-rows-5 ${
            compact ? 'min-h-[168px] gap-1 p-2.5 pt-1' : 'min-h-[222px] gap-2 p-4 pt-2'
          }`}
        >
          {/* Row 1 */}
          {scientificOpen ? (
            <>
              <button type="button" onClick={handleClear} title="清空" className={opBtnClass}>
                C
              </button>
              <button type="button" onClick={() => insertToken('(')} className={fnBtnClass}>
                (
              </button>
              <button type="button" onClick={() => insertToken(')')} className={fnBtnClass}>
                )
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={handleBackspace} title="退格" className={opBtnClass}>
                <Delete className="w-4 h-4" />
              </button>
              <button type="button" onClick={handleClear} title="清空" className={opBtnClass}>
                AC
              </button>
              <button type="button" onClick={() => insertToken('%')} className={opBtnClass}>
                %
              </button>
            </>
          )}
          <button type="button" onClick={() => insertToken('÷')} className={opBtnClass}>
            ÷
          </button>

          {/* Row 2 - 4 */}
          {(
            [
              { nums: ['7', '8', '9'], op: '×' },
              { nums: ['4', '5', '6'], op: '−' },
              { nums: ['1', '2', '3'], op: '+' },
            ] as const
          ).map((row) => (
            <React.Fragment key={row.op}>
              {row.nums.map((n) => (
                <button key={n} type="button" onClick={() => insertToken(n)} className={numBtnClass}>
                  {n}
                </button>
              ))}
              <button type="button" onClick={() => insertToken(row.op)} className={opBtnClass}>
                {row.op}
              </button>
            </React.Fragment>
          ))}

          {/* Row 5 */}
          {scientificOpen ? (
            <button type="button" onClick={() => insertToken('%')} className={fnBtnClass}>
              %
            </button>
          ) : (
            <button
              type="button"
              onClick={handleToggleSign}
              title="正负号"
              className={numBtnClass}
            >
              +/−
            </button>
          )}
          <button type="button" onClick={() => insertToken('0')} className={numBtnClass}>
            0
          </button>
          <button type="button" onClick={() => insertToken('.')} className={numBtnClass}>
            .
          </button>
          {scientificOpen ? (
            <div className={`grid grid-cols-2 min-h-0 ${compact ? 'gap-1' : 'gap-1.5'}`}>
              <button
                type="button"
                onClick={handleBackspace}
                title="退格"
                className={`${
                  compact ? 'rounded-lg min-h-[28px]' : 'rounded-xl min-h-[38px]'
                } flex items-center justify-center bg-[var(--ui-surface-tinted)] text-[var(--ui-text-primary)] border border-[var(--ui-border-subtle)] hover:bg-[var(--ui-surface-selected)]/80 hover:text-[var(--ui-text-primary)] dark:bg-[var(--ui-surface-tinted)] dark:text-[var(--ui-text-secondary)] dark:border-white/[0.06] dark:hover:bg-[var(--ui-surface-selected)] dark:hover:text-white transition-colors`}
              >
                <Delete className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleEvaluate}
                title="等于"
                className={`${
                  compact ? 'rounded-lg min-h-[28px] text-[15px]' : 'rounded-xl min-h-[38px] text-[18px]'
                } flex items-center justify-center font-mono font-bold bg-[var(--ui-action-surface)] hover:bg-[var(--ui-action-pressed)] text-[var(--ui-action-on-primary)] dark:bg-[var(--ui-action-surface)] dark:hover:bg-[var(--ui-action-pressed)] dark:text-[var(--ui-action-on-primary)] shadow-2xs transition-all`}
              >
                =
              </button>
            </div>
          ) : (
            <button type="button" onClick={handleEvaluate} title="等于" className={eqBtnClass}>
              =
            </button>
          )}
        </div>
        </div>

        {/* Embedded History Drawer Overlay */}
        {embedded && showTapeOverlay && (
          <div className={`absolute inset-x-0 bottom-0 ${compact ? 'top-9' : 'top-10'} z-20 bg-white/96 dark:bg-[var(--ui-surface-card)]/96 backdrop-blur-md flex flex-col`}>
            <div className="px-3.5 py-2 border-b border-[var(--ui-border-subtle)]/80 dark:border-white/[0.07] flex items-center justify-between">
              <span className="text-[12px] font-medium text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)]">
                历史
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={clearTape}
                  disabled={tape.length === 0}
                  className="inline-flex items-center gap-1 text-[11.5px] text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>清空</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowTapeOverlay(false)}
                  className="text-[11.5px] text-[var(--ui-action-primary)] dark:text-[var(--ui-action-primary)] font-medium"
                >
                  返回
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {tape.length === 0 ? (
                <div className="h-full flex items-center justify-center text-[12px] text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">
                  暂无
                </div>
              ) : (
                tape.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setErrorMsg(null)
                      setExpression(entry.expression)
                      setShowTapeOverlay(false)
                    }}
                    className="w-full text-right px-3 py-2 rounded-lg bg-[var(--ui-background)]/80 hover:bg-[var(--ui-surface-tinted)] border border-[var(--ui-border-subtle)]/80 dark:bg-white/[0.03] dark:hover:bg-white/[0.06] dark:border-white/[0.07] transition-colors"
                  >
                    <div className="font-mono text-[12px] text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] truncate tabular-nums">
                      {entry.expression}
                    </div>
                    <div className="font-mono text-[15.5px] font-semibold text-[var(--ui-text-primary)] dark:text-[var(--ui-text-primary)] tabular-nums">
                      = {entry.result}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right Calculation Tape Panel (Standalone Single View) */}
      {!embedded && (
        <Card.Root className="@md:col-span-4 flex flex-col min-w-0 min-h-[180px] @md:min-h-0 h-full p-0 rounded-xl bg-white border border-[var(--ui-border-subtle)]/90 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[var(--ui-surface-card)] dark:border-white/[0.08] dark:shadow-none overflow-hidden">
          <div className="h-10 px-3.5 shrink-0 border-b border-[var(--ui-border-subtle)]/80 bg-[var(--ui-background)]/75 dark:border-white/[0.07] dark:bg-[var(--ui-sidebar)] flex items-center justify-between">
            <span className="text-[12px] font-medium text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)]">
              历史
            </span>
            <Button
              size="sm"
              variant="ghost"
              onPress={clearTape}
              isDisabled={tape.length === 0}
              className="h-6 px-2 gap-1 rounded-md text-[11.5px] font-medium text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white"
            >
              <Trash2 className="w-3 h-3" />
              <span>清空</span>
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {tape.length === 0 ? (
              <div className="h-full flex items-center justify-center py-12">
                <span className="text-[12px] text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)] select-none">
                  暂无
                </span>
              </div>
            ) : (
              tape.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    setErrorMsg(null)
                    setExpression(entry.expression)
                  }}
                  className="w-full text-right px-3 py-2 rounded-lg bg-[var(--ui-background)]/80 hover:bg-[var(--ui-surface-tinted)] border border-[var(--ui-border-subtle)]/80 dark:bg-white/[0.03] dark:hover:bg-white/[0.06] dark:border-white/[0.07] transition-colors"
                >
                  <div className="font-mono text-[12px] text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)] truncate tabular-nums">
                    {entry.expression}
                  </div>
                  <div className="font-mono text-[16px] font-semibold text-[var(--ui-text-primary)] dark:text-[var(--ui-text-primary)] mt-0.5 tabular-nums">
                    = {entry.result}
                  </div>
                </button>
              ))
            )}
          </div>
        </Card.Root>
      )}
      </div>
    </div>
  )
}
