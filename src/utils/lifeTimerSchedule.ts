export type ActId =
  | 'morning-apartment'
  | 'morning-subway'
  | 'office'
  | 'evening-subway'
  | 'night-apartment'
  | 'rest-gaming'

export interface ScheduleConfig {
  wakeTime: string
  workStartTime: string
  workEndTime: string
  homeTime: string
  sleepTime: string
}

export interface ActInfo {
  id: ActId
  isSleepPhase: boolean
  isOvertime: boolean
  isLampOn: boolean
  /** Progress within current act [0..1] */
  actProgress: number
}

export const DEFAULT_SCHEDULE: ScheduleConfig = {
  wakeTime: '07:00',
  workStartTime: '09:30',
  workEndTime: '18:30',
  homeTime: '19:30',
  sleepTime: '23:00',
}

export const SCHEDULE_STORAGE_KEY = 'prism-tools-life-timer-schedule'

export const TRACK_WIDTH = 176
export const TRACK_HEIGHT = 50

// Exact X-axis act boundaries (sum: 49 + 25 + 28 + 25 + 49 = 176)
export const BOUNDARY_MORNING_SUBWAY = 49
export const BOUNDARY_OFFICE = 74
export const BOUNDARY_EVENING_SUBWAY = 102
export const BOUNDARY_NIGHT_APARTMENT = 127
export const BOUNDARY_SLEEP = 151

export function parseTimeToMinutes(timeStr: string, fallback = 420): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim())
  if (!match) return fallback
  const h = Number(match[1])
  const m = Number(match[2])
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return fallback
  }
  return h * 60 + m
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const norm = ((Math.floor(totalMinutes + 1e-6) % 1440) + 1440) % 1440
  const h = Math.floor(norm / 60)
  const m = norm % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function loadStoredSchedule(): ScheduleConfig {
  try {
    const raw = localStorage.getItem(SCHEDULE_STORAGE_KEY)
    if (!raw) return DEFAULT_SCHEDULE
    const parsed = JSON.parse(raw) as Partial<ScheduleConfig>
    return {
      wakeTime: typeof parsed.wakeTime === 'string' ? parsed.wakeTime : DEFAULT_SCHEDULE.wakeTime,
      workStartTime:
        typeof parsed.workStartTime === 'string'
          ? parsed.workStartTime
          : DEFAULT_SCHEDULE.workStartTime,
      workEndTime:
        typeof parsed.workEndTime === 'string' ? parsed.workEndTime : DEFAULT_SCHEDULE.workEndTime,
      homeTime: typeof parsed.homeTime === 'string' ? parsed.homeTime : DEFAULT_SCHEDULE.homeTime,
      sleepTime:
        typeof parsed.sleepTime === 'string' ? parsed.sleepTime : DEFAULT_SCHEDULE.sleepTime,
    }
  } catch {
    return DEFAULT_SCHEDULE
  }
}

export function saveStoredSchedule(schedule: ScheduleConfig): void {
  try {
    localStorage.setItem(SCHEDULE_STORAGE_KEY, JSON.stringify(schedule))
  } catch {
    // Ignore storage errors
  }
}

export interface NormalizedMilestones {
  /** All offsets in minutes relative to wakeTime [0..1440] */
  wakeMin: number
  morningEndOffset: number
  workStartOffset: number
  workEndOffset: number
  homeOffset: number
  sleepOffset: number
  nextWakeOffset: number
}

/**
 * Normalizes the 5 user schedule inputs into a strictly monotonic 24h sequence
 * anchored at wakeTime = 0 offset and nextWake = 1440 offset.
 */
export function normalizeSchedule(schedule: ScheduleConfig): NormalizedMilestones {
  const wakeMin = parseTimeToMinutes(schedule.wakeTime, 420)
  const rawWorkStart = parseTimeToMinutes(schedule.workStartTime, 570)
  const rawWorkEnd = parseTimeToMinutes(schedule.workEndTime, 1110)
  const rawHome = parseTimeToMinutes(schedule.homeTime, 1170)
  const rawSleep = parseTimeToMinutes(schedule.sleepTime, 1380)

  const toRel = (m: number) => ((m - wakeMin) % 1440 + 1440) % 1440

  const morningEndOffset = 30
  let workStartOffset = toRel(rawWorkStart)
  if (workStartOffset <= morningEndOffset + 5) {
    workStartOffset = morningEndOffset + 30
  }

  let workEndOffset = toRel(rawWorkEnd)
  if (workEndOffset <= workStartOffset + 5) {
    workEndOffset = Math.min(1410, workStartOffset + 60)
  }

  let homeOffset = toRel(rawHome)
  if (homeOffset <= workEndOffset + 5) {
    homeOffset = Math.min(1420, workEndOffset + 30)
  }

  let sleepOffset = toRel(rawSleep)
  if (sleepOffset <= homeOffset + 5 || sleepOffset >= 1435) {
    sleepOffset = Math.min(1430, homeOffset + 60)
  }

  return {
    wakeMin,
    morningEndOffset,
    workStartOffset,
    workEndOffset,
    homeOffset,
    sleepOffset,
    nextWakeOffset: 1440,
  }
}

export function wrapTrackX(x: number): number {
  return ((x % TRACK_WIDTH) + TRACK_WIDTH) % TRACK_WIDTH
}

/**
 * Maps real-world time (minutes from 00:00, may include fractional seconds)
 * to track X coordinate in [0, 176).
 */
export function minutesToTrackX(minutesOfDay: number, schedule: ScheduleConfig): number {
  const m = normalizeSchedule(schedule)
  const rel = ((minutesOfDay - m.wakeMin) % 1440 + 1440) % 1440

  if (rel < m.morningEndOffset) {
    return (rel / m.morningEndOffset) * BOUNDARY_MORNING_SUBWAY
  }
  if (rel < m.workStartOffset) {
    const t = (rel - m.morningEndOffset) / (m.workStartOffset - m.morningEndOffset)
    return BOUNDARY_MORNING_SUBWAY + t * (BOUNDARY_OFFICE - BOUNDARY_MORNING_SUBWAY)
  }
  if (rel < m.workEndOffset) {
    const t = (rel - m.workStartOffset) / (m.workEndOffset - m.workStartOffset)
    return BOUNDARY_OFFICE + t * (BOUNDARY_EVENING_SUBWAY - BOUNDARY_OFFICE)
  }
  if (rel < m.homeOffset) {
    const t = (rel - m.workEndOffset) / (m.homeOffset - m.workEndOffset)
    return BOUNDARY_EVENING_SUBWAY + t * (BOUNDARY_NIGHT_APARTMENT - BOUNDARY_EVENING_SUBWAY)
  }
  if (rel < m.sleepOffset) {
    const t = (rel - m.homeOffset) / (m.sleepOffset - m.homeOffset)
    return BOUNDARY_NIGHT_APARTMENT + t * (BOUNDARY_SLEEP - BOUNDARY_NIGHT_APARTMENT)
  }
  const t = (rel - m.sleepOffset) / (m.nextWakeOffset - m.sleepOffset)
  return wrapTrackX(BOUNDARY_SLEEP + t * (TRACK_WIDTH - BOUNDARY_SLEEP))
}

/**
 * Inverse mapping: converts track X in [0, 176) to minutes from 00:00.
 */
export function trackXToMinutes(x: number, schedule: ScheduleConfig): number {
  const m = normalizeSchedule(schedule)
  const wx = wrapTrackX(x)

  let offset = 0
  if (wx < BOUNDARY_MORNING_SUBWAY) {
    const t = wx / BOUNDARY_MORNING_SUBWAY
    offset = t * m.morningEndOffset
  } else if (wx < BOUNDARY_OFFICE) {
    const t = (wx - BOUNDARY_MORNING_SUBWAY) / (BOUNDARY_OFFICE - BOUNDARY_MORNING_SUBWAY)
    offset = m.morningEndOffset + t * (m.workStartOffset - m.morningEndOffset)
  } else if (wx < BOUNDARY_EVENING_SUBWAY) {
    const t = (wx - BOUNDARY_OFFICE) / (BOUNDARY_EVENING_SUBWAY - BOUNDARY_OFFICE)
    offset = m.workStartOffset + t * (m.workEndOffset - m.workStartOffset)
  } else if (wx < BOUNDARY_NIGHT_APARTMENT) {
    const t = (wx - BOUNDARY_EVENING_SUBWAY) / (BOUNDARY_NIGHT_APARTMENT - BOUNDARY_EVENING_SUBWAY)
    offset = m.workEndOffset + t * (m.homeOffset - m.workEndOffset)
  } else if (wx < BOUNDARY_SLEEP) {
    const t = (wx - BOUNDARY_NIGHT_APARTMENT) / (BOUNDARY_SLEEP - BOUNDARY_NIGHT_APARTMENT)
    offset = m.homeOffset + t * (m.sleepOffset - m.homeOffset)
  } else {
    const t = (wx - BOUNDARY_SLEEP) / (TRACK_WIDTH - BOUNDARY_SLEEP)
    offset = m.sleepOffset + t * (m.nextWakeOffset - m.sleepOffset)
  }

  return ((m.wakeMin + offset) % 1440 + 1440) % 1440
}

export interface MilestoneCountdown {
  label: string
  remainingMinutes: number
  formattedDuration: string
}

/**
 * Computes the next upcoming milestone from the 5 user schedule targets
 * and returns the formatted remaining duration (e.g. "7h30m").
 */
export function getNextMilestoneCountdown(
  minutesOfDay: number,
  schedule: ScheduleConfig
): MilestoneCountdown {
  const m = normalizeSchedule(schedule)
  // Align with displayed HH:MM (floor seconds) so countdown matches the visible clock
  const flooredMin = ((Math.floor(minutesOfDay + 1e-6) % 1440) + 1440) % 1440
  const rel = ((flooredMin - m.wakeMin) % 1440 + 1440) % 1440

  let label = '起床'
  let remainingMinutes = 1440 - rel

  if (rel < m.workStartOffset) {
    label = '上班'
    remainingMinutes = m.workStartOffset - rel
  } else if (rel < m.workEndOffset) {
    label = '下班'
    remainingMinutes = m.workEndOffset - rel
  } else if (rel < m.homeOffset) {
    label = '到家'
    remainingMinutes = m.homeOffset - rel
  } else if (rel < m.sleepOffset) {
    label = '睡觉'
    remainingMinutes = m.sleepOffset - rel
  }

  const safeMins = Math.max(1, Math.round(remainingMinutes))
  const hours = Math.floor(safeMins / 60)
  const mins = safeMins % 60
  const formattedDuration =
    hours > 0 ? (mins > 0 ? `${hours}h${mins}min` : `${hours}h`) : `${mins}min`

  return {
    label,
    remainingMinutes: safeMins,
    formattedDuration,
  }
}

export function getActInfo(
  x: number,
  minutesOfDay: number,
  schedule: ScheduleConfig
): ActInfo {
  const wx = wrapTrackX(x)
  const normMin = ((minutesOfDay % 1440) + 1440) % 1440
  const m = normalizeSchedule(schedule)
  const rel = ((normMin - m.wakeMin) % 1440 + 1440) % 1440

  if (wx < BOUNDARY_MORNING_SUBWAY) {
    const progress = wx / BOUNDARY_MORNING_SUBWAY
    return {
      id: 'morning-apartment',
      isSleepPhase: false,
      isOvertime: false,
      isLampOn: false,
      actProgress: progress,
    }
  }

  if (wx < BOUNDARY_OFFICE) {
    const progress = (wx - BOUNDARY_MORNING_SUBWAY) / (BOUNDARY_OFFICE - BOUNDARY_MORNING_SUBWAY)
    return {
      id: 'morning-subway',
      isSleepPhase: false,
      isOvertime: false,
      isLampOn: false,
      actProgress: progress,
    }
  }

  if (wx < BOUNDARY_EVENING_SUBWAY) {
    const progress = (wx - BOUNDARY_OFFICE) / (BOUNDARY_EVENING_SUBWAY - BOUNDARY_OFFICE)
    const isLampOn = normMin >= 17 * 60 || normMin < m.wakeMin
    const isOvertime = normMin >= 18 * 60 || progress >= 0.78
    return {
      id: 'office',
      isSleepPhase: false,
      isOvertime,
      isLampOn,
      actProgress: progress,
    }
  }

  if (wx < BOUNDARY_NIGHT_APARTMENT) {
    const progress =
      (wx - BOUNDARY_EVENING_SUBWAY) / (BOUNDARY_NIGHT_APARTMENT - BOUNDARY_EVENING_SUBWAY)
    return {
      id: 'evening-subway',
      isSleepPhase: false,
      isOvertime: false,
      isLampOn: true,
      actProgress: progress,
    }
  }

  const isSleepPhase = wx >= BOUNDARY_SLEEP || rel >= m.sleepOffset
  const progress = (wx - BOUNDARY_NIGHT_APARTMENT) / (TRACK_WIDTH - BOUNDARY_NIGHT_APARTMENT)
  return {
    id: 'night-apartment',
    isSleepPhase,
    isOvertime: false,
    isLampOn: !isSleepPhase,
    actProgress: progress,
  }
}
