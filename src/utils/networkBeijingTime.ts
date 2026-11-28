import { invoke } from '@tauri-apps/api/core'

const BEIJING_UTC_OFFSET_MS = 8 * 3600 * 1000

let syncedBaseUtcMs: number | null = null
let syncedPerfMs = 0
let inFlightSync: Promise<boolean> | null = null

function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  )
}

function recordNetworkUtc(utcMs: number, rttMs: number): boolean {
  if (!Number.isFinite(utcMs) || utcMs < 1_000_000_000_000) return false
  syncedBaseUtcMs = utcMs + Math.round(rttMs / 2)
  syncedPerfMs = performance.now()
  return true
}

async function fetchDirectCorsTime(): Promise<{ utcMs: number; rttMs: number } | null> {
  try {
    const t0 = performance.now()
    const resp = await fetch('https://worldtimeapi.org/api/timezone/Asia/Shanghai', {
      signal: AbortSignal.timeout(2800),
      cache: 'no-store',
    })
    if (resp.ok) {
      const json = (await resp.json()) as { unixtime?: number }
      const t1 = performance.now()
      if (typeof json.unixtime === 'number') {
        return { utcMs: json.unixtime * 1000, rttMs: t1 - t0 }
      }
    }
  } catch {
    // Try next source
  }

  try {
    const t0 = performance.now()
    const resp = await fetch('https://timeapi.io/api/Time/current/zone?timeZone=Asia/Shanghai', {
      signal: AbortSignal.timeout(2800),
      cache: 'no-store',
    })
    if (resp.ok) {
      const json = (await resp.json()) as { dateTime?: string }
      const t1 = performance.now()
      if (typeof json.dateTime === 'string') {
        // Parse Shanghai wall-clock string explicitly as +08:00
        const ms = Date.parse(`${json.dateTime.slice(0, 23)}+08:00`)
        if (Number.isFinite(ms)) {
          return { utcMs: ms, rttMs: t1 - t0 }
        }
      }
    }
  } catch {
    // Offline or blocked
  }

  return null
}

/**
 * Syncs authoritative Beijing (UTC+8) time from the network.
 * Clears network sync state when offline so getBeijingMinutesOfDay() falls back cleanly.
 */
export async function syncNetworkBeijingTime(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    syncedBaseUtcMs = null
    return false
  }

  if (inFlightSync) return inFlightSync

  inFlightSync = (async () => {
    try {
      if (isTauriRuntime()) {
        const t0 = performance.now()
        const utcMs = await invoke<number>('fetch_network_beijing_time')
        const t1 = performance.now()
        if (recordNetworkUtc(utcMs, t1 - t0)) return true
      } else {
        // Try local Vite dev middleware first (zero CORS issues)
        try {
          const t0 = performance.now()
          const resp = await fetch('/__api/time/beijing', {
            signal: AbortSignal.timeout(3000),
            cache: 'no-store',
          })
          if (resp.ok) {
            const data = (await resp.json()) as { ok?: boolean; utcMs?: number }
            const t1 = performance.now()
            if (data.ok && typeof data.utcMs === 'number' && recordNetworkUtc(data.utcMs, t1 - t0)) {
              return true
            }
          } else if (resp.status === 503) {
            // Proxy explicitly failed all upstream network probes -> offline
            syncedBaseUtcMs = null
            return false
          }
        } catch {
          // Dev proxy unavailable (e.g. static build), try direct CORS endpoints
        }

        const direct = await fetchDirectCorsTime()
        if (direct && recordNetworkUtc(direct.utcMs, direct.rttMs)) {
          return true
        }
      }
    } catch {
      // Fall through to offline fallback
    }

    syncedBaseUtcMs = null
    return false
  })().finally(() => {
    inFlightSync = null
  })

  return inFlightSync
}

export function clearNetworkBeijingTime(): void {
  syncedBaseUtcMs = null
}

export function isUsingNetworkBeijingTime(): boolean {
  return syncedBaseUtcMs !== null && (typeof navigator === 'undefined' || navigator.onLine !== false)
}

export interface BeijingDateParts {
  year: number
  month: number
  day: number
  /** 0 = Sunday, 1 = Monday, ..., 6 = Saturday */
  weekday: number
  /** YYYY-MM-DD */
  dateStr: string
}

/**
 * Returns current Beijing (UTC+8) calendar date parts.
 */
export function getBeijingDateParts(): BeijingDateParts {
  const utcMs = isUsingNetworkBeijingTime()
    ? syncedBaseUtcMs! + (performance.now() - syncedPerfMs)
    : Date.now()

  const beijingNow = new Date(utcMs + BEIJING_UTC_OFFSET_MS)
  const year = beijingNow.getUTCFullYear()
  const month = beijingNow.getUTCMonth() + 1
  const day = beijingNow.getUTCDate()
  const weekday = beijingNow.getUTCDay()
  const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return { year, month, day, weekday, dateStr }
}

/**
 * Returns current Beijing (UTC+8) time in minutes from 00:00.
 * Uses synced network time advanced by monotonic performance.now() when online,
 * and falls back to local Date.now() + 8h only when offline / unreachable.
 */
export function getBeijingMinutesOfDay(): number {
  const utcMs = isUsingNetworkBeijingTime()
    ? syncedBaseUtcMs! + (performance.now() - syncedPerfMs)
    : Date.now()

  const beijingNow = new Date(utcMs + BEIJING_UTC_OFFSET_MS)
  return (
    beijingNow.getUTCHours() * 60 +
    beijingNow.getUTCMinutes() +
    beijingNow.getUTCSeconds() / 60 +
    beijingNow.getUTCMilliseconds() / 60000
  )
}
