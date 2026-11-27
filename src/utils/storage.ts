import { useState, useEffect, useCallback, useRef } from 'react'

const STORAGE_SYNC_EVENT = 'prism-tools-storage-sync'

function readStoredArray<T>(
  key: string,
  isValidItem: (item: unknown) => item is T
): T[] {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isValidItem)
  } catch {
    return []
  }
}

function writeStoredArray<T>(key: string, items: T[]): void {
  try {
    if (items.length === 0) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, JSON.stringify(items))
    }
  } catch {
    // Ignore storage quota or access errors
  }
}

function removeStoredKey(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // Ignore storage access errors
  }
}

/**
 * 持久化历史记录列表到 localStorage，并同步同一窗口内打开的相同工具窗格。
 */
export function usePersistedHistory<T>(
  key: string,
  isValidItem: (item: unknown) => item is T
) {
  const validatorRef = useRef(isValidItem)
  validatorRef.current = isValidItem

  const [items, setItems] = useState<T[]>(() =>
    readStoredArray(key, validatorRef.current)
  )
  const isExternalSyncRef = useRef(false)
  const hasMountedRef = useRef(false)

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      return
    }
    if (isExternalSyncRef.current) {
      isExternalSyncRef.current = false
      return
    }

    writeStoredArray(key, items)
    queueMicrotask(() => {
      window.dispatchEvent(
        new CustomEvent<{ key: string; items: unknown[] }>(STORAGE_SYNC_EVENT, {
          detail: { key, items },
        })
      )
    })
  }, [key, items])

  useEffect(() => {
    const onLocalSync = (e: Event) => {
      const detail = (e as CustomEvent<{ key: string; items: T[] }>).detail
      if (!detail || detail.key !== key) return
      setItems((prev) => {
        if (prev === detail.items) return prev
        isExternalSyncRef.current = true
        return detail.items
      })
    }

    const onCrossTabStorage = (e: StorageEvent) => {
      if (e.key !== key) return
      isExternalSyncRef.current = true
      setItems(readStoredArray(key, validatorRef.current))
    }

    window.addEventListener(STORAGE_SYNC_EVENT, onLocalSync)
    window.addEventListener('storage', onCrossTabStorage)
    return () => {
      window.removeEventListener(STORAGE_SYNC_EVENT, onLocalSync)
      window.removeEventListener('storage', onCrossTabStorage)
    }
  }, [key])

  const clearItems = useCallback(() => {
    removeStoredKey(key)
    setItems([])
  }, [key])

  return [items, setItems, clearItems] as const
}
