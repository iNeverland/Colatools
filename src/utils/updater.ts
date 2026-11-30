import { useCallback, useEffect, useRef, useState } from 'react'
import { getVersion } from '@tauri-apps/api/app'
import { relaunch } from '@tauri-apps/plugin-process'
import { check, type Update } from '@tauri-apps/plugin-updater'
import pkg from '../../package.json'

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export interface AppUpdaterState {
  appVersion: string
  updateVersion: string | null
  isUpdating: boolean
  updateProgress: number | null
  installUpdate: () => Promise<void>
}

export function useAppUpdater(): AppUpdaterState {
  const [appVersion, setAppVersion] = useState<string>(pkg.version)
  const [updateVersion, setUpdateVersion] = useState<string | null>(null)
  const [isUpdating, setIsUpdating] = useState(false)
  const [updateProgress, setUpdateProgress] = useState<number | null>(null)
  const updateRef = useRef<Update | null>(null)

  useEffect(() => {
    let cancelled = false

    const init = async () => {
      if (!isTauriRuntime()) return

      try {
        const ver = await getVersion()
        if (!cancelled && ver) setAppVersion(ver)
      } catch {
        // Ignore version lookup failure
      }

      try {
        const update = await check()
        if (!cancelled && update) {
          updateRef.current = update
          setUpdateVersion(update.version)
        }
      } catch {
        // Silent check: never bother user on network/config errors
      }
    }

    void init()
    return () => {
      cancelled = true
    }
  }, [])

  const installUpdate = useCallback(async () => {
    const update = updateRef.current
    if (!update || isUpdating) return

    setIsUpdating(true)
    setUpdateProgress(null)

    let totalBytes = 0
    let downloadedBytes = 0

    try {
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          totalBytes = event.data.contentLength ?? 0
          downloadedBytes = 0
          if (totalBytes > 0) setUpdateProgress(0)
        } else if (event.event === 'Progress') {
          downloadedBytes += event.data.chunkLength
          if (totalBytes > 0) {
            setUpdateProgress(Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)))
          }
        } else if (event.event === 'Finished') {
          setUpdateProgress(100)
        }
      })
      await relaunch()
    } catch {
      // Reset state silently if download/install fails
      setIsUpdating(false)
      setUpdateProgress(null)
    }
  }, [isUpdating])

  return {
    appVersion,
    updateVersion,
    isUpdating,
    updateProgress,
    installUpdate,
  }
}
