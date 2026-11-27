import React from 'react'

const assetPathPrefix = '/assets'
const img = `${assetPathPrefix}/1ed46.svg`

interface AppLogoProps {
  size?: number
  className?: string
}

export const AppLogo: React.FC<AppLogoProps> = ({
  size = 28,
  className = 'rounded-lg',
}) => {
  const scale = size / 640

  return (
    <div
      style={{ width: size, height: size }}
      className={`bg-[#0f1115] relative overflow-hidden shrink-0 ring-1 ring-slate-900/10 dark:ring-white/[0.1] shadow-[0_2px_8px_rgba(15,23,42,0.14)] dark:shadow-[0_0_14px_rgba(6,182,212,0.16)] select-none ${className}`}
      aria-label="棱镜工具集 Logo"
    >
      <div
        style={{ transform: `scale(${scale})` }}
        className="bg-[#0f1115] relative w-[640px] h-[640px] origin-top-left pointer-events-none"
      >
        <div className="absolute h-[416px] left-[-4px] top-[139px] w-[636px]">
          <div className="absolute inset-[0_-1.57%_0_-1.21%]">
            <img alt="" className="block max-w-none" src={img} />
          </div>
        </div>
      </div>
    </div>
  )
}
