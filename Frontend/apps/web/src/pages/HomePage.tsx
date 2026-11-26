import { useFacilities } from '../features/services/useFacilities'
import { useLanguage } from '../i18n/context'
import { api } from '../lib/api'
import { useLearnLibrary } from '@intyoza/shared/learn/library'
import { Hero } from './home/Hero'
import { Articles, Safety, Stories, TrustStrip } from './home/Sections'

/**
 * The landing page: one long scroll, in the order of the design spec.
 * Live data is fetched once here and passed down: facilities (GET /facilities) and Learning Hub
 * articles (GET /learning/...). Each falls back to the
 * content built into the app when the backend has none or can't be reached.
 */
export function HomePage() {
  const { lang } = useLanguage()
  const { facilities } = useFacilities()
  const library = useLearnLibrary(api, lang)

  return (
    <>
      <Hero />
      {/* The sections below share a consistent, fluid vertical rhythm (see .home-flow). */}
      <div className="home-flow">
        <TrustStrip clinics={facilities.length} />
        <Articles library={library} />
        <Stories />
        <Safety />
      </div>
    </>
  )
}
