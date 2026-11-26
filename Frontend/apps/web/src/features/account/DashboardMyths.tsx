import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiLanguage, type ApiMyth, type ApiMythSubmission } from '@intyoza/shared/api/client'
import { formatDate } from '@intyoza/shared/format'
import { fill, type TKey } from '@intyoza/shared/i18n/translations'
import { splitFact } from '@intyoza/shared/myths/game'
import { Icon } from '../../components/Icon'
import { useLanguage } from '../../i18n/context'
import { api } from '../../lib/api'
import { preferenceStorage } from '../../lib/privacy/consent'
import { Confetti } from '../myths/Confetti'
import type { DashboardData } from './dashboardData'
import { card, Loaded } from './DashboardLearning'

const VERDICT: Record<NonNullable<ApiMythSubmission['verdict']>, TKey> = {
  TRUE: 'verdict.fact',
  FALSE: 'verdict.myth',
  PARTLY_TRUE: 'verdict.partly',
}

/** The same published myth all day, a different one each day. */
const dayIndex = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60_000) / 86_400_000)

function Sources({ sources }: { sources: string[] }) {
  if (sources.length === 0) return null
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.82rem]">
      {sources.map((src) => (
        <li key={src}>
          <a href={src} target="_blank" rel="noreferrer" className="text-brand">
            {src.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
          </a>
        </li>
      ))}
    </ul>
  )
}

/* ── Myth of the day ───────────────────────────────────────────────────── */

/** One published myth, folded: tap to see the fact. */
function MythRow({ myth }: { myth: ApiMyth }) {
  const { t } = useLanguage()
  return (
    <details className="dash-myth-row group rounded-2xl border border-line">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="dash-myth-tag shrink-0 rounded-md px-2 py-0.5 text-[0.7rem] font-extrabold tracking-wide uppercase">{t('verdict.myth')}</span>
        <span className="min-w-0 flex-1 font-semibold">{myth.mythText}</span>
        <Icon name="chevronRight" size={16} className="shrink-0 rotate-90 text-muted transition-transform group-open:-rotate-90" />
      </summary>
      <div className="border-t border-line px-4 py-3.5 text-[0.92rem] leading-relaxed">
        {myth.factText}
        <Sources sources={myth.sources} />
      </div>
    </details>
  )
}

function TodayView({ data }: { data: DashboardData }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)

  return (
    <Loaded remote={data.myths} rows={3}>
      {(myths) => {
        if (myths.length === 0) return <p className={`${card} m-0 text-muted`}>{t('dash.mythNone')}</p>
        const index = dayIndex() % myths.length
        const myth = myths[index]
        const others = myths.filter((_, i) => i !== index)
        return (
          <div className="grid gap-6">
            <section className="dash-myth-hero relative overflow-hidden rounded-[24px] p-8 max-sm:p-6" aria-labelledby="dash-myth">
              <p id="dash-myth" className="m-0 text-[0.78rem] font-extrabold tracking-[0.12em] uppercase opacity-80">
                {t('dash.mythTitle')}
              </p>
              <p className="mt-3 mb-6 max-w-[34ch] font-display text-[clamp(1.4rem,2.4vw,1.9rem)] leading-snug font-bold">“{myth.mythText}”</p>
              {open ? (
                <div className="dash-myth-answer max-w-[70ch] animate-[rise_400ms_ease-out] rounded-2xl p-5">
                  <p className="m-0 mb-1.5 text-[0.8rem] font-extrabold tracking-wide uppercase">{t('verdict.myth')}</p>
                  <p className="m-0 leading-relaxed">{myth.factText}</p>
                  <Sources sources={myth.sources} />
                </div>
              ) : (
                <button type="button" className="dash-myth-reveal" onClick={() => setOpen(true)}>
                  {t('dash.showTruth')}
                </button>
              )}
              <Link to="/dashboard?tab=myths&view=game" className="dash-myth-play mt-6 inline-flex items-center gap-2 text-[0.9rem] font-semibold no-underline">
                <Icon name="play" size={16} /> {t('dash.gamePlay')}
              </Link>
            </section>

            {others.length > 0 && (
              <section className={card} aria-labelledby="dash-more-myths">
                <h2 id="dash-more-myths" className="m-0 mb-4 font-display text-[1.3rem]">
                  {t('dash.moreMyths')}
                </h2>
                <ul className="grid gap-2.5">
                  {others.map((m) => (
                    <li key={m.id}>
                      <MythRow myth={m} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )
      }}
    </Loaded>
  )
}

/* ── True or false game ────────────────────────────────────────────────── */

const ROUND = 10
const BEST_KEY = 'intyoza.dashboard.mythBest'

/** A statement to judge: a published myth (answer "myth") or the fact that answers it (answer "true"). */
type Question = { id: string; statement: string; isTrue: boolean; explanation: string }

function shuffle<T>(items: T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Up to ten myths, about half shown as the myth and half as the fact, in random order. */
function newRound(myths: ApiMyth[]): Question[] {
  return shuffle(myths)
    .slice(0, ROUND)
    .map((m, i) => {
      const asFact = i % 2 === 1
      return {
        id: m.id,
        statement: asFact ? splitFact(m.factText).headline : m.mythText,
        isTrue: asFact,
        explanation: m.factText,
      }
    })
    .sort(() => Math.random() - 0.5)
}

function Game({ myths }: { myths: ApiMyth[] }) {
  const { t } = useLanguage()
  const [round, setRound] = useState<Question[] | null>(null)
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState<boolean | null>(null)
  const [score, setScore] = useState(0)
  const [best, setBest] = useState(() => preferenceStorage.get<number>(BEST_KEY) ?? 0)
  const [copied, setCopied] = useState(false)

  const start = () => {
    setRound(newRound(myths))
    setIndex(0)
    setAnswer(null)
    setScore(0)
  }

  if (myths.length < 3) return <p className={`${card} m-0 text-muted`}>{t('dash.gameTooFew')}</p>

  if (!round) {
    return (
      <section className="dash-game-intro relative overflow-hidden rounded-[24px] p-8 max-sm:p-6" aria-labelledby="dash-game">
        <p className="m-0 text-[0.78rem] font-extrabold tracking-[0.12em] uppercase opacity-80">{t('dash.mythsGame')}</p>
        <h2 id="dash-game" className="mt-3 mb-2 font-display text-[clamp(1.6rem,2.6vw,2.1rem)] leading-tight">
          {t('dash.gameTitle')}
        </h2>
        <p className="m-0 mb-6 max-w-[56ch] leading-relaxed opacity-90">{t('dash.gameIntro')}</p>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" className="dash-myth-reveal inline-flex items-center gap-2" onClick={start}>
            <Icon name="play" size={16} /> {t('dash.gameStart')}
          </button>
          {best > 0 && <span className="text-[0.88rem] opacity-85">{fill(t('dash.gameBest'), { n: best, total: Math.min(ROUND, myths.length) })}</span>}
        </div>
      </section>
    )
  }

  const total = round.length
  const done = index >= total

  if (done) {
    const ratio = score / total
    const message = ratio >= 0.8 ? 'dash.gameGreat' : ratio >= 0.5 ? 'dash.gameGood' : 'dash.gameLow'
    const challenge = async () => {
      const url = `${window.location.origin}/myths?play=1`
      try {
        if (navigator.share) {
          await navigator.share({ text: t('dash.gameShareText'), url })
          return
        }
        await navigator.clipboard.writeText(`${t('dash.gameShareText')} ${url}`)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      } catch {
        /* the person closed the share sheet */
      }
    }
    return (
      <section className={`${card} text-center`} aria-live="polite">
        {ratio >= 0.8 && <Confetti />}
        <p className="m-0 text-[0.78rem] font-extrabold tracking-[0.12em] text-muted uppercase">{t('dash.mythsGame')}</p>
        <p className="dash-game-score mx-auto mt-5 mb-3 grid size-36 place-items-center rounded-full font-display text-[2.6rem] leading-none font-bold">
          {score}/{total}
        </p>
        <h2 className="m-0 font-display text-[1.5rem]">{fill(t('dash.gameResult'), { n: score, total })}</h2>
        <p className="mx-auto mt-2 mb-1 max-w-[46ch] text-muted">{t(message)}</p>
        <p className="m-0 text-[0.88rem] font-semibold">{fill(t('dash.gameBest'), { n: best, total })}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" className="btn" onClick={start}>
            <Icon name="refresh" size={16} /> {t('dash.gamePlayAgain')}
          </button>
          <button type="button" className="dash-game-share inline-flex items-center gap-2" onClick={() => void challenge()}>
            <Icon name="send" size={16} /> {copied ? t('dash.gameLinkCopied') : t('dash.gameChallenge')}
          </button>
        </div>
        <p className="mt-3 mb-0 text-[0.8rem] text-muted">{t('dash.gameChallengeNote')}</p>
      </section>
    )
  }

  const q = round[index]
  const answered = answer !== null
  const right = answered && answer === q.isTrue

  const choose = (value: boolean) => {
    if (answered) return
    setAnswer(value)
    if (value === q.isTrue) setScore((s) => s + 1)
  }
  const next = () => {
    const nextIndex = index + 1
    if (nextIndex >= total) {
      const final = score
      if (final > best) {
        setBest(final)
        preferenceStorage.set(BEST_KEY, final)
      }
    }
    setIndex(nextIndex)
    setAnswer(null)
  }

  return (
    <section className={card} aria-labelledby="dash-game-q">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 text-[0.85rem] font-semibold">
        <span>{fill(t('dash.gameQuestion'), { n: index + 1, total })}</span>
        <span className="dash-game-points rounded-full px-3 py-1">{fill(t('dash.gameScore'), { n: score })}</span>
      </div>
      <div className="dash-game-track mb-7 h-1.5 overflow-hidden rounded-full" aria-hidden="true">
        <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${((index + (answered ? 1 : 0)) / total) * 100}%` }} />
      </div>

      <p id="dash-game-q" className="mx-auto mb-7 max-w-[40ch] text-center font-display text-[clamp(1.25rem,2.2vw,1.6rem)] leading-snug font-bold">
        “{q.statement}”
      </p>

      <div className="mx-auto grid max-w-[460px] grid-cols-2 gap-3">
        {[
          { value: true, label: t('dash.gameTrue'), icon: 'check' as const },
          { value: false, label: t('dash.gameMyth'), icon: 'close' as const },
        ].map((option) => {
          const state = !answered ? undefined : option.value === q.isTrue ? 'right' : option.value === answer ? 'wrong' : 'dim'
          return (
            <button
              key={option.label}
              type="button"
              className="dash-game-choice flex min-h-14 items-center justify-center gap-2 rounded-2xl text-[1rem] font-bold"
              data-state={state}
              disabled={answered}
              onClick={() => choose(option.value)}
            >
              <Icon name={option.icon} size={18} /> {option.label}
            </button>
          )
        })}
      </div>

      {answered && (
        <div className="dash-game-feedback mx-auto mt-6 max-w-[640px] animate-[rise_400ms_ease-out] rounded-2xl p-5" data-right={right || undefined} role="status">
          <p className="m-0 mb-1 font-display text-[1.05rem] font-bold">
            {right ? t('dash.gameRight') : t('dash.gameWrong')} {q.isTrue ? t('dash.gameWasTrue') : t('dash.gameWasMyth')}
          </p>
          <p className="m-0 leading-relaxed">{q.explanation}</p>
          <div className="mt-4 flex justify-end">
            <button type="button" className="btn btn-sm" onClick={next}>
              {index + 1 >= total ? t('dash.gameSeeScore') : t('dash.gameNext')} <Icon name="arrowRight" size={15} />
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function GameView({ data }: { data: DashboardData }) {
  return <Loaded remote={data.myths} rows={3}>{(myths) => <Game myths={myths} />}</Loaded>
}

/* ── Ask us to check ───────────────────────────────────────────────────── */

/** "Heard something?": sends a belief for the team to check (POST /myths/submissions). */
function AskForm({ data }: { data: DashboardData }) {
  const { t, lang } = useLanguage()
  const [text, setText] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'short' | 'error'>('idle')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const mythText = text.trim()
    if (mythText.length < 5) return setState('short')
    setState('busy')
    try {
      const created = await api.submitMyth({ mythText, language: apiLanguage(lang) })
      data.submissions.set((list) => [created, ...(list ?? [])])
      setText('')
      setState('sent')
    } catch {
      setState('error')
    }
  }

  return (
    <section className={card} aria-labelledby="dash-ask">
      <h2 id="dash-ask" className="m-0 font-display text-[1.3rem]">
        {t('dash.askTitle')}
      </h2>
      <p className="mt-1 mb-5 text-[0.9rem] text-muted">{t('dash.askText')}</p>
      <form className="grid gap-3" onSubmit={(e) => void submit(e)}>
        <label htmlFor="dash-ask-text" className="sr-only">
          {t('dash.askTitle')}
        </label>
        <textarea
          id="dash-ask-text"
          className="textarea min-h-24"
          maxLength={1000}
          placeholder={t('dash.askPlaceholder')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn" disabled={state === 'busy'}>
            {state === 'busy' ? <span className="spinner size-4 border-2" aria-hidden="true" /> : <Icon name="send" size={16} />}
            {t('dash.askSend')}
          </button>
          {state === 'sent' && (
            <span role="status" className="inline-flex items-center gap-1 text-[0.88rem] font-semibold text-brand">
              <Icon name="check" size={15} /> {t('dash.askSent')}
            </span>
          )}
          {(state === 'short' || state === 'error') && (
            <span role="alert" className="text-[0.88rem] font-semibold text-brand">
              {t(state === 'short' ? 'dash.askTooShort' : 'account.errorGeneric')}
            </span>
          )}
        </div>
      </form>
    </section>
  )
}

/** What this person sent, with the team's answer (GET /myths/submissions/mine). */
function MySubmissions({ data, query }: { data: DashboardData; query: string }) {
  const { t, lang } = useLanguage()

  return (
    <section className={card} aria-labelledby="dash-submissions">
      <h2 id="dash-submissions" className="m-0 font-display text-[1.3rem]">
        {t('dash.mySubmissions')}
      </h2>
      <p className="mt-1 mb-5 text-[0.85rem] text-muted">{t('dash.mySubmissionsSub')}</p>
      <Loaded remote={data.submissions}>
        {(list) => {
          const rows = list.filter((s) => !query.trim() || `${s.mythText} ${s.response ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()))
          if (list.length === 0) return <p className="m-0 rounded-2xl bg-surface-2 p-4 text-[0.9rem] text-muted">{t('dash.noSubmissions')}</p>
          if (rows.length === 0) return <p className="m-0 text-[0.9rem] text-muted">{t('dash.noMatch')}</p>
          return (
            <ul className="grid gap-3">
              {rows.map((s) => (
                <li key={s.id} className="rounded-2xl border border-line p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <p className="m-0 min-w-0 flex-1 font-semibold">“{s.mythText}”</p>
                    <span className="inline-block rounded-md border border-line px-2.5 py-0.5 text-[0.76rem] font-semibold whitespace-nowrap">
                      {s.status === 'ANSWERED' ? t('dash.subAnswered') : t('pro.statusPending')}
                    </span>
                  </div>
                  <p className="mt-1 mb-0 text-[0.8rem] text-muted">{formatDate(s.createdAt, lang)}</p>
                  {s.status === 'ANSWERED' && (
                    <div className="mt-3 rounded-xl bg-surface-2 p-3.5">
                      {s.verdict && <p className="m-0 mb-1 text-[0.8rem] font-extrabold uppercase">{t(VERDICT[s.verdict])}</p>}
                      {s.response && <p className="m-0 text-[0.9rem] leading-relaxed">{s.response}</p>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )
        }}
      </Loaded>
    </section>
  )
}

/** Myths & facts: today's myth (and the others), the True or false game, and myths sent for checking. */
const VIEWS: { id: 'today' | 'game' | 'ask'; key: TKey; icon: 'clock' | 'play' | 'send' }[] = [
  { id: 'today', key: 'dash.mythTitle', icon: 'clock' },
  { id: 'game', key: 'dash.mythsGame', icon: 'play' },
  { id: 'ask', key: 'dash.mythsAsk', icon: 'send' },
]

export function MythsTab({ data, query }: { data: DashboardData; query: string }) {
  const { t } = useLanguage()
  const [params, setParams] = useSearchParams()
  const view = VIEWS.some((v) => v.id === params.get('view')) ? (params.get('view') as 'today' | 'game' | 'ask') : 'today'
  const answered = data.submissions.data?.filter((s) => s.status === 'ANSWERED').length ?? 0

  return (
    <div className="grid gap-6">
      <div className="dash-segment inline-flex w-fit max-w-full flex-wrap rounded-2xl p-1" role="tablist" aria-label={t('dash.navMyths')}>
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            className="dash-segment-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[0.88rem] font-semibold"
            onClick={() => setParams({ tab: 'myths', view: v.id }, { replace: true })}
          >
            <Icon name={v.icon} size={15} /> {t(v.key)}
            {v.id === 'ask' && answered > 0 && <span className="dash-segment-count rounded-full px-1.5 text-[0.75rem] tabular-nums">{answered}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {view === 'game' ? (
          <GameView data={data} />
        ) : view === 'ask' ? (
          <div className="grid gap-6">
            <AskForm data={data} />
            <MySubmissions data={data} query={query} />
          </div>
        ) : (
          <TodayView data={data} />
        )}
      </div>
    </div>
  )
}
