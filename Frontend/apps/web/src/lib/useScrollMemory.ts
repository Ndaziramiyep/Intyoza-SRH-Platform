import { useEffect, useLayoutEffect } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

// Where each page in the history was scrolled to. In memory only: nothing about browsing is written
// to the device, and a reload simply starts at the top.
const positions = new Map<string, number>()
let scrollFrame = 0
let stopCurrentScroll: () => void = () => {}

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** A slower, interruptible scroll for navigation links and back-to-top actions. */
export function scrollToY(target: number, smooth = true) {
  stopCurrentScroll()
  const top = Math.max(0, target)
  if (!smooth || reduceMotion()) {
    window.scrollTo({ top, behavior: 'auto' })
    return
  }

  const start = window.scrollY
  const distance = top - start
  if (Math.abs(distance) < 1) return

  if (Math.abs(distance) < 80) {
    window.scrollTo({ top, behavior: 'auto' })
    return
  }
  const duration = Math.min(1900, Math.max(1100, Math.abs(distance) * 0.55))
  let started: number | undefined
  const onUserInput = () => stopCurrentScroll()
  const onKeyDown = (event: KeyboardEvent) => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) onUserInput()
  }
  const cleanup = () => {
    cancelAnimationFrame(scrollFrame)
    window.removeEventListener('wheel', onUserInput)
    window.removeEventListener('touchstart', onUserInput)
    window.removeEventListener('keydown', onKeyDown)
    stopCurrentScroll = () => undefined
  }
  stopCurrentScroll = cleanup
  window.addEventListener('wheel', onUserInput, { passive: true })
  window.addEventListener('touchstart', onUserInput, { passive: true })
  window.addEventListener('keydown', onKeyDown)

  const animate = (time: number) => {
    started ??= time
    const progress = Math.min(1, (time - started) / duration)
    const eased = 0.5 - Math.cos(Math.PI * progress) / 2
    window.scrollTo(0, start + distance * eased)
    if (progress < 1) scrollFrame = requestAnimationFrame(animate)
    else cleanup()
  }
  scrollFrame = requestAnimationFrame(animate)
}

/** Scrolls to an element by id, below the sticky header (see scroll-padding-top in global.css). */
export function scrollToId(id: string, smooth = true) {
  const el = document.getElementById(id)
  if (!el) return false
  const topInset = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0
  const topMargin = Number.parseFloat(getComputedStyle(el).scrollMarginTop) || 0
  scrollToY(window.scrollY + el.getBoundingClientRect().top - topInset - topMargin, smooth)
  return true
}

/**
 * Scrolling between pages, the way people expect it:
 * - a new page opens at the top;
 * - Back and Forward return to where you were on that page;
 * - a link to a section hash scrolls to it once it has rendered.
 */
export function useScrollMemory() {
  const location = useLocation()
  const navigation = useNavigationType()

  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
  }, [])

  // Remember this page's position while it is on screen.
  useEffect(() => {
    let frame = 0
    const save = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => positions.set(location.key, window.scrollY))
    }
    window.addEventListener('scroll', save, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', save)
    }
  }, [location.key])

  useLayoutEffect(() => {
    if (location.hash) {
      const id = decodeURIComponent(location.hash.slice(1))
      if (scrollToId(id)) return
      // The section may render a moment later (lazy data); try for up to a second.
      let tries = 0
      const timer = window.setInterval(() => {
        if (scrollToId(id) || ++tries > 20) window.clearInterval(timer)
      }, 50)
      return () => window.clearInterval(timer)
    }

    const saved = navigation === 'POP' ? positions.get(location.key) : undefined
    if (saved === undefined) {
      window.scrollTo(0, 0)
      return
    }
    // Content loaded from the backend can make the page grow after the first paint, so keep
    // trying until the page is tall enough (or give up after ~1.5s).
    let frame = 0
    const started = performance.now()
    const restore = () => {
      const reachable = document.documentElement.scrollHeight - window.innerHeight >= saved
      window.scrollTo(0, saved)
      if (!reachable && performance.now() - started < 1500) frame = requestAnimationFrame(restore)
    }
    restore()
    return () => cancelAnimationFrame(frame)
  }, [location.key, location.hash, navigation])
}
