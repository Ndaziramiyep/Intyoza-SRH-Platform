import { PageHero } from '../components/PageHero'
import { TeamCard } from '../components/TeamCard'
import { useLanguage } from '../i18n/context'
import { TEAM } from '../lib/team'

/** About Intyoza: who it is for, the team, and the privacy and terms. */
export function AboutPage() {
  const { t } = useLanguage()

  return (
    <>
      <PageHero className="centered-page-hero" eyebrow="Intyoza" title={t('about.title')} lede={t('about.text')} spot="community" />

      <div className="container">
        <section className="reveal section pb-0" aria-labelledby="team-title">
          <div className="section-head">
            <p className="eyebrow m-0 mb-3.5">Intyoza</p>
            <h2 id="team-title" className="section-title">
              {t('home.teamTitle')}
            </h2>
          </div>
          <ul className="stagger grid grid-cols-4 gap-6 max-[900px]:grid-cols-2 max-[480px]:mx-auto max-[480px]:max-w-[320px] max-[480px]:grid-cols-1">
            {TEAM.map((member) => (
              <TeamCard key={member.name} member={member} />
            ))}
          </ul>
        </section>

        <section id="terms" className="section pb-0" aria-label={`${t('footer.privacy')} and ${t('footer.terms')}`}>
          <div className="grid grid-cols-2 items-stretch gap-6 max-[800px]:grid-cols-1">
            <article className="dash-card flex flex-col gap-4 p-[clamp(24px,4vw,40px)]">
              <h2 id="privacy-title" className="m-0 font-display text-[clamp(1.6rem,2.8vw,2rem)] font-bold tracking-tight">
                Privacy
              </h2>
              <p className="m-0 text-[1.02rem] leading-relaxed text-muted">{t('about.privacy')}</p>
            </article>

            <article className="dash-card flex flex-col gap-4 p-[clamp(24px,4vw,40px)]">
              <h2 className="m-0 font-display text-[clamp(1.6rem,2.8vw,2rem)] font-bold tracking-tight">
                {t('footer.terms')}
              </h2>
              <div className="grid gap-3 text-[1.02rem] leading-relaxed text-muted [&_p]:m-0">
                <p>{t('about.terms1')}</p>
                <p>{t('about.terms2')}</p>
                <p>{t('about.terms3')}</p>
              </div>
            </article>
          </div>
        </section>
      </div>
    </>
  )
}
