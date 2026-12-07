import { useEffect, useRef, type RefObject } from 'react'
import { activateOverlay, releaseOverlay, overlayIsActive } from './overlayCoordinator'
const overlays: symbol[] = []
function selectPickerOpen(root: ParentNode = document) {
  return (
    typeof CSS !== 'undefined' &&
    CSS.supports('selector(select:open)') &&
    Boolean(root.querySelector('select:open'))
  )
}
export function dismissMenu(event: KeyboardEvent, root: ParentNode = document) {
  if (event.key !== 'Escape') return false
  if (selectPickerOpen(root)) return false
  const menus = [
    ...root.querySelectorAll<HTMLDetailsElement>(
      '.studio-menu[open],.command-more[open],.view-options[open],.cloud-session-menu[open],.graphics-preference[open]',
    ),
  ].filter((e) => e.getClientRects().length)
  const menu = menus.find((e) => e.contains(document.activeElement)) || menus.at(-1)
  if (!menu) return false
  event.preventDefault()
  event.stopImmediatePropagation()
  menu.open = false
  menu.querySelector<HTMLElement>('summary')?.focus()
  return true
}
export function useOverlay(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
  focus = true,
  trap = true,
  exclusive = true,
  closeOnMouseOut = false,
) {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!open) return
    const token = Symbol()
    overlays.push(token)
    const previous = document.activeElement as HTMLElement | null
    if (exclusive) activateOverlay(token, () => latest.current())
    const controls = () =>
      [
        ...(ref.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]',
        ) || []),
      ].filter((e) => e.getClientRects().length)
    if (focus && !ref.current?.contains(document.activeElement)) controls()[0]?.focus()
    const key = (event: KeyboardEvent) => {
      if (overlays.at(-1) !== token || (exclusive && !overlayIsActive(token))) return
      if (event.key === 'Escape') {
        if (selectPickerOpen()) return
        if (dismissMenu(event, ref.current?.getAttribute('aria-modal') === 'true' ? ref.current : document))
          return
        event.preventDefault()
        event.stopImmediatePropagation()
        latest.current()
        return
      }
      if (trap && event.key === 'Tab') {
        const items = controls(),
          first = items[0],
          last = items.at(-1)
        if (!first) {
          event.preventDefault()
          ref.current?.focus()
          return
        }
        if (
          event.shiftKey &&
          (!ref.current?.contains(document.activeElement) || document.activeElement === first)
        ) {
          event.preventDefault()
          last?.focus()
        } else if (
          !event.shiftKey &&
          (!ref.current?.contains(document.activeElement) || document.activeElement === last)
        ) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', key, true)
    const el = ref.current
    let leaveTimer: number | undefined
    const cancelLeave = () => {
      if (leaveTimer !== undefined) {
        window.clearTimeout(leaveTimer)
        leaveTimer = undefined
      }
    }
    const onLeave = () => {
      if (!closeOnMouseOut || selectPickerOpen()) return
      const active = document.activeElement as HTMLElement | null
      if (active && el?.contains(active) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) return
      cancelLeave()
      leaveTimer = window.setTimeout(() => {
        if (overlays.at(-1) === token && (!exclusive || overlayIsActive(token))) latest.current()
      }, 180)
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!closeOnMouseOut || !el) return
      if (overlays.at(-1) !== token || (exclusive && !overlayIsActive(token))) return
      if (!el.contains(event.target as Node)) latest.current()
    }
    if (closeOnMouseOut && el) {
      el.addEventListener('mouseleave', onLeave)
      el.addEventListener('mouseenter', cancelLeave)
      document.addEventListener('pointerdown', onPointerDown, true)
    }
    return () => {
      cancelLeave()
      overlays.splice(overlays.indexOf(token), 1)
      document.removeEventListener('keydown', key, true)
      if (closeOnMouseOut && el) {
        el.removeEventListener('mouseleave', onLeave)
        el.removeEventListener('mouseenter', cancelLeave)
        document.removeEventListener('pointerdown', onPointerDown, true)
      }
      const restore = exclusive ? releaseOverlay(token) : !overlays.length
      if (restore) {
        if (previous?.isConnected && previous.getClientRects().length) previous.focus()
        else document.querySelector<HTMLElement>('.studio-tool-dock button')?.focus()
      }
    }
  }, [open, ref, focus, trap, exclusive, closeOnMouseOut])
}
