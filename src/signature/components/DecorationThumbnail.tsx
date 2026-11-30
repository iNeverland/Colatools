import React, { useLayoutEffect, useRef } from 'react'
import type { PersonConfig } from '../engine/model'
import type { GradientConfig } from '../engine/gradient'
import { renderDecorationThumbnail } from '../engine/renderer'

export const DecorationThumbnail: React.FC<{
  id: string
  person: PersonConfig
  background: string
  backgroundGradient?: GradientConfig
  transparent?: boolean
}> = ({ id, person, background, backgroundGradient, transparent = false }) => {
  const canvas = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    if (canvas.current) {
      renderDecorationThumbnail(canvas.current, id, person, background, transparent, backgroundGradient)
    }
  }, [
    id,
    background,
    backgroundGradient,
    transparent,
    person.name,
    person.decoration.scale,
    person.ink.color,
    person.ink.gradient,
    person.glow.enabled,
    person.glow.color,
    person.glow.strength,
    person.glow.radius,
  ])

  return (
    <canvas
      ref={canvas}
      width={180}
      height={112}
      aria-hidden="true"
      className={`w-full aspect-[180/112] rounded-md object-contain ${
        transparent
          ? 'bg-[length:12px_12px] bg-[linear-gradient(45deg,rgba(128,128,128,0.12)_25%,transparent_25%),linear-gradient(-45deg,rgba(128,128,128,0.12)_25%,transparent_25%),linear-gradient(45deg,transparent_75%,rgba(128,128,128,0.12)_75%),linear-gradient(-45deg,transparent_75%,rgba(128,128,128,0.12)_75%)] bg-[position:0_0,0_6px,6px_-6px,-6px_0]'
          : ''
      }`}
    />
  )
}
