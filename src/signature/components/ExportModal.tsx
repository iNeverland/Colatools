import React, { useEffect } from 'react'
import { Alert, Button, Chip, ProgressBar, Tabs } from '@heroui/react'
import { Download, Music, RefreshCw, X } from 'lucide-react'
import type { WebConfig } from '../engine/model'

export type OutputFormat = 'mp4' | 'gif'
export type ExportJob = {
  status: 'idle' | 'checking' | 'working' | 'done' | 'error' | 'cancelled'
  progress: number
  stage: string
  url?: string
  fileName?: string
  format?: OutputFormat
  transparent?: boolean
}

interface ExportModalProps {
  open: boolean
  busy: boolean
  config: WebConfig
  format: OutputFormat
  outputSize: { width: number; height: number }
  audioFile: File | null
  preparedError: string
  job: ExportJob
  onFormatChange: (fmt: OutputFormat) => void
  onOpenAudioSettings: () => void
  onGenerate: () => void
  onCancelJob: () => void
  onClose: () => void
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  busy,
  config,
  format,
  outputSize,
  audioFile,
  preparedError,
  job,
  onFormatChange,
  onOpenAudioSettings,
  onGenerate,
  onCancelJob,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onClose])

  if (!open) return null

  return (
    <div
      data-modal-open="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signature-export-title"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#111115] border border-neutral-200 dark:border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-neutral-200/80 dark:border-white/[0.08]">
          <h2 id="signature-export-title" className="text-[14px] font-semibold text-neutral-900 dark:text-white">
            导出设置
          </h2>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            isDisabled={busy}
            aria-label="关闭导出设置"
            onPress={onClose}
            className="w-8 h-8 rounded-lg"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Format Selection */}
          <div className="rounded-xl p-3 bg-neutral-50/80 dark:bg-white/[0.03] border border-neutral-200/80 dark:border-white/[0.06] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-semibold text-neutral-800 dark:text-neutral-200">
                导出格式
              </span>
              <Chip size="sm" variant="soft" className="h-5 px-2 font-mono text-[10.5px]">
                {format.toUpperCase()} · {outputSize.width} × {outputSize.height} ·{' '}
                {format === 'gif' ? 20 : config.canvas.fps} fps
              </Chip>
            </div>

            <Tabs.Root
              selectedKey={format}
              onSelectionChange={(key) => {
                if (busy || !key) return
                if (key === 'mp4' && config.canvas.transparent) return
                onFormatChange(key as OutputFormat)
              }}
            >
              <Tabs.List className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-neutral-200/70 dark:bg-white/[0.05]">
                <Tabs.Tab
                  id="mp4"
                  isDisabled={config.canvas.transparent || busy}
                  className="relative z-10 h-8 rounded-lg text-[12px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950 disabled:opacity-40"
                >
                  <span className="relative z-10">MP4 视频</span>
                  <Tabs.Indicator className="rounded-lg bg-[#0891B2] dark:bg-[#22D3EE]" />
                </Tabs.Tab>
                <Tabs.Tab
                  id="gif"
                  isDisabled={busy}
                  className="relative z-10 h-8 rounded-lg text-[12px] font-medium text-neutral-600 data-[selected=true]:text-white dark:text-neutral-400 dark:data-[selected=true]:text-neutral-950"
                >
                  <span className="relative z-10">GIF 动图</span>
                  <Tabs.Indicator className="rounded-lg bg-[#0891B2] dark:bg-[#22D3EE]" />
                </Tabs.Tab>
              </Tabs.List>
            </Tabs.Root>

            <p className="text-[11.5px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
              {format === 'gif'
                ? config.canvas.transparent
                  ? '透明背景动图，可叠加在视频或设计稿上使用；GIF 不包含音频。'
                  : '循环播放动图，使用当前背景；GIF 不包含音频。'
                : '高清 MP4 视频，支持背景配乐。时长与帧率可在“动画”面板中调整。'}
            </p>
          </div>

          {/* Audio summary for MP4 */}
          {format === 'mp4' && (
            <div className="rounded-xl p-3 bg-neutral-50/80 dark:bg-white/[0.03] border border-neutral-200/80 dark:border-white/[0.06] flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2">
                <Music className="w-4 h-4 text-[#0891B2] dark:text-[#22D3EE] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[12px] font-medium text-neutral-800 dark:text-neutral-200">
                    背景音乐
                  </div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                    {audioFile ? audioFile.name : '未添加音乐'}
                  </div>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                isDisabled={busy}
                onPress={onOpenAudioSettings}
                className="h-7 px-2.5 rounded-lg text-[11.5px] shrink-0"
              >
                调整音乐
              </Button>
            </div>
          )}

          {/* Job Progress / Status */}
          {job.status !== 'idle' && (
            <div className="space-y-2">
              {job.status === 'error' ? (
                <Alert status="danger" className="text-[12px]">
                  {job.stage}
                </Alert>
              ) : (
                <div className="rounded-xl p-3 bg-neutral-100/70 dark:bg-white/[0.03] border border-neutral-200/80 dark:border-white/[0.06] space-y-2">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-neutral-700 dark:text-neutral-300">{job.stage}</span>
                    {busy && (
                      <span className="font-mono text-[11px] text-[#0891B2] dark:text-[#22D3EE]">
                        {Math.round(job.progress * 100)}%
                      </span>
                    )}
                  </div>
                  {busy && (
                    <ProgressBar.Root
                      aria-label="文件生成进度"
                      value={Math.round(job.progress * 100)}
                      minValue={0}
                      maxValue={100}
                    >
                      <ProgressBar.Track className="h-1.5 rounded-full bg-neutral-200 dark:bg-white/10">
                        <ProgressBar.Fill className="rounded-full bg-[#0891B2] dark:bg-[#22D3EE]" />
                      </ProgressBar.Track>
                    </ProgressBar.Root>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Exported Media Preview */}
          {job.status === 'done' && job.url && (
            <div
              className={`rounded-xl overflow-hidden border border-neutral-200 dark:border-white/[0.08] flex items-center justify-center max-h-56 ${
                job.transparent
                  ? 'bg-[length:16px_16px] bg-[linear-gradient(45deg,rgba(128,128,128,0.14)_25%,transparent_25%),linear-gradient(-45deg,rgba(128,128,128,0.14)_25%,transparent_25%),linear-gradient(45deg,transparent_75%,rgba(128,128,128,0.14)_75%),linear-gradient(-45deg,transparent_75%,rgba(128,128,128,0.14)_75%)] bg-[position:0_0,0_8px,8px_-8px,-8px_0]'
                  : 'bg-black/5 dark:bg-black/40'
              }`}
            >
              {job.format === 'gif' ? (
                <img
                  src={job.url}
                  alt={job.transparent ? '透明 GIF 导出结果' : 'GIF 导出结果'}
                  className="max-h-56 object-contain"
                />
              ) : (
                <video src={job.url} controls playsInline preload="metadata" className="max-h-56 w-full" />
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 flex items-center justify-end gap-2 px-4 py-3 border-t border-neutral-200/80 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.02]">
          {busy ? (
            <Button size="sm" variant="outline" onPress={onCancelJob} className="h-8 px-3 rounded-lg text-[12px]">
              取消导出
            </Button>
          ) : (
            <>
              {job.status === 'done' && job.url && (
                <a
                  href={job.url}
                  download={job.fileName}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-[12px] font-medium bg-[#0891B2] hover:bg-[#0e7490] dark:bg-[#22D3EE] dark:hover:bg-[#06b6d4] text-white dark:text-neutral-950 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  {job.format === 'gif' ? '下载 GIF' : '下载视频'}
                </a>
              )}
              <Button
                size="sm"
                variant={job.status === 'done' ? 'outline' : 'primary'}
                isDisabled={!!preparedError}
                onPress={onGenerate}
                className="h-8 px-3.5 rounded-lg text-[12px] font-medium"
              >
                {job.status === 'done' ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                    重新生成
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5 mr-1.5" />
                    生成 {format.toUpperCase()}
                  </>
                )}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
