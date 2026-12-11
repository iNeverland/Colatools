import React, { useEffect, useRef, useState, useCallback } from 'react'
import { Gamepad2, Maximize2, Minimize2, Moon, RotateCcw } from 'lucide-react'
import { Button, Chip, Tabs, Tooltip } from '@heroui/react'
import { getCurrentWindow, LogicalPosition, LogicalSize } from '@tauri-apps/api/window'
import { isTauriWindowAvailable } from '../WindowControls'
import {
  ActInfo,
  BOUNDARY_EVENING_SUBWAY,
  BOUNDARY_NIGHT_APARTMENT,
  BOUNDARY_OFFICE,
  BOUNDARY_SLEEP,
  ScheduleConfig,
  TRACK_HEIGHT,
  TRACK_WIDTH,
  formatMinutesToHHMM,
  getActInfo,
  getNextMilestoneCountdown,
  loadStoredSchedule,
  minutesToTrackX,
  saveStoredSchedule,
  trackXToMinutes,
  wrapTrackX,
} from '../../utils/lifeTimerSchedule'
import { createDualWorldBuffers, renderDualWorldFrame } from '../../utils/lifeTimerScenes'
import { LifeTimerWebGLRenderer } from '../../utils/lifeTimerWebGL'
import {
  clearNetworkBeijingTime,
  getBeijingDateParts,
  getBeijingMinutesOfDay,
  isUsingNetworkBeijingTime,
  syncNetworkBeijingTime,
} from '../../utils/networkBeijingTime'
import {
  DayModeOverride,
  DayTypeInfo,
  formatWeekdayZh,
  getDayScheduleType,
  syncChinaHolidays,
} from '../../utils/chinaHolidayCalendar'

interface LifeTimerToolProps {
  compact?: boolean
  embedded?: boolean
  floatingCapsule?: boolean
  onEnterFloatingCapsule?: () => void
  onExitFloatingCapsule?: () => void
}

interface MilestoneField {
  key: keyof ScheduleConfig
  label: string
  targetX: number
}

const MILESTONE_FIELDS: MilestoneField[] = [
  { key: 'wakeTime', label: '起床', targetX: 2 },
  { key: 'workStartTime', label: '上班', targetX: BOUNDARY_OFFICE + 1 },
  { key: 'workEndTime', label: '下班', targetX: BOUNDARY_EVENING_SUBWAY + 1 },
  { key: 'homeTime', label: '到家', targetX: BOUNDARY_NIGHT_APARTMENT + 1 },
  { key: 'sleepTime', label: '睡觉', targetX: BOUNDARY_SLEEP + 1 },
]

function isRestSleepTime(minutesOfDay: number): boolean {
  const norm = ((minutesOfDay % 1440) + 1440) % 1440
  return norm < 6 * 60 || norm >= 20 * 60
}

export const LifeTimerTool: React.FC<LifeTimerToolProps> = ({
  compact = false,
  embedded = false,
  floatingCapsule = false,
  onEnterFloatingCapsule,
  onExitFloatingCapsule,
}) => {
  const [schedule, setSchedule] = useState<ScheduleConfig>(() => loadStoredSchedule())
  const [followRealtime, setFollowRealtime] = useState<boolean>(true)
  const [isMinimized, setIsMinimized] = useState<boolean>(false)
  const [dayModeOverride, setDayModeOverride] = useState<DayModeOverride>('auto')
  const [dayType, setDayType] = useState<DayTypeInfo>(() =>
    getDayScheduleType(getBeijingDateParts(), 'auto')
  )
  const [dateParts, setDateParts] = useState(() => getBeijingDateParts())
  const [webglError, setWebglError] = useState<string | null>(null)

  const initialMin = getBeijingMinutesOfDay()
  const initialIsRest = dayType.isRestDay
  const initialX = initialIsRest
    ? wrapTrackX((initialMin / 1440) * TRACK_WIDTH)
    : minutesToTrackX(initialMin, schedule)

  const [uiState, setUiState] = useState<{
    timeStr: string
    lensX: number
    actInfo: ActInfo
    countdownText: string
  }>(() => {
    const cd = getNextMilestoneCountdown(initialMin, schedule)
    const initialSleep = initialIsRest ? isRestSleepTime(initialMin) : false
    const initialAct: ActInfo = initialIsRest
      ? {
          id: 'rest-gaming',
          isSleepPhase: initialSleep,
          isOvertime: false,
          isLampOn: !initialSleep,
          actProgress: initialMin / 1440,
        }
      : getActInfo(initialX, initialMin, schedule)
    return {
      timeStr: formatMinutesToHHMM(initialMin),
      lensX: initialX,
      actInfo: initialAct,
      countdownText: initialIsRest
        ? initialSleep
          ? dayType.holidayName
            ? `${dayType.holidayName} · 晚安好梦`
            : '晚安好梦'
          : dayType.holidayName
            ? `${dayType.holidayName} · happy中`
            : 'happy中'
        : `距离${cd.label}还剩${cd.formattedDuration}`,
    }
  })

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const rendererRef = useRef<LifeTimerWebGLRenderer | null>(null)
  const buffersRef = useRef(createDualWorldBuffers())

  const scheduleRef = useRef(schedule)
  scheduleRef.current = schedule

  const followRealtimeRef = useRef(followRealtime)
  followRealtimeRef.current = followRealtime

  const dayTypeRef = useRef(dayType)
  dayTypeRef.current = dayType

  const simRef = useRef({
    lensX: initialX,
    targetX: initialX,
    velX: 0,
    scaleX: 1,
    scaleY: 1,
    scaleVelX: 0,
    scaleVelY: 0,
    tilt: 0,
    tiltVel: 0,
    isDragging: false,
    dragLastClientX: 0,
    lastUiSyncMs: 0,
  })

  useEffect(() => {
    saveStoredSchedule(schedule)
  }, [schedule])

  const dayModeOverrideRef = useRef(dayModeOverride)
  dayModeOverrideRef.current = dayModeOverride

  const refreshDayStatus = useCallback(() => {
    const parts = getBeijingDateParts()
    setDateParts(parts)
    setDayType(getDayScheduleType(parts, dayModeOverrideRef.current))
  }, [])

  useEffect(() => {
    refreshDayStatus()
  }, [dayModeOverride, refreshDayStatus])

  // Sync authoritative network Beijing time and China statutory holiday calendar
  useEffect(() => {
    let cancelled = false

    const runSync = async () => {
      if (cancelled) return
      await syncNetworkBeijingTime()
      if (cancelled) return
      const parts = getBeijingDateParts()
      await syncChinaHolidays(parts.year)
      if (!cancelled) {
        refreshDayStatus()
      }
    }

    void runSync()

    const handleOnline = () => {
      void runSync()
    }
    const handleOffline = () => {
      clearNetworkBeijingTime()
      refreshDayStatus()
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runSync()
      }
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    document.addEventListener('visibilitychange', handleVisibility)

    // Refresh every 5 minutes when online, or retry every 30s if currently using offline fallback
    const intervalId = window.setInterval(() => {
      if (!isUsingNetworkBeijingTime()) {
        void runSync()
      } else {
        refreshDayStatus()
      }
    }, 30_000)
    const periodicResyncId = window.setInterval(() => {
      void runSync()
    }, 5 * 60_000)

    return () => {
      cancelled = true
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.clearInterval(intervalId)
      window.clearInterval(periodicResyncId)
    }
  }, [refreshDayStatus])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let renderer: LifeTimerWebGLRenderer | null = null
    try {
      renderer = new LifeTimerWebGLRenderer(canvas)
      rendererRef.current = renderer
      setWebglError(null)
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL2 不可用')
      return
    }

    let rafId = 0
    let prevTime = performance.now()

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000))
      prevTime = now
      const timeSec = now / 1000
      const sim = simRef.current
      const sched = scheduleRef.current
      const currentDayType = dayTypeRef.current
      const isRest = currentDayType.isRestDay

      if (isRest) {
        sim.isDragging = false
        sim.lensX = TRACK_WIDTH * 0.5
        sim.targetX = TRACK_WIDTH * 0.5
        sim.velX = 0
      } else if (!sim.isDragging && followRealtimeRef.current) {
        const realMin = getBeijingMinutesOfDay()
        const desiredX = minutesToTrackX(realMin, sched)
        let delta = desiredX - sim.lensX
        if (delta > TRACK_WIDTH * 0.5) delta -= TRACK_WIDTH
        if (delta < -TRACK_WIDTH * 0.5) delta += TRACK_WIDTH
        sim.targetX = sim.lensX + delta
      }

      const posK = sim.isDragging ? 260 : 120
      const posD = sim.isDragging ? 26 : 19
      const posForce = (sim.targetX - sim.lensX) * posK
      sim.velX += (posForce - sim.velX * posD) * dt
      sim.lensX += sim.velX * dt

      if (sim.lensX >= TRACK_WIDTH || sim.lensX < 0) {
        const wrapped = wrapTrackX(sim.lensX)
        const shift = wrapped - sim.lensX
        sim.lensX = wrapped
        sim.targetX += shift
      }

      const speedRatio = Math.min(1.6, Math.abs(sim.velX) / 48)
      const targetScaleX = sim.isDragging
        ? 1 + speedRatio * 0.22 + 0.04
        : 1 + speedRatio * 0.16
      const targetScaleY = 1 / Math.max(0.78, Math.min(1.32, targetScaleX))
      const targetTilt = Math.max(-0.22, Math.min(0.22, sim.velX * 0.0032))

      const jellyK = 220
      const jellyD = 11.5
      sim.scaleVelX += ((targetScaleX - sim.scaleX) * jellyK - sim.scaleVelX * jellyD) * dt
      sim.scaleVelY += ((targetScaleY - sim.scaleY) * jellyK - sim.scaleVelY * jellyD) * dt
      sim.tiltVel += ((targetTilt - sim.tilt) * 190 - sim.tiltVel * 12) * dt

      sim.scaleX += sim.scaleVelX * dt
      sim.scaleY += sim.scaleVelY * dt
      sim.tilt += sim.tiltVel * dt

      const wrappedX = wrapTrackX(sim.lensX)
      const mappedMinutes = isRest
        ? getBeijingMinutesOfDay()
        : followRealtimeRef.current && !sim.isDragging
          ? getBeijingMinutesOfDay()
          : trackXToMinutes(wrappedX, sched)
      const restSleep = isRest ? isRestSleepTime(mappedMinutes) : false
      const actInfo: ActInfo = isRest
        ? {
            id: 'rest-gaming',
            isSleepPhase: restSleep,
            isOvertime: false,
            isLampOn: !restSleep,
            actProgress: mappedMinutes / 1440,
          }
        : getActInfo(wrappedX, mappedMinutes, sched)

      renderDualWorldFrame(buffersRef.current, wrappedX, timeSec, actInfo)

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const rect = canvas.getBoundingClientRect()
      const targetW = Math.max(TRACK_WIDTH * 2, Math.round(rect.width * dpr))
      const targetH = Math.max(TRACK_HEIGHT * 2, Math.round(rect.height * dpr))
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
      }

      renderer?.render(
        buffersRef.current,
        {
          lensX: wrappedX,
          scaleX: sim.scaleX,
          scaleY: sim.scaleY,
          tilt: sim.tilt,
          timeSec,
          fullColor: isRest,
          hideLens: isRest,
        },
        canvas.width,
        canvas.height
      )

      if (now - sim.lastUiSyncMs > 48) {
        sim.lastUiSyncMs = now
        const nextTimeStr = formatMinutesToHHMM(mappedMinutes)
        const cd = getNextMilestoneCountdown(mappedMinutes, sched)
        const nextCountdownText = isRest
          ? restSleep
            ? currentDayType.holidayName
              ? `${currentDayType.holidayName} · 晚安好梦`
              : '晚安好梦'
            : currentDayType.holidayName
              ? `${currentDayType.holidayName} · happy中`
              : 'happy中'
          : `距离${cd.label}还剩${cd.formattedDuration}`
        setUiState((prev) => {
          if (
            prev.timeStr === nextTimeStr &&
            prev.countdownText === nextCountdownText &&
            Math.abs(prev.lensX - wrappedX) < 0.08 &&
            prev.actInfo.id === actInfo.id &&
            prev.actInfo.isSleepPhase === actInfo.isSleepPhase &&
            prev.actInfo.isLampOn === actInfo.isLampOn &&
            prev.actInfo.isOvertime === actInfo.isOvertime
          ) {
            return prev
          }
          return {
            timeStr: nextTimeStr,
            lensX: wrappedX,
            actInfo,
            countdownText: nextCountdownText,
          }
        })
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(rafId)
      renderer?.dispose()
      rendererRef.current = null
    }
  }, [])

  const jumpToTrackX = useCallback((destX: number, lockManual = true) => {
    setFollowRealtime(!lockManual)
    const sim = simRef.current
    const wrappedDest = wrapTrackX(destX)
    let delta = wrappedDest - sim.lensX
    if (delta > TRACK_WIDTH * 0.5) delta -= TRACK_WIDTH
    if (delta < -TRACK_WIDTH * 0.5) delta += TRACK_WIDTH
    sim.targetX = sim.lensX + delta
    sim.scaleVelX += 0.45
    sim.scaleVelY -= 0.35
  }, [])

  const syncToRealtime = useCallback(() => {
    setFollowRealtime(true)
    const realMin = getBeijingMinutesOfDay()
    const targetX = dayTypeRef.current.isRestDay
      ? wrapTrackX((realMin / 1440) * TRACK_WIDTH)
      : minutesToTrackX(realMin, scheduleRef.current)
    jumpToTrackX(targetX, false)
  }, [jumpToTrackX])

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dayTypeRef.current.isRestDay) return
    if (e.button !== 0) return
    const el = trackRef.current
    if (!el) return

    el.focus()
    el.setPointerCapture(e.pointerId)
    setFollowRealtime(false)

    const rect = el.getBoundingClientRect()
    const clickNorm = (e.clientX - rect.left) / Math.max(1, rect.width)
    const clickX = wrapTrackX(clickNorm * TRACK_WIDTH)

    const sim = simRef.current
    sim.isDragging = true
    sim.dragLastClientX = e.clientX

    let dist = clickX - sim.lensX
    if (dist > TRACK_WIDTH * 0.5) dist -= TRACK_WIDTH
    if (dist < -TRACK_WIDTH * 0.5) dist += TRACK_WIDTH
    if (Math.abs(dist) > 16) {
      sim.targetX = sim.lensX + dist
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const sim = simRef.current
    const el = trackRef.current
    if (!sim.isDragging || !el) return

    const rect = el.getBoundingClientRect()
    const dxPx = e.clientX - sim.dragLastClientX
    sim.dragLastClientX = e.clientX
    const dxWorld = (dxPx / Math.max(1, rect.width)) * TRACK_WIDTH
    sim.targetX += dxWorld
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const sim = simRef.current
    if (!sim.isDragging) return
    sim.isDragging = false
    try {
      trackRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      // Ignore if pointer capture already released
    }
    sim.scaleVelX -= 0.7
    sim.scaleVelY += 0.55
  }

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (dayTypeRef.current.isRestDay) return
    e.preventDefault()
    setFollowRealtime(false)
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    const step = (delta / 45) * 3.2
    const sim = simRef.current
    sim.targetX += step
    sim.scaleVelX += Math.sign(step) * 0.18
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (dayTypeRef.current.isRestDay) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      setFollowRealtime(false)
      const dir = e.key === 'ArrowRight' ? 1 : -1
      const step = e.shiftKey ? 6 : 2.2
      const sim = simRef.current
      sim.targetX += dir * step
      sim.scaleVelX += 0.35
    } else if (e.key === 'Escape') {
      e.preventDefault()
      syncToRealtime()
    }
  }

  const handleScheduleChange = (key: keyof ScheduleConfig, value: string) => {
    if (!value) return
    setSchedule((prev) => {
      const next = { ...prev, [key]: value }
      saveStoredSchedule(next)
      return next
    })
  }

  const activeMilestoneKey: keyof ScheduleConfig =
    uiState.actInfo.id === 'morning-apartment' || uiState.actInfo.id === 'morning-subway'
      ? 'wakeTime'
      : uiState.actInfo.id === 'office'
        ? 'workStartTime'
        : uiState.actInfo.id === 'evening-subway'
          ? 'workEndTime'
          : uiState.actInfo.isSleepPhase
            ? 'sleepTime'
            : 'homeTime'

  const lensLeftPercent = (uiState.lensX / TRACK_WIDTH) * 100

  const startCapsuleWindowDrag = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (!floatingCapsule || !isTauriWindowAvailable() || e.button !== 0) return
    const target = e.target as HTMLElement | null
    if (target?.closest('button, [data-no-drag="true"]')) return
    void getCurrentWindow().startDragging()
  }, [floatingCapsule])

  const startProportionalResize = useCallback(
    async (
      dir: 'n' | 's' | 'w' | 'e' | 'nw' | 'ne' | 'sw' | 'se',
      e: React.PointerEvent<HTMLDivElement>
    ) => {
      if (!floatingCapsule || !isTauriWindowAvailable() || e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()

      const win = getCurrentWindow()
      const dpr = window.devicePixelRatio || 1
      const startScreenX = e.screenX
      const startScreenY = e.screenY

      let startW = 560
      let startH = 168
      let startX = 0
      let startY = 0
      try {
        const [size, pos] = await Promise.all([win.innerSize(), win.outerPosition()])
        startW = size.width / dpr
        startH = size.height / dpr
        startX = pos.x / dpr
        startY = pos.y / dpr
      } catch {
        return
      }

      const aspect = 176 / 50
      const heightForWidth = (w: number) => Math.max(102, Math.round((w - 16) / aspect + 16))
      let pendingFrame = 0
      let latestMove: PointerEvent | null = null

      const applyResize = async (moveEvent: PointerEvent) => {
        const dx = moveEvent.screenX - startScreenX
        const dy = moveEvent.screenY - startScreenY

        let deltaW = 0
        if (dir === 'e' || dir === 'ne' || dir === 'se') {
          deltaW = dx
        } else if (dir === 'w' || dir === 'nw' || dir === 'sw') {
          deltaW = -dx
        } else if (dir === 's') {
          deltaW = dy * aspect
        } else if (dir === 'n') {
          deltaW = -dy * aspect
        }

        if ((dir === 'nw' || dir === 'ne' || dir === 'sw' || dir === 'se') && Math.abs(dy) * aspect > Math.abs(dx)) {
          deltaW = dir === 'nw' || dir === 'ne' ? -dy * aspect : dy * aspect
        }

        const newW = Math.max(320, Math.min(960, Math.round(startW + deltaW)))
        const newH = heightForWidth(newW)

        const anchorsRight = dir === 'w' || dir === 'nw' || dir === 'sw'
        const anchorsBottom = dir === 'n' || dir === 'nw' || dir === 'ne'
        const newX = anchorsRight ? Math.round(startX + (startW - newW)) : startX
        const newY = anchorsBottom ? Math.round(startY + (startH - newH)) : startY

        try {
          if (anchorsRight || anchorsBottom) {
            await win.setPosition(new LogicalPosition(newX, newY))
          }
          await win.setSize(new LogicalSize(newW, newH))
        } catch {
          // Ignore resize errors
        }
      }

      const onPointerMove = (moveEvent: PointerEvent) => {
        latestMove = moveEvent
        if (pendingFrame) return
        pendingFrame = window.requestAnimationFrame(() => {
          pendingFrame = 0
          if (latestMove) {
            void applyResize(latestMove)
          }
        })
      }

      const cleanup = () => {
        if (pendingFrame) window.cancelAnimationFrame(pendingFrame)
        window.removeEventListener('pointermove', onPointerMove)
        window.removeEventListener('pointerup', cleanup)
        window.removeEventListener('pointercancel', cleanup)
      }

      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', cleanup)
      window.addEventListener('pointercancel', cleanup)
    },
    [floatingCapsule]
  )

  const effectiveMinimized = floatingCapsule || isMinimized

  return (
    <div className="w-full h-full min-h-0 flex flex-col">
      <div
        onMouseDown={floatingCapsule ? startCapsuleWindowDrag : undefined}
        className={`group relative flex-1 min-h-0 flex items-center justify-center ${
          floatingCapsule
            ? 'bg-transparent overflow-hidden'
            : embedded
              ? 'overflow-y-auto bg-white dark:bg-[var(--ui-surface-card)]'
              : 'overflow-y-auto rounded-xl bg-white dark:bg-[var(--ui-surface-card)] border border-[var(--ui-border-subtle)]/90 dark:border-white/[0.08] shadow-sm'
        }`}
      >
        {floatingCapsule && (
          <>
            <div data-no-drag="true" onPointerDown={(e) => void startProportionalResize('n', e)} className="absolute top-0 left-3 right-3 h-2 z-30 cursor-ns-resize" />
            <div data-no-drag="true" onPointerDown={(e) => void startProportionalResize('s', e)} className="absolute bottom-0 left-3 right-3 h-2 z-30 cursor-ns-resize" />
            <div data-no-drag="true" onPointerDown={(e) => void startProportionalResize('w', e)} className="absolute left-0 top-3 bottom-3 w-2 z-30 cursor-ew-resize" />
            <div data-no-drag="true" onPointerDown={(e) => void startProportionalResize('e', e)} className="absolute right-0 top-3 bottom-3 w-2 z-30 cursor-ew-resize" />
            <div data-no-drag="true" onPointerDown={(e) => void startProportionalResize('nw', e)} className="absolute top-0 left-0 w-3 h-3 z-30 cursor-nwse-resize" />
            <div data-no-drag="true" onPointerDown={(e) => void startProportionalResize('ne', e)} className="absolute top-0 right-0 w-3 h-3 z-30 cursor-nesw-resize" />
            <div data-no-drag="true" onPointerDown={(e) => void startProportionalResize('sw', e)} className="absolute bottom-0 left-0 w-3 h-3 z-30 cursor-nesw-resize" />
            <div data-no-drag="true" onPointerDown={(e) => void startProportionalResize('se', e)} className="absolute bottom-0 right-0 w-3 h-3 z-30 cursor-nwse-resize" />
          </>
        )}

        {effectiveMinimized && (
          <Button
            isIconOnly
            size="sm"
            variant="outline"
            data-no-drag="true"
            onPress={() => {
              if (floatingCapsule) {
                onExitFloatingCapsule?.()
              } else {
                setIsMinimized(false)
              }
            }}
            aria-label="展开完整界面"
            className={`absolute z-40 w-6 h-6 min-w-6 rounded-full bg-[var(--ui-surface-tinted)]/95 border border-[var(--ui-border-subtle)]/90 text-[var(--ui-text-secondary)] hover:text-[var(--ui-text-primary)] hover:border-[var(--ui-border-control)] dark:bg-[var(--ui-surface-tinted)]/95 dark:border-white/[0.14] dark:text-[var(--ui-text-placeholder)] dark:hover:text-white dark:hover:border-white/35 shadow-sm transition-opacity duration-150 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto ${
              floatingCapsule ? 'top-1.5 right-2.5' : 'top-3 right-3'
            }`}
          >
            <Maximize2 className="w-3 h-3" />
          </Button>
        )}

        <div
          className={`w-full mx-auto flex flex-col items-center ${
            floatingCapsule
              ? 'max-w-none p-0'
              : compact
                ? 'max-w-3xl p-3.5 space-y-3'
                : 'max-w-3xl px-5 py-6 sm:px-8 sm:py-7 space-y-4'
          }`}
        >
          {/* Top Status Row: Countdown / Rest Status Pill + Mode Switcher + Minimize */}
          {!effectiveMinimized && (
            <div className="w-full flex flex-wrap items-center justify-center gap-2">
              <Chip
                size="md"
                variant="secondary"
                className="px-3.5 py-1 rounded-full bg-[var(--ui-surface-tinted)]/90 border border-[var(--ui-border-subtle)]/90 text-[var(--ui-text-primary)] dark:bg-[var(--ui-surface-tinted)] dark:border-white/[0.10] dark:text-[var(--ui-text-secondary)] text-[13px] font-medium shadow-xs dark:shadow-sm tabular-nums"
              >
                <Chip.Label className="inline-flex items-center gap-2">
                  {dayType.isRestDay ? (
                    uiState.actInfo.isSleepPhase ? (
                      <>
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.85)]" />
                        <Moon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-300" />
                      </>
                    ) : (
                      <>
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--ui-status-success)] dark:bg-[var(--ui-status-success)] shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
                        <Gamepad2 className="w-3.5 h-3.5 text-[var(--ui-status-success)] dark:text-[var(--ui-status-success)]" />
                      </>
                    )
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--ui-action-primary)] dark:bg-[var(--ui-action-primary)] shadow-[0_0_8px_var(--ui-action-glow)]" />
                  )}
                  <span>{uiState.countdownText}</span>
                </Chip.Label>
              </Chip>

              <Tabs.Root
                selectedKey={dayModeOverride}
                onSelectionChange={(key) => {
                  if (key) setDayModeOverride(key as DayModeOverride)
                }}
              >
                <Tabs.List
                  aria-label="工作日与休息日模式切换"
                  className="inline-flex items-center p-0.5 rounded-full bg-[var(--ui-surface-tinted)]/90 border border-[var(--ui-border-subtle)]/90 dark:bg-[var(--ui-surface-tinted)] dark:border-white/[0.08] text-[11px] gap-0.5"
                >
                  {(
                    [
                      { id: 'auto', label: '自动' },
                      { id: 'workday', label: '工作日' },
                      { id: 'restday', label: '休息日' },
                    ] as const
                  ).map((opt) => (
                    <Tabs.Tab
                      key={opt.id}
                      id={opt.id}
                      className="relative z-10 w-auto whitespace-nowrap shrink-0 h-5 px-2.5 rounded-full text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] data-[selected=true]:text-[var(--ui-text-primary)] data-[selected=true]:font-medium dark:text-[var(--ui-text-secondary)] dark:hover:text-[var(--ui-text-secondary)] dark:data-[selected=true]:text-white transition-colors"
                    >
                      <span className="relative z-10">{opt.label}</span>
                      <Tabs.Indicator className="rounded-full bg-[var(--ui-surface-selected)] shadow-xs dark:bg-[var(--ui-surface-selected)] dark:shadow-none" />
                    </Tabs.Tab>
                  ))}
                </Tabs.List>
              </Tabs.Root>

              <Tooltip.Root delay={300}>
                <Button
                  isIconOnly
                  size="sm"
                  variant="outline"
                  onPress={() => {
                    if (onEnterFloatingCapsule) {
                      onEnterFloatingCapsule()
                    } else {
                      setIsMinimized(true)
                    }
                  }}
                  aria-label="悬浮置顶（仅显示胶囊）"
                  className="w-6 h-6 min-w-6 rounded-full bg-[var(--ui-surface-tinted)]/90 border border-[var(--ui-border-subtle)]/90 text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:border-[var(--ui-border-control)] dark:bg-[var(--ui-surface-tinted)] dark:border-white/[0.08] dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:border-white/30"
                >
                  <Minimize2 className="w-3 h-3" />
                </Button>
                <Tooltip.Content placement="bottom" offset={6}>
                  悬浮置顶（仅显示胶囊）
                </Tooltip.Content>
              </Tooltip.Root>
            </div>
          )}

          {/* Rounded Outer Bevel Housing + 176x50 Pill Track */}
          <div className="w-full">
            <div
              className={`relative rounded-full ${
                floatingCapsule ? 'p-2' : 'p-2 sm:p-2.5'
              } bg-gradient-to-b from-neutral-200 via-neutral-100 to-neutral-200/90 border border-[var(--ui-border-control)]/80 shadow-[0_10px_28px_rgba(15,23,42,0.10),inset_0_1px_1px_rgba(255,255,255,0.9)] dark:from-[#2A2D36] dark:via-[#1B1D24] dark:to-[#121318] dark:border-white/[0.10] dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.14)]`}
            >
              <div
                ref={trackRef}
                role="slider"
                tabIndex={0}
                aria-label={
                  effectiveMinimized
                    ? '生活计时器时间轨道，支持滚轮和左右方向键，双击恢复真实时间'
                    : '生活计时器时间轨道，支持拖拽、滚轮和左右方向键，双击恢复真实时间'
                }
                aria-valuemin={0}
                aria-valuemax={TRACK_WIDTH}
                aria-valuenow={Math.round(uiState.lensX)}
                onPointerDown={effectiveMinimized ? undefined : handlePointerDown}
                onPointerMove={effectiveMinimized ? undefined : handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onDoubleClick={syncToRealtime}
                onWheel={handleWheel}
                onKeyDown={handleKeyDown}
                className={`relative w-full aspect-[176/50] rounded-full overflow-hidden bg-[#0E1016] shadow-[inset_0_4px_14px_rgba(0,0,0,0.85)] select-none touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-action-primary)]/70 ${
                  floatingCapsule
                    ? 'cursor-move'
                    : effectiveMinimized || dayType.isRestDay
                      ? 'cursor-default'
                      : 'cursor-grab active:cursor-grabbing'
                }`}
              >
                {webglError ? (
                  <div className="h-full w-full flex items-center justify-center text-[12px] text-[var(--ui-status-error)]">
                    {webglError}
                  </div>
                ) : (
                  <canvas
                    ref={canvasRef}
                    className="block w-full h-full"
                    style={{ imageRendering: 'auto' }}
                  />
                )}

                {/* Bottom dark capsule displaying current time (下沿暗色胶囊显时间) */}
                <div
                  aria-hidden="true"
                  style={{ left: `${lensLeftPercent}%` }}
                  className="pointer-events-none absolute bottom-[6%] -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[var(--ui-surface-card)]/90 border border-white/[0.22] shadow-[0_2px_8px_rgba(0,0,0,0.75)] backdrop-blur-xs"
                >
                  <span className="block font-mono font-semibold text-[var(--ui-text-primary)] dark:text-white tabular-nums text-[10px] sm:text-[12px] leading-none tracking-wider">
                    {uiState.timeStr}
                  </span>
                </div>

                {/* Periodic wrap mirror capsule when sphere crosses x=176 <-> x=0 */}
                {uiState.lensX < 18 && (
                  <div
                    aria-hidden="true"
                    style={{ left: `${((uiState.lensX + TRACK_WIDTH) / TRACK_WIDTH) * 100}%` }}
                    className="pointer-events-none absolute bottom-[6%] -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[var(--ui-surface-card)]/90 border border-white/[0.22] shadow-[0_2px_8px_rgba(0,0,0,0.75)] backdrop-blur-xs"
                  >
                    <span className="block font-mono font-semibold text-[var(--ui-text-primary)] dark:text-white tabular-nums text-[10px] sm:text-[12px] leading-none tracking-wider">
                      {uiState.timeStr}
                    </span>
                  </div>
                )}
                {uiState.lensX > TRACK_WIDTH - 18 && (
                  <div
                    aria-hidden="true"
                    style={{ left: `${((uiState.lensX - TRACK_WIDTH) / TRACK_WIDTH) * 100}%` }}
                    className="pointer-events-none absolute bottom-[6%] -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[var(--ui-surface-card)]/90 border border-white/[0.22] shadow-[0_2px_8px_rgba(0,0,0,0.75)] backdrop-blur-xs"
                  >
                    <span className="block font-mono font-semibold text-[var(--ui-text-primary)] dark:text-white tabular-nums text-[10px] sm:text-[12px] leading-none tracking-wider">
                      {uiState.timeStr}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Area: Rest Day Single-State Bar OR 5 Weekday Schedule Milestone Pills */}
          {!effectiveMinimized && (dayType.isRestDay ? (
            <div className="w-full flex flex-wrap items-center justify-center gap-2">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--ui-surface-tinted)]/90 border border-[var(--ui-status-success)]/35 text-[var(--ui-text-secondary)] dark:bg-[var(--ui-surface-tinted)] dark:border-[var(--ui-status-success)]/35 dark:text-[var(--ui-text-secondary)] text-[12px] shadow-xs dark:shadow-sm">
                <span className="font-mono tabular-nums text-[var(--ui-status-success)] dark:text-[var(--ui-status-success)] font-medium">
                  {dateParts.dateStr} {formatWeekdayZh(dateParts.weekday)}
                </span>
                <span className="text-[var(--ui-text-placeholder)] dark:text-white/20">·</span>
                <span className="text-[var(--ui-text-secondary)] dark:text-[var(--ui-text-placeholder)]">全天休息不限时</span>
                <span className="text-[var(--ui-text-placeholder)] dark:text-white/20">·</span>
                <span className="text-[var(--ui-text-placeholder)] dark:text-[var(--ui-text-secondary)]">
                  {dayType.source === 'network'
                    ? '已联网同步中国节假日'
                    : dayType.source === 'cache'
                      ? '已读取节假日缓存'
                      : '按周末识别'}
                </span>
              </div>
              <Tooltip.Root delay={300}>
                <Button
                  isIconOnly
                  size="sm"
                  variant="outline"
                  onPress={syncToRealtime}
                  aria-label="恢复跟随当前真实时间"
                  className="w-7 h-7 min-w-7 rounded-full bg-[var(--ui-surface-tinted)]/90 border border-[var(--ui-border-subtle)]/90 text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:border-[var(--ui-border-control)] dark:bg-[var(--ui-surface-tinted)] dark:border-white/[0.10] dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:border-white/30"
                >
                  <RotateCcw className="w-3 h-3" />
                </Button>
                <Tooltip.Content placement="top" offset={6}>
                  恢复跟随当前真实时间
                </Tooltip.Content>
              </Tooltip.Root>
            </div>
          ) : (
            <div className="w-full flex flex-wrap items-center justify-center gap-2">
              {MILESTONE_FIELDS.map((field) => {
                const isActive = activeMilestoneKey === field.key
                const value = schedule[field.key]
                return (
                  <div
                    key={field.key}
                    onClick={() => jumpToTrackX(field.targetX)}
                    title={`点击跳转至${field.label}，或修改时间`}
                    className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-all cursor-pointer ${
                      isActive
                        ? 'bg-neutral-900 border-neutral-900 text-white shadow-sm dark:bg-white/[0.10] dark:border-white/75 dark:text-white dark:shadow-[0_0_16px_rgba(255,255,255,0.10)]'
                        : 'bg-[var(--ui-surface-tinted)]/85 border-[var(--ui-border-subtle)]/90 text-[var(--ui-text-secondary)] hover:border-[var(--ui-border-control)] hover:text-[var(--ui-text-primary)] dark:bg-[var(--ui-surface-tinted)] dark:border-white/[0.12] dark:text-[var(--ui-text-secondary)] dark:hover:border-white/30 dark:hover:text-[var(--ui-text-secondary)]'
                    }`}
                  >
                    <input
                      type="time"
                      value={value}
                      aria-label={`${field.label}时间`}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => handleScheduleChange(field.key, e.target.value)}
                      className={`bg-transparent border-0 p-0 text-[12px] font-mono tabular-nums font-medium text-inherit focus:outline-none cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-50 [&::-webkit-calendar-picker-indicator]:hover:opacity-90 [&::-webkit-calendar-picker-indicator]:w-3 [&::-webkit-calendar-picker-indicator]:h-3 dark:[&::-webkit-calendar-picker-indicator]:invert ${
                        isActive ? '[&::-webkit-calendar-picker-indicator]:invert' : ''
                      }`}
                    />
                    <span className="text-[12px] font-medium select-none">{field.label}</span>
                  </div>
                )
              })}
              <Tooltip.Root delay={300}>
                <Button
                  isIconOnly
                  size="sm"
                  variant="outline"
                  onPress={syncToRealtime}
                  aria-label="恢复跟随当前真实时间"
                  className="w-7 h-7 min-w-7 rounded-full bg-[var(--ui-surface-tinted)]/90 border border-[var(--ui-border-subtle)]/90 text-[var(--ui-text-placeholder)] hover:text-[var(--ui-text-primary)] hover:border-[var(--ui-border-control)] dark:bg-[var(--ui-surface-tinted)] dark:border-white/[0.10] dark:text-[var(--ui-text-secondary)] dark:hover:text-white dark:hover:border-white/30"
                >
                  <RotateCcw className="w-3 h-3" />
                </Button>
                <Tooltip.Content placement="top" offset={6}>
                  恢复跟随当前真实时间
                </Tooltip.Content>
              </Tooltip.Root>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
