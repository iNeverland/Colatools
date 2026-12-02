import React from 'react'

interface AppLogoProps {
  size?: number
  className?: string
}

export const AppLogo: React.FC<AppLogoProps> = ({
  size = 28,
  className = '',
}) => {
  return (
    <img
      src="/app-logo.png"
      alt="Cola tools Logo"
      width={size}
      height={size}
      draggable={false}
      style={{ width: size, height: size }}
      className={`shrink-0 object-contain select-none pointer-events-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.24)] ${className}`}
    />
  )
}
