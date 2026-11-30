import React from 'react'
import { Card } from '@heroui/react'

interface SignatureGeneratorToolProps {
  compact?: boolean
  embedded?: boolean
}

export const SignatureGeneratorTool: React.FC<SignatureGeneratorToolProps> = ({
  embedded = false,
}) => {
  const content = (
    <div className="h-full w-full flex items-center justify-center p-6 select-none">
      <span className="text-[14px] font-medium text-neutral-500 dark:text-neutral-400">
        即将推出
      </span>
    </div>
  )

  return (
    <div className="h-full min-h-0 flex flex-col">
      {embedded ? (
        <div className="flex-1 min-h-0">{content}</div>
      ) : (
        <Card.Root className="flex-1 min-h-0 rounded-xl bg-white border border-neutral-200/90 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:bg-[#111115] dark:border-white/[0.08] dark:shadow-none">
          {content}
        </Card.Root>
      )}
    </div>
  )
}
