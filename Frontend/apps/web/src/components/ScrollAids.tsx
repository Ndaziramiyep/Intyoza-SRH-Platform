import { useEffect, useState } from 'react'
import { useLanguage } from '../i18n/context'
import { scrollToY } from '../lib/useScrollMemory'
import { Icon } from './Icon'

/** A round button that appears after scrolling a couple of screens, and glides back to the top. */
export function BackToTop() {
  const { t } = useLanguage()
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > window.innerHeight * 1.5)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <button
      type="button"
      className="back-to-top icon-btn size-11 bg-surface shadow-(--shadow-soft)"
      data-shown={shown}
      aria-hidden={!shown}
      tabIndex={shown ? 0 : -1}
      aria-label={t('common.backToTop')}
      title={t('common.backToTop')}
      onClick={() => {
        scrollToY(0)
        // Keyboard users land at the top of the page too.
        document.getElementById('main')?.focus({ preventScroll: true })
      }}
    >
      <Icon name="arrowRight" size={18} className="-rotate-90" />
    </button>
  )
}
