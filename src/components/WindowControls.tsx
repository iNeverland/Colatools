import React, { useEffect, useState } from 'react'
import { Copy, Maximize2, Minimize2, Minus, Square, X } from 'lucide-react'
import { getCurrentWindow } from '@tauri-apps/api/window'

export function isTauriWindowAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  )
}

export function isMacOS(): boolean {
  if (typeof navigator === 'undefined') return false
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    ''
  return /mac/i.test(platform) || /macintosh|mac os x/i.test(navigator.userAgent)
}

export function usesMacNativeTrafficLights(): boolean {
  return isTauriWindowAvailable() && isMacOS()
}

export function handleWindowDragMouseDown(e: React.MouseEvent<HTMLElement>): void {
  if (!isTauriWindowAvailable() || e.button !== 0) return
  const target = e.target as HTMLElement | null
  if (target?.closest('button, input, select, textarea, a, [role="group"], [data-no-drag="true"]')) {
    return
  }
  if (e.detail === 2) {
    void getCurrentWindow().toggleMaximize()
    return
  }
  void getCurrentWindow().startDragging()
}

export const MacTrafficLights: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [isTauri] = useState<boolean>(() => isTauriWindowAvailable())
  const [isMac] = useState<boolean>(() => isMacOS())
  const [isMaximized, setIsMaximized] = useState<boolean>(false)

  useEffect(() => {
    if (!isTauri || !isMac) return
    const appWindow = getCurrentWindow()
    let unlisten: (() => void) | null = null

    const syncMaximized = async () => {
      try {
        setIsMaximized(await appWindow.isMaximized())
      } catch {
        // Ignore window state query errors
      }
    }

    void syncMaximized()
    void appWindow
      .onResized(() => {
        void syncMaximized()
      })
      .then((fn) => {
        unlisten = fn
      })
      .catch(() => {})

    return () => {
      unlisten?.()
    }
  }, [isTauri, isMac])

  if (!isTauri || !isMac) return null

  const appWindow = getCurrentWindow()

  return (
    <div
      className={`group/traffic inline-flex items-center gap-1.5 shrink-0 ${className}`}
      role="group"
      aria-label="窗口控制"
    >
      <button
        type="button"
        onClick={() => void appWindow.close()}
        title="关闭"
        aria-label="关闭窗口"
        className="w-3 h-3 rounded-full bg-[#FF5F57] ring-1 ring-black/15 dark:ring-white/10 flex items-center justify-center text-[#4D0000] hover:brightness-95 active:brightness-90 transition-all"
      >
        <X
          size={8}
          strokeWidth={4}
          className="opacity-0 group-hover/traffic:opacity-100 transition-opacity"
          aria-hidden="true"
        />
      </button>

      <button
        type="button"
        onClick={() => void appWindow.minimize()}
        title="最小化"
        aria-label="最小化窗口"
        className="w-3 h-3 rounded-full bg-[#FEBC2E] ring-1 ring-black/15 dark:ring-white/10 flex items-center justify-center text-[#995700] hover:brightness-95 active:brightness-90 transition-all"
      >
        <Minus
          size={8}
          strokeWidth={4}
          className="opacity-0 group-hover/traffic:opacity-100 transition-opacity"
          aria-hidden="true"
        />
      </button>

      <button
        type="button"
        onClick={() => void appWindow.toggleMaximize()}
        title={isMaximized ? '向下还原' : '最大化'}
        aria-label={isMaximized ? '向下还原窗口' : '最大化窗口'}
        className="w-3 h-3 rounded-full bg-[#28C840] ring-1 ring-black/15 dark:ring-white/10 flex items-center justify-center text-[#006500] hover:brightness-95 active:brightness-90 transition-all"
      >
        {isMaximized ? (
          <Minimize2
            size={8}
            strokeWidth={3.5}
            className="opacity-0 group-hover/traffic:opacity-100 transition-opacity"
            aria-hidden="true"
          />
        ) : (
          <Maximize2
            size={8}
            strokeWidth={3.5}
            className="opacity-0 group-hover/traffic:opacity-100 transition-opacity"
            aria-hidden="true"
          />
        )}
      </button>
    </div>
  )
}

export const WindowControls: React.FC = () => {
  const [isTauri] = useState<boolean>(() => isTauriWindowAvailable())
  const [isMac] = useState<boolean>(() => isMacOS())
  const [isMaximized, setIsMaximized] = useState<boolean>(false)

  useEffect(() => {
    if (!isTauri || isMac) return
    const appWindow = getCurrentWindow()
    let unlisten: (() => void) | null = null

    const syncMaximized = async () => {
      try {
        setIsMaximized(await appWindow.isMaximized())
      } catch {
        // Ignore window state query errors
      }
    }

    void syncMaximized()
    void appWindow
      .onResized(() => {
        void syncMaximized()
      })
      .then((fn) => {
        unlisten = fn
      })
      .catch(() => {})

    return () => {
      unlisten?.()
    }
  }, [isTauri, isMac])

  if (!isTauri || isMac) return null

  const appWindow = getCurrentWindow()

  return (
    <div className="inline-flex items-center gap-1 pl-2 ml-1 border-l border-[var(--ui-border-subtle)]/80 dark:border-white/[0.08] shrink-0">
      <button
        type="button"
        onClick={() => void appWindow.minimize()}
        title="最小化"
        aria-label="最小化窗口"
        className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/75 dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:bg-white/[0.08] transition-colors"
      >
        <Minus className="w-3.5 h-3.5" strokeWidth={2} />
      </button>

      <button
        type="button"
        onClick={() => void appWindow.toggleMaximize()}
        title={isMaximized ? '向下还原' : '最大化'}
        aria-label={isMaximized ? '向下还原窗口' : '最大化窗口'}
        className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:bg-[var(--ui-surface-selected)]/75 dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:bg-white/[0.08] transition-colors"
      >
        {isMaximized ? (
          <Copy className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
        ) : (
          <Square className="w-3 h-3" strokeWidth={2} />
        )}
      </button>

      <button
        type="button"
        onClick={() => void appWindow.close()}
        title="关闭"
        aria-label="关闭窗口"
        className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--ui-text-placeholder)] hover:bg-rose-500 hover:text-white dark:text-[var(--ui-text-secondary)] dark:hover:bg-rose-500 dark:hover:text-white transition-colors"
      >
        <X className="w-3.5 h-3.5" strokeWidth={2} />
      </button>
    </div>
  )
}
