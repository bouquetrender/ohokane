import { useEffect, useRef, type ComponentProps } from 'react'

export function HoldButton({ onHold, onClick, ...props }: ComponentProps<'button'> & { onHold: () => void }) {
  const timer = useRef<number | undefined>(undefined)
  const held = useRef(false)
  const origin = useRef({ x: 0, y: 0 })
  const cancel = () => window.clearTimeout(timer.current)
  useEffect(() => cancel, [])

  function hold() {
    if (held.current) return
    held.current = true
    onHold()
  }

  return <button {...props}
    onPointerDown={event => {
      cancel()
      held.current = false
      if (!event.isPrimary || event.button !== 0) return
      origin.current = { x: event.clientX, y: event.clientY }
      timer.current = window.setTimeout(hold, 520)
    }}
    onPointerMove={event => {
      if (Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > 10) cancel()
    }}
    onPointerLeave={cancel} onPointerCancel={cancel} onPointerUp={cancel}
    onContextMenu={event => { event.preventDefault(); cancel(); hold() }}
    onClick={event => {
      if (!held.current || event.detail === 0) onClick?.(event)
      held.current = false
    }}/>
}
