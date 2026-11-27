import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Delete, Copy, Check, Trash2, History } from 'lucide-react'

type AngleMode = 'DEG' | 'RAD'

interface TapeEntry {
  id: string
  expression: string
  result: string
}

// Safe Recursive-Descent Scientific Expression Parser
function evaluateMathExpression(
  rawExpr: string,
  angleMode: AngleMode,
  ansValue: number
): number {
  let expr = rawExpr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '')

  if (!expr) return NaN

  // Tokenize numbers, identifiers, operators, parens
  type Token =
    | { type: 'num'; value: number }
    | { type: 'op'; value: string }
    | { type: 'lparen' }
    | { type: 'rparen' }
    | { type: 'ident'; value: string }

  const tokens: Token[] = []
  let i = 0
  while (i < expr.length) {
    const ch = expr[i]
    if (/[0-9.]/.test(ch)) {
      let numStr = ''
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        numStr += expr[i++]
      }
      if ((numStr.match(/\./g) || []).length > 1) throw new Error('数字格式有误')
      const val = parseFloat(numStr)
      if (Number.isNaN(val)) throw new Error('数字格式有误')
      tokens.push({ type: 'num', value: val })
    } else if (ch === 'π') {
      tokens.push({ type: 'num', value: Math.PI })
      i++
    } else if (/[a-zA-Z√]/.test(ch)) {
      if (ch === '√') {
        tokens.push({ type: 'ident', value: 'sqrt' })
        i++
      } else {
        let id = ''
        while (i < expr.length && /[a-zA-Z]/.test(expr[i])) {
          id += expr[i++]
        }
        const lower = id.toLowerCase()
        if (lower === 'pi') {
          tokens.push({ type: 'num', value: Math.PI })
        } else if (lower === 'e') {
          tokens.push({ type: 'num', value: Math.E })
        } else if (lower === 'ans') {
          tokens.push({ type: 'num', value: ansValue })
        } else {
          tokens.push({ type: 'ident', value: lower })
        }
      }
    } else if (ch === '(') {
      tokens.push({ type: 'lparen' })
      i++
    } else if (ch === ')') {
      tokens.push({ type: 'rparen' })
      i++
    } else if ('+-*/^%!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch })
      i++
    } else {
      throw new Error(`无法识别的符号：${ch}`)
    }
  }

  // Insert implicit multiplication: e.g. 2(3), 2pi, )2, )(, 2sin(30)
  const normalized: Token[] = []
  for (let idx = 0; idx < tokens.length; idx++) {
    const curr = tokens[idx]
    const prev = normalized[normalized.length - 1]
    if (prev) {
      const prevEndsValue =
        prev.type === 'num' ||
        prev.type === 'rparen' ||
        (prev.type === 'op' && (prev.value === '!' || prev.value === '%'))
      const currStartsValue =
        curr.type === 'lparen' || curr.type === 'ident' || curr.type === 'num'
      const bothNums = prev.type === 'num' && curr.type === 'num'
      // e.g. 2π becomes two num tokens -> implicit *
      if (prevEndsValue && currStartsValue) {
        if (!bothNums || prev.value === Math.PI || curr.value === Math.PI || prev.value === Math.E || curr.value === Math.E) {
          normalized.push({ type: 'op', value: '*' })
        }
      }
    }
    normalized.push(curr)
  }

  let pos = 0
  const peek = () => normalized[pos]
  const consume = () => normalized[pos++]

  const toRad = (v: number) => (angleMode === 'DEG' ? (v * Math.PI) / 180 : v)

  const factorial = (n: number): number => {
    if (n < 0 || !Number.isInteger(n) || n > 170) throw new Error('超出阶乘定义域')
    let res = 1
    for (let k = 2; k <= n; k++) res *= k
    return res
  }

  function parseAddSub(): number {
    let left = parseMulDiv()
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { type: 'op'; value: string }).value
      const right = parseMulDiv()
      left = op === '+' ? left + right : left - right
    }
    return left
  }

  function parseMulDiv(): number {
    let left = parsePower()
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[*/]$/)) {
      const op = (consume() as { type: 'op'; value: string }).value
      const right = parsePower()
      if (op === '/' && right === 0) throw new Error('除数不能为零')
      left = op === '*' ? left * right : left / right
    }
    return left
  }

  function parsePower(): number {
    const base = parseUnary()
    if (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '^') {
      consume()
      const exp = parsePower() // right-associative
      return Math.pow(base, exp)
    }
    return base
  }

  function parseUnary(): number {
    const t = peek()
    if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume()
      const val = parseUnary()
      return t.value === '-' ? -val : val
    }
    return parsePostfix()
  }

  function parsePostfix(): number {
    let val = parsePrimary()
    while (peek()?.type === 'op' && ((peek() as { type: 'op'; value: string }).value === '!' || (peek() as { type: 'op'; value: string }).value === '%')) {
      const op = (consume() as { type: 'op'; value: string }).value
      if (op === '!') val = factorial(val)
      if (op === '%') val = val / 100
    }
    return val
  }

  function parsePrimary(): number {
    const t = peek()
    if (!t) throw new Error('算式尚未输入完整')

    if (t.type === 'num') {
      consume()
      return t.value
    }

    if (t.type === 'ident') {
      consume()
      const arg = parsePrimary()
      switch (t.value) {
        case 'sin':
          return Math.sin(toRad(arg))
        case 'cos':
          return Math.cos(toRad(arg))
        case 'tan':
          return Math.tan(toRad(arg))
        case 'sqrt':
          if (arg < 0) throw new Error('负数无法开平方')
          return Math.sqrt(arg)
        case 'log':
          if (arg <= 0) throw new Error('对数真数须大于零')
          return Math.log10(arg)
        case 'ln':
          if (arg <= 0) throw new Error('对数真数须大于零')
          return Math.log(arg)
        case 'abs':
          return Math.abs(arg)
        default:
          throw new Error(`未知函数：${t.value}`)
      }
    }

    if (t.type === 'lparen') {
      consume()
      const val = parseAddSub()
      if (peek()?.type === 'rparen') {
        consume()
      }
      // Allow unclosed trailing paren for live preview smoothness
      return val
    }

    throw new Error('算式语法错误')
  }

  const result = parseAddSub()
  if (pos < normalized.length) {
    throw new Error('算式末尾存在多余符号')
  }
  // Clean floating point noise like sin(180) = 1.2246e-16 or 0.1 + 0.2
  if (Math.abs(result) < 1e-14) return 0
  return Number(parseFloat(result.toPrecision(12)))
}

function formatResult(num: number): string {
  if (!Number.isFinite(num)) return '计算溢出'
  if (Math.abs(num) >= 1e12 || (Math.abs(num) > 0 && Math.abs(num) < 1e-7)) {
    return num.toExponential(6).replace(/\.?0+e/, 'e')
  }
  return num.toLocaleString('en-US', { maximumFractionDigits: 10 })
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
  const [scientificOpen, setScientificOpen] = useState<boolean>(!compact)
  const [showTapeOverlay, setShowTapeOverlay] = useState<boolean>(false)
  const [memory, setMemory] = useState<number>(0)
  const [ans, setAns] = useState<number>(0)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [copiedResult, setCopiedResult] = useState<boolean>(false)
  const [tape, setTape] = useState<TapeEntry[]>([])

  useEffect(() => {
    setScientificOpen(!compact)
  }, [compact])

  const livePreview = useMemo(() => {
    if (!expression.trim()) return { valid: true, formatted: '0', raw: 0 }
    try {
      const val = evaluateMathExpression(expression, angleMode, ans)
      if (Number.isNaN(val) || !Number.isFinite(val)) {
        return { valid: false, formatted: '', raw: NaN }
      }
      return { valid: true, formatted: formatResult(val), raw: val }
    } catch {
      return { valid: false, formatted: '', raw: NaN }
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

  const handleEvaluate = useCallback(() => {
    if (!expression.trim()) return
    try {
      const val = evaluateMathExpression(expression, angleMode, ans)
      if (!Number.isFinite(val)) {
        setErrorMsg('数值超出计算范围')
        return
      }
      const formatted = formatResult(val)
      const rawCleaned = String(val)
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
    const textToCopy = livePreview.valid ? String(livePreview.raw) : expression
    if (!textToCopy) return
    await navigator.clipboard.writeText(textToCopy)
    setCopiedResult(true)
    setTimeout(() => setCopiedResult(false), 1500)
  }

  const keyHeightClass = compact ? 'py-1.5 text-[15px] rounded-lg' : 'py-3 text-[17px] rounded-xl'

  return (
    <div
      className={`@container h-full min-h-0 grid grid-cols-1 ${
        embedded ? '' : '@3xl:grid-cols-12 gap-4'
      }`}
    >
      {/* Main Calculator Deck */}
      <div
        className={`${
          embedded
            ? 'bg-transparent'
            : '@3xl:col-span-8 rounded-2xl bg-[#151820] border border-white/[0.10] shadow-2xs'
        } relative flex flex-col min-h-0 h-full overflow-hidden`}
      >
        {/* Mode Bar */}
        <div
          className={`${
            compact ? 'h-9 px-3' : 'h-11 px-4'
          } shrink-0 border-b border-white/[0.08] flex items-center justify-between bg-[#12151C]`}
        >
          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-lg p-0.5 bg-[#1B1F2A] border border-white/[0.08]">
              {(
                [
                  { id: 'DEG', label: '角度' },
                  { id: 'RAD', label: '弧度' },
                ] as { id: AngleMode; label: string }[]
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setAngleMode(mode.id)}
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-md transition-all ${
                    angleMode === mode.id
                      ? 'bg-[#06B6D4]/18 text-[#22D3EE] ring-1 ring-[#06B6D4]/30 shadow-2xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setScientificOpen((v) => !v)}
              className={`px-2 py-0.5 text-[11px] font-medium rounded-lg border transition-colors ${
                scientificOpen
                  ? 'bg-[#06B6D4]/16 border-[#06B6D4]/40 text-[#22D3EE]'
                  : 'bg-[#1B1F2A] border-white/[0.10] text-slate-300 hover:text-white'
              }`}
            >
              科学
            </button>

            {memory !== 0 && (
              <span className="px-2 py-0.5 rounded-md bg-[#F43F5E]/16 text-[#FDA4AF] ring-1 ring-[#F43F5E]/35 text-[11px] font-mono font-medium">
                M {formatResult(memory)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            {embedded && (
              <button
                type="button"
                onClick={() => setShowTapeOverlay((v) => !v)}
                title="历史记录"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium transition-colors ${
                  showTapeOverlay
                    ? 'bg-[#F43F5E]/16 text-[#FDA4AF]'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                {tape.length > 0 && <span className="font-mono">{tape.length}</span>}
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyResult}
              title="复制结果"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium text-slate-300 hover:text-[#22D3EE] hover:bg-[#06B6D4]/12 transition-colors"
            >
              {copiedResult ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#22D3EE]" />
                  <span className="text-[#22D3EE]">已复制</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> 复制
                </>
              )}
            </button>
          </div>
        </div>

        {/* Expression & Live Result Display */}
        <div
          className={`${
            compact ? 'px-4 py-2 min-h-[72px]' : 'px-5 py-4 min-h-[108px]'
          } shrink-0 border-b border-white/[0.08] flex flex-col justify-end`}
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
              compact ? 'text-[15px]' : 'text-[18px]'
            } text-slate-300 bg-transparent focus:outline-none placeholder:text-[#8695AC] tabular-nums`}
          />

          <div
            className={`mt-0.5 text-right font-mono ${
              compact ? 'text-[24px]' : 'text-[32px] sm:text-[36px]'
            } font-semibold tracking-tight tabular-nums truncate ${
              errorMsg
                ? 'text-[#FB7185] !text-[15px] font-sans'
                : 'text-white'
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
        <div className={`shrink-0 grid grid-cols-5 gap-1.5 ${compact ? 'px-3 pt-2 pb-0.5' : 'px-4 pt-2.5 pb-1'}`}>
          {[
            { label: 'MC', title: '清空记忆', action: () => setMemory(0), disabled: memory === 0 },
            {
              label: 'MR',
              title: '读取记忆',
              action: () => insertToken(String(memory)),
              disabled: memory === 0,
            },
            {
              label: 'M+',
              title: '记忆累加',
              action: () => {
                if (livePreview.valid) setMemory((m) => m + livePreview.raw)
              },
            },
            {
              label: 'M−',
              title: '记忆累减',
              action: () => {
                if (livePreview.valid) setMemory((m) => m - livePreview.raw)
              },
            },
            { label: 'Ans', title: '上回结果', action: () => insertToken(String(ans)) },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              title={btn.title}
              disabled={btn.disabled}
              onClick={btn.action}
              className={`${
                compact ? 'py-1 text-[11px]' : 'py-1.5 text-[12px]'
              } rounded-lg font-mono font-medium bg-[#1A1E28] text-slate-200 border border-white/[0.06] hover:bg-[#222735] hover:text-white disabled:opacity-40 transition-colors`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {/* Scientific Row (Collapsible) */}
        {scientificOpen && (
          <div
            className={`shrink-0 grid grid-cols-5 @lg:grid-cols-10 gap-1.5 ${
              compact ? 'px-3 py-1' : 'px-4 py-1.5'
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
                  compact ? 'py-1 text-[11.5px]' : 'py-1.5 text-[12px]'
                } rounded-lg font-mono font-medium bg-[#181C26] text-[#22D3EE] hover:bg-[#06B6D4]/16 border border-white/[0.08] transition-colors`}
              >
                {fn.label}
              </button>
            ))}
          </div>
        )}

        {/* Primary Keypad Grid */}
        <div
          className={`flex-1 min-h-0 grid grid-cols-4 grid-rows-5 ${
            compact ? 'gap-1.5 p-3 pt-1.5' : 'gap-2 p-4 pt-2'
          }`}
        >
          {/* Row 1 */}
          <button
            type="button"
            onClick={handleClear}
            title="清空"
            className={`${keyHeightClass} font-mono font-semibold bg-[#F43F5E]/16 text-[#FDA4AF] hover:bg-[#F43F5E]/26 border border-[#F43F5E]/30 transition-colors`}
          >
            C
          </button>
          <button
            type="button"
            onClick={() => insertToken('(')}
            className={`${keyHeightClass} font-mono font-medium bg-[#1D222F] text-slate-200 hover:bg-[#252B3B] transition-colors`}
          >
            (
          </button>
          <button
            type="button"
            onClick={() => insertToken(')')}
            className={`${keyHeightClass} font-mono font-medium bg-[#1D222F] text-slate-200 hover:bg-[#252B3B] transition-colors`}
          >
            )
          </button>
          <button
            type="button"
            onClick={() => insertToken('÷')}
            className={`${keyHeightClass} font-mono font-semibold bg-[#06B6D4]/14 text-[#22D3EE] hover:bg-[#06B6D4]/24 border border-[#06B6D4]/20 transition-colors`}
          >
            ÷
          </button>

          {/* Row 2 */}
          {['7', '8', '9'].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => insertToken(n)}
              className={`${keyHeightClass} font-mono font-medium bg-[#181C26] text-slate-100 border border-white/[0.08] hover:bg-[#202532] transition-colors tabular-nums`}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            onClick={() => insertToken('×')}
            className={`${keyHeightClass} font-mono font-semibold bg-[#06B6D4]/14 text-[#22D3EE] hover:bg-[#06B6D4]/24 border border-[#06B6D4]/20 transition-colors`}
          >
            ×
          </button>

          {/* Row 3 */}
          {['4', '5', '6'].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => insertToken(n)}
              className={`${keyHeightClass} font-mono font-medium bg-[#181C26] text-slate-100 border border-white/[0.08] hover:bg-[#202532] transition-colors tabular-nums`}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            onClick={() => insertToken('−')}
            className={`${keyHeightClass} font-mono font-semibold bg-[#06B6D4]/14 text-[#22D3EE] hover:bg-[#06B6D4]/24 border border-[#06B6D4]/20 transition-colors`}
          >
            −
          </button>

          {/* Row 4 */}
          {['1', '2', '3'].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => insertToken(n)}
              className={`${keyHeightClass} font-mono font-medium bg-[#181C26] text-slate-100 border border-white/[0.08] hover:bg-[#202532] transition-colors tabular-nums`}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            onClick={() => insertToken('+')}
            className={`${keyHeightClass} font-mono font-semibold bg-[#06B6D4]/14 text-[#22D3EE] hover:bg-[#06B6D4]/24 border border-[#06B6D4]/20 transition-colors`}
          >
            +
          </button>

          {/* Row 5 */}
          <button
            type="button"
            onClick={() => insertToken('%')}
            className={`${keyHeightClass} font-mono font-medium bg-[#1D222F] text-slate-200 hover:bg-[#252B3B] transition-colors`}
          >
            %
          </button>
          <button
            type="button"
            onClick={() => insertToken('0')}
            className={`${keyHeightClass} font-mono font-medium bg-[#181C26] text-slate-100 border border-white/[0.08] hover:bg-[#202532] transition-colors tabular-nums`}
          >
            0
          </button>
          <button
            type="button"
            onClick={() => insertToken('.')}
            className={`${keyHeightClass} font-mono font-semibold bg-[#181C26] text-slate-100 border border-white/[0.08] hover:bg-[#202532] transition-colors`}
          >
            .
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleBackspace}
              title="退格"
              className={`${
                compact ? 'rounded-lg' : 'rounded-xl'
              } flex items-center justify-center bg-[#1D222F] text-slate-200 hover:text-[#FDA4AF] hover:bg-[#F43F5E]/18 transition-colors`}
            >
              <Delete className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleEvaluate}
              title="等于"
              className={`${
                compact ? 'rounded-lg text-[16px]' : 'rounded-xl text-[18px]'
              } font-mono font-bold bg-[#06B6D4] hover:bg-[#22D3EE] text-[#041014] shadow-[0_2px_12px_rgba(6,182,212,0.28)] transition-all`}
            >
              =
            </button>
          </div>
        </div>

        {/* Embedded History Drawer Overlay */}
        {embedded && showTapeOverlay && (
          <div className="absolute inset-x-0 bottom-0 top-10 z-20 bg-[#151820]/96 backdrop-blur-md flex flex-col">
            <div className="px-4 py-2 border-b border-white/[0.08] flex items-center justify-between">
              <span className="text-[12px] font-medium text-slate-300">
                历史
              </span>
              <div className="flex items-center gap-2">
                {tape.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTape([])}
                    className="text-[11.5px] text-[#FB7185] hover:underline"
                  >
                    清空
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowTapeOverlay(false)}
                  className="text-[11.5px] text-[#22D3EE] font-medium"
                >
                  返回
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {tape.length === 0 ? (
                <div className="h-full flex items-center justify-center text-[12.5px] text-[#8695AC]">
                  暂无记录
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
                    className="w-full text-right px-3 py-2 rounded-xl bg-[#1A1E28] hover:bg-[#202532] border border-white/[0.08] transition-colors"
                  >
                    <div className="font-mono text-[12px] text-slate-400 truncate tabular-nums">
                      {entry.expression}
                    </div>
                    <div className="font-mono text-[16px] font-semibold text-slate-100 tabular-nums">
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
        <div className="@3xl:col-span-4 flex flex-col w-[1002px] min-h-[180px] rounded-2xl bg-[#151820] border border-white/[0.10] shadow-2xs overflow-hidden">
          <div className="h-11 px-4 shrink-0 border-b border-white/[0.08] flex items-center justify-between bg-[#12151C]">
            <span className="text-[12.5px] font-medium text-slate-300">
              历史
            </span>
            {tape.length > 0 && (
              <button
                type="button"
                onClick={() => setTape([])}
                className="p-1 rounded-md text-[#8695AC] hover:text-[#FB7185] hover:bg-[#F43F5E]/12 transition-colors"
                title="清空"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {tape.length === 0 ? (
              <div className="h-full flex items-center justify-center py-12">
                <span className="text-[12.5px] text-[#8695AC] select-none">
                  暂无记录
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
                  className="w-full text-right px-3.5 py-2.5 rounded-xl bg-[#1A1E28] hover:bg-[#202532] border border-white/[0.08] transition-colors"
                >
                  <div className="font-mono text-[12px] text-slate-400 truncate tabular-nums">
                    {entry.expression}
                  </div>
                  <div className="font-mono text-[17px] font-semibold text-slate-100 mt-0.5 tabular-nums">
                    = {entry.result}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
