import { useRef, useState, type DragEvent } from 'react'

export function useFileDrop(onFiles: (files: FileList) => void) {
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const dragDepthRef = useRef(0)

  const dropHandlers = {
    onDragEnter(event: DragEvent) {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      dragDepthRef.current += 1
      setIsDraggingFile(true)
    },
    onDragOver(event: DragEvent) {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    },
    onDragLeave(event: DragEvent) {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
      if (dragDepthRef.current === 0) setIsDraggingFile(false)
    },
    onDrop(event: DragEvent) {
      event.preventDefault()
      dragDepthRef.current = 0
      setIsDraggingFile(false)
      const { files } = event.dataTransfer
      if (files.length > 0) onFiles(files)
    },
  }

  return { isDraggingFile, dropHandlers }
}
