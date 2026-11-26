import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../components/Icon'
import { PageHero } from '../components/PageHero'
import { useChatWidget } from '../features/ask/chatWidgetContext'
import { useLanguage } from '../i18n/context'

const steps: { title: 'land.step1' | 'land.step2' | 'land.step3' | 'land.step4' | 'land.step5'; text: 'land.step1Text' | 'land.step2Text' | 'land.step3Text' | 'land.step4Text' | 'land.step5Text'; icon: IconName; to: string | null; action: 'land.getStarted' | 'feature.learn.title' | 'feature.services.title' | 'feature.myths.title' | 'feature.community.title' }[] = [
  { title: 'land.step1', text: 'land.step1Text', icon: 'chat', to: null, action: 'land.getStarted' },
  { title: 'land.step2', text: 'land.step2Text', icon: 'check', to: '/learn', action: 'feature.learn.title' },
  { title: 'land.step3', text: 'land.step3Text', icon: 'pin', to: '/services', action: 'feature.services.title' },
  { title: 'land.step4', text: 'land.step4Text', icon: 'help', to: '/myths', action: 'feature.myths.title' },
  { title: 'land.step5', text: 'land.step5Text', icon: 'users', to: '/community', action: 'feature.community.title' },
]

/** Full guide to the platform journey; the landing page keeps this section concise by linking here. */
export function HowItWorksPage() {
  const { t } = useLanguage()
  const { openChat } = useChatWidget()

  return (
    <>
      <PageHero className="centered-page-hero" eyebrow={t('land.howEyebrow')} title={t('land.howTitle')} lede={t('land.howText')} spot="ask" />
      <div className="container pb-[var(--section-y)]">
        <section aria-label={t('land.howTitle')} className="mx-auto max-w-[860px]">
          <ol className="grid gap-0 border-l-2 border-brand/20 max-sm:ml-2">
            {steps.map((step, index) => (
              <li key={step.title} className="relative -ml-[19px] grid grid-cols-[36px_minmax(0,1fr)] gap-5 pb-7 last:pb-0">
                <span className="mt-5 grid size-9 place-items-center rounded-full bg-brand font-display text-sm font-bold text-on-brand">
                  0{index + 1}
                </span>
                <div className="card grid gap-4 p-[clamp(20px,3vw,28px)] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="flex items-start gap-4">
                    <span className="icon-tile size-11 shrink-0 rounded-xl"><Icon name={step.icon} size={21} /></span>
                    <div>
                      <h2 className="m-0 font-display text-xl font-bold">{t(step.title)}</h2>
                      <p className="mt-1.5 mb-0 leading-relaxed text-muted">{t(step.text)}</p>
                    </div>
                  </div>
                {step.to ? (
                    <Link to={step.to} className="btn btn-outline min-h-11 justify-center px-5">
                      {t(step.action)}
                    </Link>
                  ) : (
                    <button type="button" className="btn btn-primary min-h-11 justify-center px-5" onClick={openChat}>
                      {t(step.action)}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  )
}
