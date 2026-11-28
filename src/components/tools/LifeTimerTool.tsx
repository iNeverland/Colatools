import React, { useEffect, useRef, useState, useCallback } from 'react'
import { RotateCcw } from 'lucide-react'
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
  getBeijingMinutesOfDay,
  isUsingNetworkBeijingTime,
  syncNetworkBeijingTime,
} from '../../utils/networkBeijingTime'

interface LifeTimerToolProps {
  compact?: boolean
  embedded?: boolean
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

export const LifeTimerTool: React.FC<LifeTimerToolProps> = ({
  compact = false,
  embedded = false,
}) => {
  const [schedule, setSchedule] = useState<ScheduleConfig>(() => loadStoredSchedule())
  const [followRealtime, setFollowRealtime] = useState<boolean>(true)
  const [webglError, setWebglError] = useState<string | null>(null)

  const initialMin = getBeijingMinutesOfDay()
  const initialX = minutesToTrackX(initialMin, schedule)

  const [uiState, setUiState] = useState<{
    timeStr: string
    lensX: number
    actInfo: ActInfo
    countdownText: string
  }>(() => {
    const cd = getNextMilestoneCountdown(initialMin, schedule)
    return {
      timeStr: formatMinutesToHHMM(initialMin),
      lensX: initialX,
      actInfo: getActInfo(initialX, initialMin, schedule),
      countdownText: `距离${cd.label}还剩${cd.formattedDuration}`,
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

  // Sync authoritative network Beijing time on mount, online/offline transitions, and periodically
  useEffect(() => {
    let cancelled = false

    const runSync = async () => {
      if (cancelled) return
      await syncNetworkBeijingTime()
    }

    void runSync()

    const handleOnline = () => {
      void runSync()
    }
    const handleOffline = () => {
      clearNetworkBeijingTime()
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
  }, [])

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

      if (!sim.isDragging && followRealtimeRef.current) {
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
      const mappedMinutes =
        followRealtimeRef.current && !sim.isDragging
          ? getBeijingMinutesOfDay()
          : trackXToMinutes(wrappedX, sched)
      const actInfo = getActInfo(wrappedX, mappedMinutes, sched)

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
        },
        canvas.width,
        canvas.height
      )

      if (now - sim.lastUiSyncMs > 48) {
        sim.lastUiSyncMs = now
        const nextTimeStr = formatMinutesToHHMM(mappedMinutes)
        const cd = getNextMilestoneCountdown(mappedMinutes, sched)
        const nextCountdownText = `距离${cd.label}还剩${cd.formattedDuration}`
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
    jumpToTrackX(minutesToTrackX(realMin, scheduleRef.current), false)
  }, [jumpToTrackX])

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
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
    e.preventDefault()
    setFollowRealtime(false)
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    const step = (delta / 45) * 3.2
    const sim = simRef.current
    sim.targetX += step
    sim.scaleVelX += Math.sign(step) * 0.18
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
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

  return (
    <div className="h-full min-h-0 flex flex-col">
      <div
        className={`flex-1 min-h-0 overflow-y-auto flex items-center justify-center ${
          embedded
            ? 'bg-[#0B0C10]'
            : 'rounded-xl bg-[#0B0C10] border border-neutral-200/90 dark:border-white/[0.08] shadow-sm'
        }`}
      >
        <div
          className={`w-full max-w-3xl mx-auto flex flex-col items-center ${
            compact ? 'p-3.5 space-y-3' : 'px-5 py-6 sm:px-8 sm:py-7 space-y-4'
          }`}
        >
          {/* Countdown to Next Milestone above the Pill Capsule */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#14161F] border border-white/[0.10] text-[13px] font-medium text-neutral-200 shadow-sm tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-[#22D3EE] shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
            <span>{uiState.countdownText}</span>
          </div>

          {/* Rounded Outer Bevel Housing + 176x50 Pill Track */}
          <div className="w-full">
            <div className="relative rounded-full p-2 sm:p-2.5 bg-gradient-to-b from-[#2A2D36] via-[#1B1D24] to-[#121318] border border-white/[0.10] shadow-[0_14px_34px_rgba(0,0,0,0.65),inset_0_1px_1px_rgba(255,255,255,0.14)]">
              <div
                ref={trackRef}
                role="slider"
                tabIndex={0}
                aria-label="生活计时器时间轨道，支持拖拽、滚轮和左右方向键，双击恢复真实时间"
                aria-valuemin={0}
                aria-valuemax={TRACK_WIDTH}
                aria-valuenow={Math.round(uiState.lensX)}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onDoubleClick={syncToRealtime}
                onWheel={handleWheel}
                onKeyDown={handleKeyDown}
                className="relative w-full aspect-[176/50] rounded-full overflow-hidden bg-[#0E1016] shadow-[inset_0_4px_14px_rgba(0,0,0,0.85)] cursor-grab active:cursor-grabbing select-none touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]/70"
              >
                {webglError ? (
                  <div className="h-full w-full flex items-center justify-center text-[12px] text-rose-400">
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
                  className="pointer-events-none absolute bottom-[6%] -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#11131B]/90 border border-white/[0.22] shadow-[0_2px_8px_rgba(0,0,0,0.75)] backdrop-blur-xs"
                >
                  <span className="block font-mono font-semibold text-white tabular-nums text-[10px] sm:text-[12px] leading-none tracking-wider">
                    {uiState.timeStr}
                  </span>
                </div>

                {/* Periodic wrap mirror capsule when sphere crosses x=176 <-> x=0 */}
                {uiState.lensX < 18 && (
                  <div
                    aria-hidden="true"
                    style={{ left: `${((uiState.lensX + TRACK_WIDTH) / TRACK_WIDTH) * 100}%` }}
                    className="pointer-events-none absolute bottom-[6%] -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#11131B]/90 border border-white/[0.22] shadow-[0_2px_8px_rgba(0,0,0,0.75)] backdrop-blur-xs"
                  >
                    <span className="block font-mono font-semibold text-white tabular-nums text-[10px] sm:text-[12px] leading-none tracking-wider">
                      {uiState.timeStr}
                    </span>
                  </div>
                )}
                {uiState.lensX > TRACK_WIDTH - 18 && (
                  <div
                    aria-hidden="true"
                    style={{ left: `${((uiState.lensX - TRACK_WIDTH) / TRACK_WIDTH) * 100}%` }}
                    className="pointer-events-none absolute bottom-[6%] -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#11131B]/90 border border-white/[0.22] shadow-[0_2px_8px_rgba(0,0,0,0.75)] backdrop-blur-xs"
                  >
                    <span className="block font-mono font-semibold text-white tabular-nums text-[10px] sm:text-[12px] leading-none tracking-wider">
                      {uiState.timeStr}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 5 Schedule Milestone Pills (Editable Times + Click to Jump) */}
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
                      ? 'bg-white/[0.10] border-white/75 text-white shadow-[0_0_16px_rgba(255,255,255,0.10)]'
                      : 'bg-[#14161F] border-white/[0.12] text-neutral-400 hover:border-white/30 hover:text-neutral-200'
                  }`}
                >
                  <input
                    type="time"
                    value={value}
                    aria-label={`${field.label}时间`}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => handleScheduleChange(field.key, e.target.value)}
                    className="bg-transparent border-0 p-0 text-[12px] font-mono tabular-nums font-medium text-inherit focus:outline-none cursor-pointer [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:opacity-40 [&::-webkit-calendar-picker-indicator]:hover:opacity-90 [&::-webkit-calendar-picker-indicator]:w-3 [&::-webkit-calendar-picker-indicator]:h-3"
                  />
                  <span className="text-[12px] font-medium select-none">{field.label}</span>
                </div>
              )
            })}
            <button
              type="button"
              onClick={syncToRealtime}
              title="恢复跟随当前真实时间"
              aria-label="恢复跟随当前真实时间"
              className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-[#14161F] border border-white/[0.10] text-neutral-400 hover:text-white hover:border-white/30 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
