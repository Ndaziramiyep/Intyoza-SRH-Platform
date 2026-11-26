import { useState, type FormEvent, type ReactNode } from 'react'
import { ApiError, type ApiLanguage, type ApiUser } from '@intyoza/shared/api/client'
import { AGE_OPTIONS, DISTRICTS, GENDER_OPTIONS } from '@intyoza/shared/chat/about'
import type { AgeBand, Gender } from '@intyoza/shared/chat/types'
import { formatDate } from '@intyoza/shared/format'
import type { TKey } from '@intyoza/shared/i18n/translations'
import { Icon } from '../../components/Icon'
import { useLanguage } from '../../i18n/context'
import { displayName } from '../../lib/account'
import { useAccount } from './context'

const card = 'rounded-[24px] bg-surface p-7 shadow-[var(--shadow-soft)] max-sm:p-5'
const label = 'mb-1.5 block text-[0.85rem] font-semibold'

/** Languages the backend keeps on the profile (the site itself also has French). */
const PROFILE_LANGS: { value: ApiLanguage; label: string }[] = [
  { value: 'RW', label: 'Kinyarwanda' },
  { value: 'EN', label: 'English' },
]

type Draft = { name: string; alias: string; ageBand: AgeBand; gender: Gender; district: string; language: ApiLanguage }

const draftOf = (user: ApiUser): Draft => ({
  name: user.name ?? '',
  alias: user.alias ?? '',
  ageBand: user.ageBand,
  gender: user.gender ?? 'PREFER_NOT_TO_SAY',
  district: user.district ?? '',
  language: user.language,
})

const ROLE: Record<NonNullable<ApiUser['role']>, TKey> = {
  USER: 'prof.roleUser',
  MODERATOR: 'community.moderator',
  ADMIN: 'prof.roleAdmin',
  HEALTH_REVIEWER: 'prof.roleReviewer',
  TRANSLATOR: 'prof.roleTranslator',
}

function Section({ id, icon, title, sub, children }: { id: string; icon: Parameters<typeof Icon>[0]['name']; title: string; sub: string; children: ReactNode }) {
  return (
    <section className={card} aria-labelledby={id}>
      <div className="mb-6 flex items-start gap-3.5">
        <span className="prof-icon grid size-10 shrink-0 place-items-center rounded-xl">
          <Icon name={icon} size={18} />
        </span>
        <div>
          <h2 id={id} className="m-0 font-display text-[1.15rem]">
            {title}
          </h2>
          <p className="mt-0.5 mb-0 text-[0.86rem] text-muted">{sub}</p>
        </div>
      </div>
      {children}
    </section>
  )
}

/** A row of pill choices (age range, gender, language). */
function Choices<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={name}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className="prof-choice rounded-xl px-4 py-2 text-[0.88rem] font-semibold" onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/**
 * The person's profile (GET /auth/me), every field the backend lets them change (PATCH /auth/profile:
 * name, username, age range, gender, district, language), and their account details.
 */
export function ProfilePage({ user }: { user: ApiUser }) {
  const { t, lang, setLang } = useLanguage()
  const { updateProfile } = useAccount()
  const [draft, setDraft] = useState<Draft>(() => draftOf(user))
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | TKey>('idle')
  const saved = draftOf(user)
  const changed = (Object.keys(draft) as (keyof Draft)[]).some((k) => draft[k] !== saved[k])
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }))
    setState('idle')
  }

  const filled = [user.name, user.alias, user.ageBand !== 'UNKNOWN', user.gender && user.gender !== 'PREFER_NOT_TO_SAY', user.district].filter(Boolean).length
  const percent = Math.round((filled / 5) * 100)
  const shown = user.name || displayName(user)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setState('busy')
    try {
      await updateProfile({
        name: draft.name.trim() || null,
        ...(draft.alias.trim() ? { alias: draft.alias.trim() } : {}),
        ageBand: draft.ageBand,
        gender: draft.gender,
        ...(draft.district ? { district: draft.district } : {}),
        language: draft.language,
      })
      // The site follows the language chosen for the profile.
      const uiLang = draft.language === 'RW' ? 'rw' : 'en'
      if (draft.language !== saved.language && uiLang !== lang) setLang(uiLang)
      setState('saved')
    } catch (err) {
      setState(err instanceof ApiError && err.status === 409 ? 'account.errorAliasTaken' : err instanceof ApiError && err.status === 0 ? 'account.errorNetwork' : 'account.errorGeneric')
    }
  }

  return (
    <form className="grid gap-6" onSubmit={(e) => void submit(e)}>
      <section className="prof-hero relative overflow-hidden rounded-[28px] p-8 max-sm:p-6" aria-labelledby="prof-name">
        <div className="relative flex flex-wrap items-center gap-6">
          <span className="prof-avatar grid size-20 shrink-0 place-items-center rounded-full font-display text-[2rem] font-bold uppercase">
            {shown.charAt(0) || <Icon name="user" size={30} />}
          </span>
          <div className="min-w-0 flex-1">
            <h1 id="prof-name" className="m-0 truncate font-display text-[clamp(1.5rem,2.4vw,2rem)] leading-tight">
              {shown}
            </h1>
            <p className="mt-1 mb-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.9rem] opacity-85">
              {user.alias && (
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="users" size={14} /> @{user.alias}
                </span>
              )}
              {user.email && (
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="mail" size={14} /> {user.email}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Icon name="clock" size={14} /> {t('account.memberSince')} {formatDate(user.createdAt, lang, 'month')}
              </span>
            </p>
          </div>
          <div className="w-full max-w-[260px]">
            <div className="mb-2 flex justify-between text-[0.84rem] font-semibold">
              <span>{percent === 100 ? t('dash.complete') : t('dash.completeTitle')}</span>
              <span>{percent}%</span>
            </div>
            <span className="prof-meter block h-2 overflow-hidden rounded-full" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-labelledby="prof-name">
              <span className="block h-full rounded-full transition-[width] duration-700" style={{ width: `${percent}%` }} />
            </span>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Section id="prof-personal" icon="user" title={t('prof.personal')} sub={t('prof.personalSub')}>
          <div className="grid gap-5">
            <div>
              <label className={label} htmlFor="prof-name-input">
                {t('prof.name')}
              </label>
              <input id="prof-name-input" className="input" maxLength={100} autoComplete="name" placeholder={t('prof.namePlaceholder')} value={draft.name} onChange={(e) => set('name', e.target.value)} />
            </div>
            <div>
              <label className={label} htmlFor="prof-alias">
                {t('account.alias')}
              </label>
              <input
                id="prof-alias"
                className="input"
                maxLength={30}
                autoComplete="nickname"
                aria-describedby="prof-alias-hint"
                placeholder="BraveLion"
                value={draft.alias}
                onChange={(e) => set('alias', e.target.value)}
              />
              <p id="prof-alias-hint" className="mt-1.5 mb-0 text-[0.8rem] text-muted">
                {t('account.aliasHint')}
              </p>
            </div>
          </div>
        </Section>

        <Section id="prof-about" icon="heart" title={t('prof.about')} sub={t('prof.aboutSub')}>
          <div className="grid gap-5">
            <div>
              <p className={label}>{t('ask.ageRange')}</p>
              <Choices
                name={t('ask.ageRange')}
                value={draft.ageBand}
                options={[...AGE_OPTIONS.map((o) => ({ value: o.value, label: o.label ?? t('ask.ratherNotSay') })), ...(AGE_OPTIONS.some((o) => o.value === 'UNKNOWN') ? [] : [{ value: 'UNKNOWN' as AgeBand, label: t('ask.ratherNotSay') }])]}
                onChange={(v) => set('ageBand', v)}
              />
            </div>
            <div>
              <p className={label}>{t('profile.gender')}</p>
              <Choices name={t('profile.gender')} value={draft.gender} options={GENDER_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} onChange={(v) => set('gender', v)} />
            </div>
            <div>
              <label className={label} htmlFor="prof-district">
                {t('profile.district')}
              </label>
              <select id="prof-district" className="select" value={draft.district} onChange={(e) => set('district', e.target.value)}>
                <option value="">{t('ask.ratherNotSay')}</option>
                {DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Section>

        <Section id="prof-prefs" icon="globe" title={t('prof.prefs')} sub={t('prof.prefsSub')}>
          <p className={label}>{t('prof.language')}</p>
          <Choices name={t('prof.language')} value={draft.language} options={PROFILE_LANGS} onChange={(v) => set('language', v)} />
        </Section>

        <Section id="prof-account" icon="lock" title={t('prof.account')} sub={t('prof.accountSub')}>
          <dl className="m-0 grid gap-4">
            {[
              [t('prof.email'), user.email ?? '–'],
              [t('prof.signIn'), user.oauthProvider ? user.oauthProvider.charAt(0).toUpperCase() + user.oauthProvider.slice(1) : t('prof.signInEmail')],
              [t('prof.role'), t(ROLE[user.role ?? 'USER'] ?? 'prof.roleUser')],
              [t('account.memberSince'), formatDate(user.createdAt, lang)],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 last:border-b-0 last:pb-0">
                <dt className="text-[0.86rem] text-muted">{k}</dt>
                <dd className="m-0 font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>

      {(changed || state !== 'idle') && (
      <div className="prof-savebar sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-2xl px-5 py-3.5 lg:mr-[200px]" data-changed={changed || undefined}>
        <span className="min-w-0 flex-1 text-[0.9rem] font-semibold">
          {state === 'saved' && !changed ? (
            <span role="status" className="inline-flex items-center gap-1.5">
              <Icon name="check" size={16} /> {t('profile.saved')}
            </span>
          ) : state !== 'idle' && state !== 'busy' && state !== 'saved' ? (
            <span role="alert">{t(state)}</span>
          ) : changed ? (
            t('prof.unsaved')
          ) : (
            <span className="text-muted">{t('prof.allSaved')}</span>
          )}
        </span>
        {changed && (
          <button type="button" className="prof-reset rounded-xl px-4 py-2.5 text-[0.88rem] font-semibold" onClick={() => setDraft(saved)}>
            {t('prof.reset')}
          </button>
        )}
        <button type="submit" className="btn" disabled={!changed || state === 'busy'}>
          {state === 'busy' ? <span className="spinner size-4 border-2" aria-hidden="true" /> : <Icon name="check" size={16} />}
          {t('profile.save')}
        </button>
      </div>
      )}
    </form>
  )
}
