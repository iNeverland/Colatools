import { invoke, isTauri, Resource } from '@tauri-apps/api/core'

type SaveFilePicker = (options: {
  suggestedName: string
  types?: { accept: Record<string, string[]> }[]
}) => Promise<FileSystemFileHandle>

export async function saveFile(
  suggestedName: string,
  mimeType: string,
  openStream: () => ReadableStream<Uint8Array> | Promise<ReadableStream<Uint8Array>>
): Promise<void> {
  if (isTauri()) {
    const id = await invoke<number | null>('begin_file_export', { suggestedName })
    if (id === null) return

    const output = new Resource(id)
    try {
      const source = await openStream()
      await source.pipeTo(new WritableStream<Uint8Array>({
        async write(bytes) {
          const chunkSize = 4 * 1024 * 1024
          for (let offset = 0; offset < bytes.length; offset += chunkSize) {
            await invoke('write_file_export', bytes.subarray(offset, offset + chunkSize), {
              headers: { 'x-export-id': String(id) },
            })
          }
        },
      }))
      await invoke('finish_file_export', { resourceId: id })
    } finally {
      await output.close()
    }
    return
  }

  const pickerWindow = window as Window & { showSaveFilePicker?: SaveFilePicker }
  const unavailable = '无法打开保存窗口，请用 Chrome 或 Edge 在独立标签页打开本机预览，或使用桌面版。'
  if (!pickerWindow.showSaveFilePicker) throw new Error(unavailable)

  const extension = suggestedName.match(/\.[a-z\d]{1,15}$/i)?.[0].toLowerCase()
  let file: FileSystemFileHandle
  try {
    file = await pickerWindow.showSaveFilePicker({
      suggestedName,
      types: mimeType && extension ? [{ accept: { [mimeType]: [extension] } }] : undefined,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    if (err instanceof DOMException && err.name === 'SecurityError') throw new Error(unavailable)
    throw err
  }

  const source = await openStream()
  await source.pipeTo(await file.createWritable())
}
