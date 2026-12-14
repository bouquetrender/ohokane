import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronLeft, X } from 'lucide-react'

export function Sheet({ title, close, back, backLabel = '返回', children }: {
  title: string; close: () => void; back?: () => void; backLabel?: string; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const header = useRef<HTMLElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    if (header.current?.contains(document.activeElement)) {
      header.current.focus({ preventScroll: true })
    }
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={title}
      onCancel={event => {
        event.preventDefault()
        event.stopPropagation()
        if (back) back()
        else close()
      }}
      onClick={event => { if (event.target === event.currentTarget) close() }}>
      <div className="sheet">
        <header ref={header} tabIndex={-1} className="flex items-center justify-between mb-5 outline-none">
          {back && <button className="icon-btn -ml-3 shrink-0" aria-label={backLabel} onClick={back}><ChevronLeft size={21}/></button>}
          <h2 className="text-lg font-semibold flex-1 wrap-anywhere">{title}</h2>
          <button className="icon-btn -mr-2 shrink-0" aria-label="关闭" onClick={close}><X size={21} /></button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
