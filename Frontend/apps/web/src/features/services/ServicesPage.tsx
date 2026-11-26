import { PageHero } from '../../components/PageHero'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { useLanguage } from '../../i18n/context'
import type { TKey } from '@intyoza/shared/i18n/translations'
import { chatStore } from '../../lib/chat/chatStore'
import type { ServiceNeed } from '@intyoza/shared/chat/types'
import type { ServiceId } from '@intyoza/shared/services/types'
import {
  NEED_TO_SERVICES,
  bestCost,
  distanceKm,
  isOpenNow,
  isServiceNeed,
  needFromChat,
  needKey,
  serviceKey,
} from '@intyoza/shared/services/utils'
import { FacilityCard } from './FacilityCard'
import { useFacilities } from './useFacilities'

const ALL_SERVICES: ServiceId[] = [
  'consultation',
  'family-planning',
  'sti-testing',
  'hiv-testing',
  'hiv-treatment',
  'prep-pep',
  'maternal',
  'gbv',
  'counseling',
]
const INITIAL_RESULT_COUNT = 3
type Coords = { lat: number; lng: number }
type LocStatus = 'idle' | 'locating' | 'ok' | 'denied'
type FacilityCategory = 'all' | 'hospital' | 'clinic' | 'pharmacy'
const FACILITY_CATEGORIES: { id: FacilityCategory; label: TKey }[] = [
  { id: 'all', label: 'services.categoryAll' },
  { id: 'hospital', label: 'services.categoryHospital' },
  { id: 'clinic', label: 'services.categoryClinic' },
  { id: 'pharmacy', label: 'services.categoryPharmacy' },
]

export function ServicesPage() {
  const { t } = useLanguage()
  const { facilities, isSample, loading } = useFacilities()
  const [params, setParams] = useSearchParams()
  const needParam = params.get('need')

  // A need passed from the Ask Intyoza chat pre-selects the matching services.
  const [appliedNeed, setAppliedNeed] = useState<ServiceNeed | null>(isServiceNeed(needParam) ? needParam : null)
  const [selected, setSelected] = useState<ServiceId[]>(appliedNeed ? NEED_TO_SERVICES[appliedNeed] : [])
  const [suggestion, setSuggestion] = useState<'ask' | 'declined' | 'none'>(() =>
    !appliedNeed && chatStore.loadChat().length > 0 ? 'ask' : 'none',
  )

  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<FacilityCategory>('all')
  const [district, setDistrict] = useState('')
  const [freeOnly, setFreeOnly] = useState(false)
  const [youthOnly, setYouthOnly] = useState(false)
  const [openNow, setOpenNow] = useState(false)
  const [expandedResultsFor, setExpandedResultsFor] = useState<string | null>(null)
  const [coords, setCoords] = useState<Coords | null>(null)
  const [locStatus, setLocStatus] = useState<LocStatus>('idle')

  const districts = useMemo(() => [...new Set(facilities.map((f) => f.district))].sort(), [facilities])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    return facilities
      .filter((f) =>
        category === 'all' ||
        (category === 'hospital' && f.type === 'hospital') ||
        (category === 'clinic' && f.type === 'clinic') ||
        (category === 'pharmacy' && f.name.toLowerCase().includes('pharmacy')),
      )
      .filter((f) => !district || f.district === district)
      .filter((f) => !q || `${f.name} ${f.sector} ${f.district} ${f.address}`.toLowerCase().includes(q))
      .filter((f) => selected.length === 0 || f.services.some((s) => selected.includes(s.id)))
      .filter((f) => !freeOnly || bestCost(f, selected) === 'free')
      .filter((f) => !youthOnly || f.youthFriendly)
      .filter((f) => !openNow || isOpenNow(f))
      .map((f) => ({ facility: f, distance: coords ? distanceKm(coords, f) : undefined }))
      .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))
  }, [facilities, category, district, query, selected, freeOnly, youthOnly, openNow, coords])

  const resultFilterKey = JSON.stringify([category, district, query, selected, freeOnly, youthOnly, openNow, coords])
  const showAllResults = expandedResultsFor === resultFilterKey
  const displayedResults = showAllResults ? results : results.slice(0, INITIAL_RESULT_COUNT)

  const toggleService = (id: ServiceId) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  const applyNeed = (need: ServiceNeed | null) => {
    setAppliedNeed(need)
    setSelected(need ? NEED_TO_SERVICES[need] : [])
    if (!need && needParam) setParams({}, { replace: true })
  }

  const acceptSuggestion = () => {
    const need = needFromChat(chatStore.loadChat())
    setSuggestion('none')
    if (need) applyNeed(need)
  }

  const locate = () => {
    if (!('geolocation' in navigator)) return setLocStatus('denied')
    setLocStatus('locating')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        setLocStatus('ok')
      },
      () => setLocStatus('denied'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    )
  }

  return (
    <>
      <PageHero className="centered-page-hero page-hero-compact" eyebrow={t('nav.services')} title={t('feature.services.title')} lede={t('land.fServicesText')} spot="services" />
      <div className="container service-directory-page pt-6 pb-12 max-sm:pt-5 max-[700px]:pb-24">

      {isSample && (
        <div className="notice notice-warn mb-4">
          <Icon name="info" size={18} />
          <p>{t('services.sampleNote')}</p>
        </div>
      )}

      {suggestion === 'ask' && (
        <div className="service-suggestion mb-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-brand-soft px-5 py-4 [&_p]:m-0">
          <div className="min-w-0 flex-1">
            <h3 className="mb-1 flex items-center gap-2 text-base">
              <Icon name="chat" size={18} /> {t('services.suggestTitle')}
            </h3>
            <p className="text-muted">{t('services.suggestText')}</p>
          </div>
          <div className="chip-row">
            <button type="button" className="btn btn-sm btn-primary" onClick={acceptSuggestion}>
              {t('services.suggestYes')}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSuggestion('declined')}>
              {t('services.suggestNo')}
            </button>
          </div>
        </div>
      )}

      {appliedNeed && (
        <div className="notice mb-4">
          <Icon name="check" size={18} />
          <p>
            {t('services.showingFor')} <strong>{t(needKey(appliedNeed))}</strong>.{' '}
            <button type="button" className="link-inline" onClick={() => applyNeed(null)}>
              {t('services.showAll')}
            </button>
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-5">
        <aside
          className="service-search-panel grid grid-cols-1 items-end gap-4 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-12"
          aria-label={t('common.filters')}
        >
          <div className="service-category-tabs flex w-full flex-wrap gap-2 sm:col-span-2 lg:col-span-12" role="group" aria-label={t('services.placeType')}>
            {FACILITY_CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={category === item.id}
                className="rounded-full border border-line bg-bg px-4 py-2 text-sm font-semibold text-muted transition-colors hover:border-brand hover:text-brand aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-on-brand"
                onClick={() => setCategory(item.id)}
              >
                {t(item.label)}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-primary min-h-12 w-full sm:col-span-1 lg:col-span-3 lg:col-start-10 lg:row-start-2"
            onClick={locate}
            disabled={locStatus === 'locating'}
          >
            <Icon name="navigation" size={18} />
            {locStatus === 'locating' ? t('services.locating') : coords ? t('services.updateLocation') : t('services.useLocation')}
          </button>
          <div className="sm:col-span-1 lg:col-span-6 lg:col-start-1 lg:row-start-2">
            <label className="label" htmlFor="svc-search">
              {t('common.search')}
            </label>
            <input
              id="svc-search"
              className="input"
              type="search"
              placeholder={t('services.searchPlaceholder')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="sm:col-span-1 lg:col-span-3 lg:col-start-7 lg:row-start-2">
            <label className="label" htmlFor="svc-district">
              {t('services.district')}
            </label>
            <select id="svc-district" className="select" value={district} onChange={(e) => setDistrict(e.target.value)}>
              <option value="">{t('common.all')}</option>
              {districts.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </div>

          <details className="rounded-xl border border-line bg-bg p-3 sm:col-span-2 lg:col-span-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold [&::-webkit-details-marker]:hidden">
              <span>{t('services.whatYouNeed')}</span>
              <span className="flex items-center gap-2 text-muted">
                {selected.length > 0 && <span className="badge px-2 py-0">{selected.length}</span>}
                <Icon name="chevronRight" size={16} className="rotate-90" />
              </span>
            </summary>
            <div className="mt-3 flex max-h-64 flex-col gap-1 overflow-y-auto border-t border-line pt-2">
              {ALL_SERVICES.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="flex min-h-10 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-[0.88rem] transition-colors hover:bg-surface-2 aria-pressed:bg-brand-soft aria-pressed:font-semibold aria-pressed:text-brand"
                  aria-pressed={selected.includes(id)}
                  onClick={() => toggleService(id)}
                >
                  {t(serviceKey(id))}
                  {selected.includes(id) && <Icon name="check" size={16} />}
                </button>
              ))}
            </div>
          </details>

          <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-bg px-3 py-3 sm:col-span-2 lg:col-span-7">
            <legend className="sr-only">{t('services.options')}</legend>
            <label className="check">
              <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} />
              {t('services.freeOnly')}
            </label>
            <label className="check">
              <input type="checkbox" checked={youthOnly} onChange={(e) => setYouthOnly(e.target.checked)} />
              {t('services.youthOnly')}
            </label>
            <label className="check">
              <input type="checkbox" checked={openNow} onChange={(e) => setOpenNow(e.target.checked)} />
              {t('services.openNow')}
            </label>
          </fieldset>

          {(locStatus === 'denied' || locStatus === 'ok') && (
            <p className="m-0 text-[0.85rem] text-muted sm:col-span-2 lg:col-span-4">
              {locStatus === 'denied' ? t('services.locationDenied') : t('services.locationPrivate')}
            </p>
          )}
        </aside>

        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3" aria-live="polite">
            <p className="m-0 text-[0.95rem] font-semibold text-fg">
              {loading ? t('services.loading') : `${results.length} ${t(results.length === 1 ? 'services.foundOne' : 'services.found')}`}
              {coords && <span className="font-normal text-muted"> · {t('services.sortedByDistance')}</span>}
            </p>
            {results.length > INITIAL_RESULT_COUNT && (
              <button
                type="button"
                className="btn btn-ghost min-h-10 px-4"
                onClick={() => setExpandedResultsFor(showAllResults ? null : resultFilterKey)}
              >
                {t(showAllResults ? 'services.showFewerResults' : 'services.showMoreResults')}
              </button>
            )}
          </div>

          {!loading && results.length === 0 && (
            <div className="card px-5 py-10 text-center text-muted">
              <p>{t('services.none')}</p>
            </div>
          )}

          <div className="grid gap-4">
            {displayedResults.map(({ facility, distance }) => (
              <FacilityCard key={facility.id} facility={facility} distance={distance} highlight={selected} />
            ))}
          </div>

        </div>
      </div>
      </div>
    </>
  )
}
