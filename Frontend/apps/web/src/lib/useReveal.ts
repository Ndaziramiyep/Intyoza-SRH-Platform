import { useEffect } from 'react'

/**
 * Fades in each .reveal section as it scrolls into view. Sections that render later (after data
 * loads, or when a tab changes) are picked up too, so none can stay invisible.
 */
export function useReveal(page: string) {
  useEffect(() => {
    const show = (el: Element) => el.classList.add('in')
    if (!('IntersectionObserver' in window)) {
      const showAll = () => document.querySelectorAll('.reveal:not(.in)').forEach(show)
      showAll()
      const late = new MutationObserver(showAll)
      late.observe(document.body, { childList: true, subtree: true })
      return () => late.disconnect()
    }

    const watched = new WeakSet<Element>()
    const inView = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          show(entry.target)
          inView.unobserve(entry.target)
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    )
    const watch = () => {
      document.querySelectorAll('.reveal:not(.in)').forEach((el) => {
        if (watched.has(el)) return
        watched.add(el)
        inView.observe(el)
      })
    }

    watch()
    // New sections: check again once React has added them (batched per frame).
    let frame = 0
    const late = new MutationObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(watch)
    })
    late.observe(document.body, { childList: true, subtree: true })

    return () => {
      cancelAnimationFrame(frame)
      late.disconnect()
      inView.disconnect()
    }
  }, [page])
}
