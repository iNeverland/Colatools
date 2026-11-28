import { invoke } from '@tauri-apps/api/core'
import { BeijingDateParts } from './networkBeijingTime'

export interface HolidayDayEntry {
  date: string
  name: string
  isOffDay: boolean
}

interface StoredHolidayCache {
  year: number
  fetchedAt: number
  days: Record<string, HolidayDayEntry>
}

export type DayModeOverride = 'auto' | 'workday' | 'restday'

export type DayReason = 'holiday' | 'weekend' | 'makeup-workday' | 'workday'

export interface DayTypeInfo {
  isRestDay: boolean
  reason: DayReason
  holidayName?: string
  label: string
  source: 'network' | 'cache' | 'fallback'
}

const STORAGE_PREFIX = 'prism-tools-cn-holidays-v1-'
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000
const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

const memoryCache = new Map<number, { days: Record<string, HolidayDayEntry>; source: 'network' | 'cache'; fetchedAt: number }>()
const inFlightByYear = new Map<number, Promise<boolean>>()

function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  )
}

function normalizeHolidayPayload(year: number, raw: unknown): Record<string, HolidayDayEntry> | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>

  // Format 1: NateScarlet/holiday-cn
  if (Array.isArray(obj.days)) {
    const map: Record<string, HolidayDayEntry> = {}
    for (const item of obj.days) {
      if (!item || typeof item !== 'object') continue
      const entry = item as { date?: unknown; name?: unknown; isOffDay?: unknown }
      if (typeof entry.date === 'string' && typeof entry.isOffDay === 'boolean') {
        map[entry.date] = {
          date: entry.date,
          name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : '法定节假日',
          isOffDay: entry.isOffDay,
        }
      }
    }
    return map
  }

  // Format 2: timor.tech/api/holiday/year/:year
  if (obj.holiday && typeof obj.holiday === 'object' && !Array.isArray(obj.holiday)) {
    const map: Record<string, HolidayDayEntry> = {}
    for (const [key, value] of Object.entries(obj.holiday as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue
      const entry = value as { date?: unknown; name?: unknown; holiday?: unknown }
      if (typeof entry.holiday !== 'boolean') continue
      const dateStr =
        typeof entry.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.date)
          ? entry.date
          : /^\d{2}-\d{2}$/.test(key)
            ? `${year}-${key}`
            : ''
      if (!dateStr) continue
      map[dateStr] = {
        date: dateStr,
        name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : '法定节假日',
        isOffDay: entry.holiday,
      }
    }
    return map
  }

  return null
}

function readStoredCache(year: number): StoredHolidayCache | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${year}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredHolidayCache>
    if (
      parsed.year !== year ||
      typeof parsed.fetchedAt !== 'number' ||
      !parsed.days ||
      typeof parsed.days !== 'object'
    ) {
      return null
    }
    return parsed as StoredHolidayCache
  } catch {
    return null
  }
}

function writeStoredCache(year: number, days: Record<string, HolidayDayEntry>, fetchedAt: number): void {
  try {
    const payload: StoredHolidayCache = { year, fetchedAt, days }
    localStorage.setItem(`${STORAGE_PREFIX}${year}`, JSON.stringify(payload))
  } catch {
    // Ignore storage errors
  }
}

function ensureMemoryCacheLoaded(year: number) {
  if (memoryCache.has(year)) return
  const stored = readStoredCache(year)
  if (stored) {
    memoryCache.set(year, {
      days: stored.days,
      source: 'cache',
      fetchedAt: stored.fetchedAt,
    })
  }
}

async function fetchDirectHolidayCors(year: number): Promise<unknown | null> {
  const urls = [
    `https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master/${year}.json`,
    `https://fastly.jsdelivr.net/gh/NateScarlet/holiday-cn@master/${year}.json`,
  ]
  for (const url of urls) {
    try {
      const resp = await fetch(url, {
        signal: AbortSignal.timeout(4500),
        cache: 'no-store',
      })
      if (resp.ok) {
        return await resp.json()
      }
    } catch {
      // Try next source
    }
  }
  return null
}

/**
 * Syncs Chinese statutory holiday & make-up workday data for the given year.
 * Uses localStorage cache when fresh, otherwise fetches from network and updates cache.
 */
export async function syncChinaHolidays(year: number, force = false): Promise<boolean> {
  ensureMemoryCacheLoaded(year)
  const existing = memoryCache.get(year)
  if (!force && existing && Date.now() - existing.fetchedAt < CACHE_TTL_MS) {
    return true
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return Boolean(existing)
  }

  const inflight = inFlightByYear.get(year)
  if (inflight) return inflight

  const task = (async () => {
    try {
      let rawPayload: unknown = null

      if (isTauriRuntime()) {
        const text = await invoke<string>('fetch_china_holidays', { year })
        rawPayload = JSON.parse(text) as unknown
      } else {
        try {
          const resp = await fetch(`/__api/calendar/cn-holidays?year=${year}`, {
            signal: AbortSignal.timeout(5000),
            cache: 'no-store',
          })
          if (resp.ok) {
            const json = (await resp.json()) as { ok?: boolean; data?: unknown }
            if (json.ok && json.data) {
              rawPayload = json.data
            }
          }
        } catch {
          // Dev proxy unavailable; fall back to direct CORS
        }

        if (!rawPayload) {
          rawPayload = await fetchDirectHolidayCors(year)
        }
      }

      const normalized = normalizeHolidayPayload(year, rawPayload)
      if (normalized) {
        const now = Date.now()
        memoryCache.set(year, { days: normalized, source: 'network', fetchedAt: now })
        writeStoredCache(year, normalized, now)
        return true
      }
    } catch {
      // Keep existing cache or fallback to weekend detection
    }
    return Boolean(memoryCache.get(year))
  })().finally(() => {
    inFlightByYear.delete(year)
  })

  inFlightByYear.set(year, task)
  return task
}

export function formatWeekdayZh(weekday: number): string {
  return WEEKDAY_NAMES[weekday] ?? ''
}

export function getDayScheduleType(
  dateParts: BeijingDateParts,
  overrideMode: DayModeOverride = 'auto'
): DayTypeInfo {
  ensureMemoryCacheLoaded(dateParts.year)
  const yearEntry = memoryCache.get(dateParts.year)
  const holidayEntry = yearEntry?.days[dateParts.dateStr]
  const source: DayTypeInfo['source'] = yearEntry ? yearEntry.source : 'fallback'

  if (overrideMode === 'restday') {
    return {
      isRestDay: true,
      reason: holidayEntry?.isOffDay ? 'holiday' : 'weekend',
      holidayName: holidayEntry?.isOffDay ? holidayEntry.name : undefined,
      label: holidayEntry?.isOffDay ? `${holidayEntry.name}假期` : '休息日（手动）',
      source,
    }
  }

  if (overrideMode === 'workday') {
    return {
      isRestDay: false,
      reason: holidayEntry && !holidayEntry.isOffDay ? 'makeup-workday' : 'workday',
      holidayName: holidayEntry && !holidayEntry.isOffDay ? holidayEntry.name : undefined,
      label: '工作日（手动）',
      source,
    }
  }

  if (holidayEntry) {
    if (holidayEntry.isOffDay) {
      return {
        isRestDay: true,
        reason: 'holiday',
        holidayName: holidayEntry.name,
        label: `${holidayEntry.name}假期`,
        source,
      }
    }
    return {
      isRestDay: false,
      reason: 'makeup-workday',
      holidayName: holidayEntry.name,
      label: `${holidayEntry.name}调休上班`,
      source,
    }
  }

  const isWeekend = dateParts.weekday === 0 || dateParts.weekday === 6
  if (isWeekend) {
    return {
      isRestDay: true,
      reason: 'weekend',
      label: '周末休息',
      source,
    }
  }

  return {
    isRestDay: false,
    reason: 'workday',
    label: '工作日',
    source,
  }
}
