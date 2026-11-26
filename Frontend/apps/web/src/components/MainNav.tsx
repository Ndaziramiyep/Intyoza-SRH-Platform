import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useAccount } from '../features/account/context'
import { useLanguage } from '../i18n/context'
import { ThemeToggle } from '../theme/ThemeToggle'
import type { TKey } from '@intyoza/shared/i18n/translations'
import { Brand } from './Brand'
import { Icon, type IconName } from './Icon'
import { Spot, type SpotName } from './Illustrations'
import { LanguageSwitch } from './LanguageSwitch'

/** The parts of the app, shown under "Features" and in the phone drawer. */
const FEATURES: { to: string; spot: SpotName; icon: IconName; title: TKey; text: TKey; tab: TKey }[] = [
  { to: '/ask', spot: 'ask', icon: 'chat', title: 'feature.ask.title', text: 'home.ctaAsk', tab: 'nav.ask' },
  { to: '/services', spot: 'services', icon: 'pin', title: 'feature.services.title', text: 'home.ctaServices', tab: 'nav.services' },
  { to: '/community', spot: 'community', icon: 'users', title: 'feature.community.title', text: 'home.ctaCommunity', tab: 'nav.community' },
  { to: '/learn', spot: 'learn', icon: 'book', title: 'feature.learn.title', text: 'home.ctaLearn', tab: 'nav.learn' },
  { to: '/myths', spot: 'myths', icon: 'help', title: 'feature.myths.title', text: 'home.ctaMyths', tab: 'nav.myths' },
]

// A pointer can cross the small gap between the button and the menu without it closing.
const CLOSE_DELAY_MS = 180

const currentFeature = (pathname: string) => FEATURES.find((f) => pathname === f.to || pathname.startsWith(`${f.to}/`))?.to ?? null

const linkClass = (active: boolean, highlighted: boolean) =>
  `nav-link relative z-1 inline-flex items-center gap-1 rounded-sm px-3 py-2 text-[0.92rem] font-medium whitespace-nowrap no-underline ${
    highlighted ? 'text-brand' : active ? 'text-brand' : 'text-fg'
  }`

/** The picture menu under Features. */
function FeaturesMenu({ current, onChoose }: { current: string | null; onChoose: () => void }) {
  const { t } = useLanguage()

  return (
    <ul
      className="explore-panel relative grid w-[540px] grid-cols-2 gap-1 rounded-[24px] border border-line bg-surface p-2 shadow-[var(--shadow-soft)]"
    >
      {FEATURES.map((f) => (
        <li key={f.to}>
          <Link
            to={f.to}
            onClick={onChoose}
            aria-current={current === f.to ? 'page' : undefined}
            className="explore-item flex items-center gap-3 rounded-[16px] p-3 text-fg no-underline transition-colors"
          >
            <Spot name={f.spot} className="size-12 shrink-0" />
            <span className="min-w-0">
              <strong className="block leading-snug font-semibold">{t(f.title)}</strong>
              <span className="block text-[0.85rem] text-muted">{t(f.text)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Centre links on wide screens. Below 1280px the drawer (MobileMenu) takes over. */
export function MainNav() {
  const { t } = useLanguage()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const openedByHover = useRef(false)
  const closeTimer = useRef<number | undefined>(undefined)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const navRef = useRef<HTMLElement | null>(null)

  const feature = currentFeature(pathname)
  const current =
    pathname === '/how-it-works'
      ? 'how'
      : pathname === '/'
        ? 'home'
        : pathname.startsWith('/dashboard')
          ? 'dashboard'
          : pathname.startsWith('/about')
            ? 'about'
            : feature === '/learn'
              ? 'learn'
              : feature
                ? 'features'
                : null
  const close = () => {
    window.clearTimeout(closeTimer.current)
    setOpen(false)
  }

  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 1280px)')
    const onBreakpointChange = (event: MediaQueryListEvent) => {
      if (!event.matches) return
      window.clearTimeout(closeTimer.current)
      openedByHover.current = false
      setOpen(false)
    }
    mobile.addEventListener('change', onBreakpointChange)
    return () => mobile.removeEventListener('change', onBreakpointChange)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    const onPointer = (e: PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  return (
    <nav ref={navRef} aria-label={t('common.mainNav')} className="relative mx-auto flex items-center gap-0.5 max-[1280px]:hidden">

      <NavLink to="/" end className={linkClass(current === 'home', false)}>
        {t('nav.home')}
      </NavLink>

      {/* The logo leads home, while the dashboard stays in the account menu to keep the bar short. */}
      <div
        onMouseEnter={() => {
          window.clearTimeout(closeTimer.current)
          if (!open) openedByHover.current = true
          setOpen(true)
        }}
        onMouseLeave={() => {
          closeTimer.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY_MS)
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
        }}
      >
        <button
          type="button"
          ref={buttonRef}
          aria-expanded={open}
          aria-controls="features-menu"
          onClick={() => {
            // A click after the pointer already opened it keeps it open; the next one closes it.
            if (open && !openedByHover.current) setOpen(false)
            else setOpen(true)
            openedByHover.current = false
          }}
          className={`${linkClass(current === 'features', open)} pr-2.5`}
        >
          {t('nav.features')}
          <Icon name="chevronRight" size={14} className={`explore-chevron ${open ? '-rotate-90' : 'rotate-90'}`} />
        </button>

        {open && (
          <div id="features-menu" className="absolute top-full left-1/2 z-60 -translate-x-1/2 pt-3">
            <FeaturesMenu current={feature} onChoose={close} />
          </div>
        )}
      </div>

      <NavLink to="/how-it-works" className={linkClass(current === 'how', false)}>
        {t('nav.how')}
      </NavLink>

      <NavLink to="/learn" className={linkClass(current === 'learn', false)}>
        {t('footer.learn')}
      </NavLink>

      <NavLink to="/about" className={linkClass(current === 'about', false)}>
        {t('footer.about')}
      </NavLink>
    </nav>
  )
}

/** Below 1280px: a menu button that opens a full-screen drawer with every link and setting. */
export function MobileMenu() {
  const { t } = useLanguage()
  const { account } = useAccount()
  const loggedIn = account?.mode === 'account'
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  // The drawer is a mobile-only surface. Close it at the same breakpoint that reveals MainNav.
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1281px)')
    const onBreakpointChange = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false)
    }
    desktop.addEventListener('change', onBreakpointChange)
    return () => desktop.removeEventListener('change', onBreakpointChange)
  }, [])

  // Closing on navigation: the route (or hash) changed while the drawer was open.
  const [seen, setSeen] = useState(location.key)
  if (seen !== location.key) {
    setSeen(location.key)
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
      // Keep keyboard focus inside the open drawer.
      if (e.key === 'Tab' && panelRef.current) {
        const items = panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)')
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last?.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first?.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    const button = buttonRef.current
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
      if (window.matchMedia('(max-width: 1280px)').matches) button?.focus()
    }
  }, [open])

  const item = 'flex min-h-12 items-center gap-3 rounded-2xl px-3 text-[1.05rem] font-semibold text-fg no-underline hover:bg-brand-soft hover:text-brand'

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="icon-btn min-[1281px]:hidden"
        aria-label={t('nav.openMenu')}
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => setOpen(true)}
      >
        <Icon name="menu" size={20} />
      </button>

      {open &&
        createPortal(
          <div
            id="mobile-menu"
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('nav.menu')}
            // A selected navigation link always closes the drawer.
            onClick={(e) => {
              if ((e.target as Element).closest('a')) setOpen(false)
            }}
            className="drawer-enter fixed inset-0 z-[90] flex flex-col overflow-y-auto bg-bg"
          >
            <div className="container flex h-[var(--header-h)] shrink-0 items-center justify-between gap-3">
              <Brand />
              <button type="button" className="icon-btn" aria-label={t('nav.closeMenu')} onClick={() => setOpen(false)}>
                <Icon name="close" size={20} />
              </button>
            </div>

            <nav aria-label={t('common.mainNav')} className="container stagger grid flex-1 content-start gap-1 py-4">
              <NavLink to="/" end className={item}>
                <span className="icon-tile size-10 rounded-xl">
                  <Icon name="home" size={19} />
                </span>
                {t('nav.home')}
              </NavLink>
              <Link to="/#features" className={item}>
                <span className="icon-tile size-10 rounded-xl">
                  <Icon name="spark" size={19} />
                </span>
                {t('nav.features')}
              </Link>
              <NavLink to="/how-it-works" className={item}>
                <span className="icon-tile size-10 rounded-xl">
                  <Icon name="check" size={19} />
                </span>
                {t('nav.how')}
              </NavLink>
              <NavLink to="/learn" className={item}>
                <span className="icon-tile size-10 rounded-xl">
                  <Icon name="book" size={19} />
                </span>
                {t('footer.learn')}
              </NavLink>
              <NavLink to="/about" className={item}>
                <span className="icon-tile size-10 rounded-xl">
                  <Icon name="info" size={19} />
                </span>
                {t('footer.about')}
              </NavLink>
            </nav>

            <div className="container grid shrink-0 gap-3 border-t border-line py-5 pb-[max(20px,env(safe-area-inset-bottom))]">
              <div className="flex items-center justify-between gap-3">
                <LanguageSwitch />
                <ThemeToggle />
              </div>
              {!loggedIn && (
                <Link to="/login" className="btn btn-ghost w-full">
                  {t('nav.login')}
                </Link>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
