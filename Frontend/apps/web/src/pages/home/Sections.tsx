import { type ReactNode } from 'react'
import { Link } from 'react-router-dom'
// Section photos. From the homepage set in assets/homepage (supplied by the team; check their licenses
// before launch): a group discussion. Free under the Unsplash
// License: two friends posing (Michael Odida) and two friends hugging (Eye for Ebony).
import twoLadies from '../../assets/hero/two-ladies.webp'
import youthLearning from '../../assets/hero/youth-learning.webp'
import expecting from '../../assets/community/expecting-parents.webp'
import menstrual from '../../assets/community/menstrual-reproductive.webp'
import parenting from '../../assets/community/parenting-childcare.webp'
import relationships from '../../assets/community/relationships-wellbeing.webp'
import youngParents from '../../assets/community/young-mothers-fathers.webp'
import { Icon, type IconName } from '../../components/Icon'
import { pick, useLanguage } from '../../i18n/context'
import { usePrivacy } from '../../privacy/context'
import { fill, type TKey } from '@intyoza/shared/i18n/translations'
import type { LearnLibrary } from '@intyoza/shared/learn/library'

/* ── Shared pieces ─────────────────────────────────────────────────────── */

function SectionHead({ id, eyebrow, title, sub }: { id: string; eyebrow: TKey; title: TKey; sub?: TKey }) {
  const { t } = useLanguage()
  return (
    <div className="section-head">
      <p className="eyebrow m-0 mb-3.5">{t(eyebrow)}</p>
      <h2 id={id} className="section-title">
        {t(title)}
      </h2>
      {sub && <p className="lede">{t(sub)}</p>}
    </div>
  )
}

/* ── Trust strip ───────────────────────────────────────────────────────── */

export function TrustStrip({ clinics }: { clinics: number }) {
  const { t } = useLanguage()
  const items: { icon: IconName; label: string; text: TKey; tone: string; to: string }[] = [
    { icon: 'lock', label: t('land.trustPrivate'), text: 'land.trustPrivateText', tone: 'peach', to: '/about' },
    { icon: 'wifiOff', label: t('land.trustOffline'), text: 'land.trustOfflineText', tone: 'mint', to: '/learn' },
    { icon: 'heart', label: t('land.trustFree'), text: 'land.trustFreeText', tone: 'rose', to: '/about' },
    { icon: 'globe', label: t('land.trustLanguages'), text: 'land.trustLanguagesText', tone: 'sky', to: '/about' },
    { icon: 'pin', label: clinics > 1 ? fill(t('land.trustClinics'), { n: clinics }) : t('feature.services.title'), text: 'land.trustClinicsText', tone: 'lavender', to: '/services' },
    { icon: 'shield', label: t('land.trustVerified'), text: 'land.trustVerifiedText', tone: 'lilac', to: '/learn' },
  ]

  return (
    <section id="features" className="container pt-0" aria-labelledby="trust-title">
      <div className="mx-auto mb-7 max-w-[640px] text-center">
        <h2 id="trust-title" className="m-0 font-display text-[clamp(1.5rem,2.6vw,2rem)] font-bold tracking-tight">
          {t('land.trustTitle')}
        </h2>
        <p className="mt-2 mb-0 text-muted">{t('land.trustSub')}</p>
      </div>
      <ul className="grid grid-cols-3 gap-4 max-[900px]:grid-cols-2 max-[560px]:grid-cols-1">
        {items.map((item) => (
          <li key={item.icon} className="trust-card">
            <span className="trust-icon" data-tone={item.tone}>
              <Icon name={item.icon} size={22} />
            </span>
            <h3 className="m-0 font-display text-[1.2rem] leading-[1.25] font-bold tracking-[-0.015em] text-fg">{item.label}</h3>
            <p className="trust-description m-0 text-[0.9rem] leading-snug text-muted">{t(item.text)}</p>
            <Link to={item.to} className="trust-btn">
              {t('land.learnMore')} <Icon name="chevronRight" size={16} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ── Stories ───────────────────────────────────────────────────────────── */

const STORIES: { quote: TKey; by: TKey; image: string }[] = [
  { quote: 'land.story1', by: 'land.story1By', image: twoLadies },
  { quote: 'land.story2', by: 'land.story2By', image: youthLearning },
]

export function Stories() {
  const { t } = useLanguage()

  return (
    <section className="reveal section container" aria-labelledby="stories-title">
      <div className="section-head mb-7">
        <p className="eyebrow m-0 mb-3">{t('land.storiesEyebrow')}</p>
        <h2 id="stories-title" className="section-title">{t('land.storiesTitle')}</h2>
        <p className="lede">{t('land.storiesNote')}</p>
      </div>
      <ul className="mx-auto grid max-w-[980px] grid-cols-2 gap-5 max-[720px]:grid-cols-1">
        {STORIES.map((story) => (
          <li key={story.quote} className="card overflow-hidden p-0">
            <img src={story.image} alt="" loading="lazy" className="h-44 w-full object-cover sm:h-48" />
            <figure className="m-0 p-5 sm:p-6">
              <blockquote className="m-0 font-display text-[clamp(1rem,1.5vw,1.15rem)] leading-relaxed font-medium text-fg">“{t(story.quote)}”</blockquote>
              <figcaption className="mt-4 border-t border-line pt-3 text-[0.9rem] font-semibold text-muted">
                {t(story.by)}
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ── Learning Hub articles (cover with an overlapping card) ────────────── */

const COVERS = [menstrual, relationships, expecting, parenting, youngParents]

export function Articles({ library }: { library: LearnLibrary }) {
  const { t, lang } = useLanguage()
  const articles = library.items.slice(0, 3)
  if (!articles.length) return null

  return (
    <section className="reveal section container" aria-labelledby="articles-title">
      <SectionHead id="articles-title" eyebrow="land.articlesEyebrow" title="land.articlesTitle" sub="land.articlesSub" />
      <ul className="stagger grid grid-cols-3 gap-6 max-[900px]:grid-cols-2 max-[600px]:grid-cols-1">
        {articles.map((item, i) => (
          <li key={item.id}>
            <Link to={`/learn/${item.id}`} className="cover-zoom group flex h-full flex-col text-fg no-underline">
              <span className="block aspect-[4/3] overflow-hidden rounded-[24px] bg-brand-soft">
                <img src={COVERS[i % COVERS.length]} alt="" loading="lazy" className="h-full w-full object-cover" />
              </span>
              <span className="card-hover relative mx-5 -mt-16 flex flex-1 flex-col rounded-[20px] border border-line bg-surface p-5 text-center shadow-[var(--shadow-soft)]">
                <span className="text-[0.78rem] font-semibold tracking-[0.06em] text-muted uppercase">
                  {t(`format.${item.format}`)}
                  {item.minutes > 0 && ` · ${fill(t('land.minRead'), { n: item.minutes })}`}
                </span>
                <strong className="mt-2 font-display text-[1.1rem] leading-snug font-bold">{pick(item.title, lang)}</strong>
                <span className="mt-auto inline-flex items-center justify-center gap-1.5 pt-4 text-[0.92rem] font-semibold text-brand">
                  {t('land.readMore')} <Icon name="arrowRight" size={16} />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ── Safety & privacy ──────────────────────────────────────────────────── */

export function Safety() {
  const { t } = useLanguage()
  const { openSettings } = usePrivacy()
  const pillars: { icon: IconName; title: TKey; text: TKey; action?: ReactNode }[] = [
    { icon: 'lock', title: 'land.safeData', text: 'land.safeDataText' },
    {
      icon: 'check',
      title: 'land.safeConsent',
      text: 'land.safeConsentText',
      action: (
        <button type="button" className="link-inline mt-4 inline-flex items-center gap-1.5 text-[0.92rem] no-underline" onClick={openSettings}>
          {t('land.manageChoices')} <Icon name="arrowRight" size={16} />
        </button>
      ),
    },
    { icon: 'alert', title: 'land.safeHelp', text: 'land.safeHelpText' },
  ]

  return (
    <section id="safety" className="reveal section container pt-0" aria-labelledby="safety-title">
      <SectionHead id="safety-title" eyebrow="land.safetyEyebrow" title="land.safetyTitle" />
      <ul className="grid grid-cols-3 gap-6 max-[760px]:grid-cols-1">
        {pillars.map((p) => (
          <li key={p.title} className="card flex flex-col p-5">
            <span className="icon-tile size-10 rounded-xl">
              <Icon name={p.icon} size={19} />
            </span>
            <h3 className="mt-3 mb-1.5 font-display text-[1.05rem] font-bold">{t(p.title)}</h3>
            <p className="m-0 text-[0.9rem] leading-normal text-muted">{t(p.text)}</p>
            {p.action}
          </li>
        ))}
      </ul>
    </section>
  )
}
