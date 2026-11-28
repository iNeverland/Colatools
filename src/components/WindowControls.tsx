import React, { useEffect, useState } from 'react'
import { Minus, Square, X } from 'lucide-react'
import { getCurrentWindow } from '@tauri-apps/api/window'

export function isTauriWindowAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  )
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

export const WindowControls: React.FC = () => {
  const [isTauri] = useState<boolean>(() => isTauriWindowAvailable())
  const [isMaximized, setIsMaximized] = useState<boolean>(false)

  useEffect(() => {
    if (!isTauri) return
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
  }, [isTauri])

  if (!isTauri) return null

  const appWindow = getCurrentWindow()

  return (
    <div className="inline-flex items-center gap-1 pl-2 ml-1 border-l border-neutral-200/80 dark:border-white/[0.08] shrink-0">
      <button
        type="button"
        onClick={() => void appWindow.minimize()}
        title="最小化"
        aria-label="最小化窗口"
        className="w-7 h-7 rounded-md flex items-center justify-center text-neutral-500 hover:text-neutral-950 hover:bg-neutral-200/75 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.08] transition-colors"
      >
        <Minus className="w-3.5 h-3.5" strokeWidth={2} />
      </button>

      <button
        type="button"
        onClick={() => void appWindow.toggleMaximize()}
        title={isMaximized ? '向下还原' : '最大化'}
        aria-label={isMaximized ? '向下还原窗口' : '最大化窗口'}
        className="w-7 h-7 rounded-md flex items-center justify-center text-neutral-500 hover:text-neutral-950 hover:bg-neutral-200/75 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/[0.08] transition-colors"
      >
        {isMaximized ? (
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.35"
            aria-hidden="true"
          >
            <path d="M3.5 3.5V1.8C3.5 1.52 3.72 1.3 4 1.3H10.2C10.48 1.3 10.7 1.52 10.7 1.8V8C10.7 8.28 10.48 8.5 10.2 8.5H8.5" />
            <rect x="1.3" y="3.5" width="7.2" height="7.2" rx="0.8" />
          </svg>
        ) : (
          <Square className="w-3 h-3" strokeWidth={2} />
        )}
      </button>

      <button
        type="button"
        onClick={() => void appWindow.close()}
        title="关闭"
        aria-label="关闭窗口"
        className="w-7 h-7 rounded-md flex items-center justify-center text-neutral-500 hover:bg-rose-500 hover:text-white dark:text-neutral-400 dark:hover:bg-rose-500 dark:hover:text-white transition-colors"
      >
        <X className="w-3.5 h-3.5" strokeWidth={2} />
      </button>
    </div>
  )
}
