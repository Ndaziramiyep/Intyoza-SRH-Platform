import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { AccountButton } from '../features/account/AccountButton'
import { ChatWidget } from '../features/ask/ChatWidget'
import { ChatWidgetProvider } from '../features/ask/ChatWidgetProvider'
import { useLanguage } from '../i18n/context'
import { useReveal } from '../lib/useReveal'
import { useScrollMemory } from '../lib/useScrollMemory'
import { BackToTop } from './ScrollAids'
import { type TKey } from '@intyoza/shared/i18n/translations'
import { TEAM } from '../lib/team'
import { usePrivacy } from '../privacy/context'
import { ThemeToggle } from '../theme/ThemeToggle'
import { Brand } from './Brand'
import { Icon } from './Icon'
import { LanguageSwitch } from './LanguageSwitch'
import { MainNav, MobileMenu } from './MainNav'

// Free national lines in Rwanda, shown in the footer.
const HOTLINES: { number: string; key: TKey }[] = [
  { number: '912', key: 'hotline.ambulance' },
  { number: '112', key: 'hotline.policeShort' },
  { number: '114', key: 'hotline.health' },
  { number: '116', key: 'hotline.child' },
  { number: '3512', key: 'hotline.isangeShort' },
]

const PLATFORM: { to: string; key: TKey }[] = [
  { to: '/ask', key: 'nav.ask' },
  { to: '/services', key: 'nav.services' },
  { to: '/community', key: 'nav.community' },
  { to: '/myths', key: 'nav.myths' },
]

const LEARN: { to: string; key: TKey }[] = [
  { to: '/learn', key: 'nav.learn' },
  { to: '/how-it-works', key: 'nav.how' },
  { to: '/#safety', key: 'nav.safety' },
]

const footerHeading = 'mb-2 text-[0.9rem] font-semibold text-inherit'
const footerLink = 'text-inherit opacity-75 no-underline transition-opacity hover:opacity-100 hover:underline'

/** The header turns solid with a hairline once the page scrolls. */
function useScrolled() {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return scrolled
}

export function Layout() {
  const { t } = useLanguage()
  const { openSettings } = usePrivacy()
  const location = useLocation()
  const scrolled = useScrolled()
  // The landing page uses a white header and a quieter navigation treatment.
  const isHome = location.pathname === '/'
  useReveal(location.pathname)
  // New pages open at the top; section links scroll to their destination.
  useScrollMemory()

  return (
    <ChatWidgetProvider>
      <a href="#main" className="absolute top-2 -left-[9999px] z-[100] rounded-lg bg-brand px-3.5 py-2 text-on-brand focus:left-2">
        {t('common.skip')}
      </a>
      <header
        className={`sticky top-0 z-50 border-b backdrop-blur-xl transition-[background-color,border-color] duration-300 ${
          isHome ? 'site-header-home border-line/70 bg-bg/95' : scrolled ? 'border-line bg-bg/90' : 'border-transparent bg-bg/70'
        }`}
      >
        <div className="container flex h-[var(--header-h)] items-center gap-4 max-sm:gap-2">
          <Brand />

          <MainNav />

          <div className="ml-auto flex items-center gap-2 max-sm:gap-1.5 min-[1281px]:ml-0">
            <span className="max-[640px]:hidden">
              <LanguageSwitch />
            </span>
            <span className="max-[1280px]:hidden">
              <ThemeToggle />
            </span>
            <AccountButton />
            <MobileMenu />
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <div key={location.pathname} className="page-enter">
          <Outlet />
        </div>
      </main>

      <footer className="site-footer mt-0 pt-5 pb-3 text-[0.85rem]">
        <div className="container grid grid-cols-[1.5fr_1fr_1fr_1fr_1.25fr] gap-4 max-[1000px]:grid-cols-3 max-[640px]:grid-cols-2">
          <div className="max-[1000px]:col-span-3 max-[640px]:col-span-2">
            <p className="m-0 font-display text-[1.6rem] font-extrabold tracking-tight">Intyoza</p>
            <p className="mt-1 mb-2 max-w-[34ch] opacity-75">{t('footer.desc')}</p>
            <p className="m-0 flex max-w-[38ch] items-start gap-2 rounded-xl bg-[color-mix(in_srgb,currentColor_8%,transparent)] px-2 py-1.5 text-[0.78rem] leading-snug">
              <Icon name="info" size={17} className="mt-0.5 shrink-0" />
              {t('footer.disclaimer')}
            </p>
          </div>

          <nav aria-labelledby="footer-platform">
            <h2 id="footer-platform" className={footerHeading}>
              {t('footer.platform')}
            </h2>
            <ul className="space-y-1.5">
              {PLATFORM.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} className={footerLink}>
                    {t(item.key)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-labelledby="footer-learn">
            <h2 id="footer-learn" className={footerHeading}>
              {t('footer.learn')}
            </h2>
            <ul className="space-y-1.5">
              {LEARN.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} className={footerLink}>
                    {t(item.key)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-labelledby="footer-legal">
            <h2 id="footer-legal" className={footerHeading}>
              {t('footer.legal')}
            </h2>
            <ul className="space-y-1.5">
              <li>
                <button type="button" className={`${footerLink} cursor-pointer`} onClick={openSettings}>
                  {t('footer.privacy')}
                </button>
              </li>
              <li>
                <Link to="/about#terms" className={footerLink}>
                  {t('footer.terms')}
                </Link>
              </li>
              <li>
                <Link to="/about" className={footerLink}>
                  {t('footer.about')}
                </Link>
              </li>
            </ul>
          </nav>

          <section aria-labelledby="footer-emergency" className="max-[1000px]:col-span-3 max-[640px]:col-span-2">
            <h2 id="footer-emergency" className={`${footerHeading} flex items-center gap-2`}>
              <Icon name="phone" size={17} /> {t('footer.emergency')}
            </h2>
            <ul className="grid grid-cols-1 gap-1.5 max-[1000px]:grid-cols-3 max-[640px]:grid-cols-2">
              {HOTLINES.map((h) => (
                <li key={h.number}>
                  <a href={`tel:${h.number}`} className={`${footerLink} flex items-baseline gap-2`}>
                    <strong className="min-w-[3.2em] font-display text-[1.05rem] opacity-100">{h.number}</strong>
                    <span>{t(h.key)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="container mt-4">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-[color-mix(in_srgb,currentColor_15%,transparent)] pt-3 text-[0.8rem] opacity-75">
            <p className="m-0">© {new Date().getFullYear()} Intyoza</p>
            <p className="m-0">
              {t('footer.madeBy')} {TEAM.map((m) => m.name).join(' · ')}
            </p>
          </div>
        </div>
      </footer>

      <BackToTop />
      <ChatWidget />
    </ChatWidgetProvider>
  )
}
