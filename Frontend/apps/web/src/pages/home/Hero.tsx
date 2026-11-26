import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import tabletsPhoto from '../../assets/homepage/SRH01.jpg'
import talkingPhoto from '../../assets/homepage/friends-talking.webp'
import learningPhoto from '../../assets/homepage/youth-learning.webp'
import { Icon } from '../../components/Icon'
import { useChatWidget } from '../../features/ask/chatWidgetContext'
import type { TKey } from '@intyoza/shared/i18n/translations'
import { useLanguage } from '../../i18n/context'

const SLIDE_MS = 7000

type Slide = {
  title1: TKey
  title2: TKey
  sub: TKey
  cta: { label: TKey; to?: string }
  /** Supporting hero photo. */
  photo: string
  /** CSS object-position, so faces stay in frame when the photo is cropped. */
  focus: string
  card: ReactNode
}

/** Compact feature preview shown over the hero photo. */
function GlassCard({ children }: { children: ReactNode }) {
  return <div className="hero-glass-card w-[300px] rounded-[20px] border border-line bg-surface p-4 text-fg shadow-[var(--shadow-soft)]">{children}</div>
}

function ChatCard() {
  const { t } = useLanguage()
  return (
    <GlassCard>
      <div className="flex items-center gap-2 text-[0.8rem] text-muted">
        <span className="size-2 rounded-full bg-brand" aria-hidden="true" /> Intyoza · {t('land.heroOnline')}
      </div>
      <p className="mt-3 mb-2 ml-auto w-fit max-w-[90%] rounded-[14px_14px_4px_14px] bg-brand px-3 py-1.5 text-[0.85rem] text-on-brand">{t('home.previewQ')}</p>
      <p className="m-0 rounded-[14px_14px_14px_4px] bg-surface-2 px-3 py-2 text-[0.83rem] leading-snug">
        <span className="line-clamp-3">{t('home.previewA')}</span>
      </p>
    </GlassCard>
  )
}

function LearnCard() {
  const { t } = useLanguage()
  return (
    <GlassCard>
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
          <Icon name="book" size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <strong className="block truncate text-[0.92rem]">{t('nav.learn')}</strong>
          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-2">
            <span className="block h-full w-[68%] rounded-full bg-brand" />
          </span>
        </div>
      </div>
    </GlassCard>
  )
}

function CareCard() {
  const { t } = useLanguage()
  return (
    <GlassCard>
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
          <Icon name="phone" size={18} />
        </span>
        <div className="min-w-0">
          <strong className="block text-[0.92rem]">{t('feature.services.title')}</strong>
          <span className="text-[0.85rem] text-muted">114 · 116 · 912</span>
        </div>
      </div>
    </GlassCard>
  )
}

const SLIDES: Slide[] = [
  {
    title1: 'land.title1',
    title2: 'land.title2',
    sub: 'land.sub',
    cta: { label: 'land.getStarted' },
    photo: tabletsPhoto,
    focus: '50% 30%',
    card: <ChatCard />,
  },
  {
    title1: 'land.slide2Title1',
    title2: 'land.slide2Title2',
    sub: 'land.slide2Sub',
    cta: { label: 'home.ctaLearn', to: '/learn' },
    photo: learningPhoto,
    focus: '50% 40%',
    card: <LearnCard />,
  },
  {
    title1: 'land.slide3Title1',
    title2: 'land.slide3Title2',
    sub: 'land.slide3Sub',
    cta: { label: 'home.ctaServices', to: '/services' },
    photo: talkingPhoto,
    focus: '50% 40%',
    card: <CareCard />,
  },
]

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Editorial split hero with three slides: ask, learn, find care. */
export function Hero() {
  const { t } = useLanguage()
  const { openChat } = useChatWidget()
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (paused || prefersReducedMotion()) return
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % SLIDES.length), SLIDE_MS)
    return () => window.clearTimeout(timer)
  }, [index, paused])

  const go = (i: number) => setIndex((i + SLIDES.length) % SLIDES.length)

  // Slide arrows stay beside the call to action; hidden slides are inert.
  const controls = (
    <div className="flex items-center gap-2">
      <button type="button" className="hero-arrow" aria-label={t('land.prev')} onClick={() => go(index - 1)}>
        <Icon name="arrowLeft" size={16} />
      </button>
      <button type="button" className="hero-arrow" aria-label={t('land.next')} onClick={() => go(index + 1)}>
        <Icon name="arrowRight" size={16} />
      </button>
    </div>
  )

  return (
    <section
      className="hero-photo"
      aria-roledescription="carousel"
      aria-label="Intyoza"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false)
      }}
    >
      <div className="hero-frame">
        <div className="hero-slides grid min-h-0 flex-1">
          {SLIDES.map((slide, i) => {
            const active = i === index
            return (
              <div
                key={slide.title1}
                className="hero-slide"
                data-active={active}
                aria-hidden={!active}
                inert={!active}
                role="group"
                aria-roledescription="slide"
                aria-label={`${i + 1} / ${SLIDES.length}`}
              >
                <div className="hero-copy">
                  {/* Only the first slide's headline is the page's main heading. */}
                  {i === 0 ? (
                    <h1 className="hero-title">
                      {t(slide.title1)} <span className="hero-title-accent">{t(slide.title2)}</span>
                    </h1>
                  ) : (
                    <h2 className="hero-title" role="heading" aria-level={2}>
                      {t(slide.title1)} <span className="hero-title-accent">{t(slide.title2)}</span>
                    </h2>
                  )}
                  <p className="hero-sub m-0 max-w-[48ch] text-[clamp(0.9rem,1.1vw,1rem)] leading-[1.7] text-muted">{t(slide.sub)}</p>
                  <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
                    <div className="flex flex-wrap gap-3 max-[480px]:w-full max-[480px]:flex-col">
                      {slide.cta.to ? (
                        <Link to={slide.cta.to} className="btn btn-primary min-h-12 px-6">
                          {t(slide.cta.label)} <Icon name="arrowRight" size={18} />
                        </Link>
                      ) : (
                        <button type="button" className="btn btn-primary min-h-12 px-6" onClick={openChat}>
                          {t(slide.cta.label)} <Icon name="arrowRight" size={18} />
                        </button>
                      )}
                      <Link to={{ hash: 'how' }} className="btn btn-outline min-h-12 px-6">
                        {t('land.seeHow')}
                      </Link>
                    </div>
                    {controls}
                  </div>
                </div>
                <div className="hero-visual">
                  <img src={slide.photo} alt="" fetchPriority={i === 0 ? 'high' : undefined} className="hero-photo-img" style={{ objectPosition: slide.focus }} />
                  <div className="hero-card">{slide.card}</div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
