import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { type ApiCommunitySpace, type ApiReferral, type ReferralStatus } from '@intyoza/shared/api/client'
import type { IconName } from '@intyoza/shared/icons'
import { formatDate, timeAgo } from '@intyoza/shared/format'
import { fill, type Lang, type TKey } from '@intyoza/shared/i18n/translations'
import logo from '../../assets/logo.png'
import { Icon } from '../../components/Icon'
import { LanguageSwitch } from '../../components/LanguageSwitch'
import { useLanguage } from '../../i18n/context'
import { api } from '../../lib/api'
import { chatStore } from '../../lib/chat/chatStore'
import { communityStore, useJoinedGroups } from '../../lib/community/store'
import { preferenceStorage } from '../../lib/privacy/consent'
import { scrollToY } from '../../lib/useScrollMemory'
import { ThemeToggle } from '../../theme/ThemeToggle'
import { ChatWidget } from '../ask/ChatWidget'
import { ChatWidgetProvider } from '../ask/ChatWidgetProvider'
import { useChatWidget } from '../ask/chatWidgetContext'
import { CommunityGroupPage } from '../community/CommunityGroupPage'
import { displayName } from '../../lib/account'
import { useAccount } from './context'
import { NotificationBell, type NotificationTarget } from './Notifications'
import { useDashboardData, type DashboardData } from './dashboardData'
import { ArticleReader, CourseOverview, LearningOverview } from './DashboardLearning'
import { ProfilePage } from './DashboardProfile'
import { MythsTab } from './DashboardMyths'

const label = 'mb-1.5 block text-[0.85rem] font-semibold'
// const chip = 'chip min-h-9 px-3.5 py-1 text-[0.88rem]'
const sectionCard = 'stagger rounded-[24px] bg-surface p-7 shadow-[var(--shadow-soft)] max-sm:px-5 max-sm:py-6'

// Bordered status badges, each in a tone that passes contrast on its own tint.
const STATUS: Record<ReferralStatus, { key: TKey; className: string }> = {
  PENDING: { key: 'pro.statusPending', className: 'border-brand/30 bg-brand-soft text-brand' },
  CONTACTED: { key: 'pro.statusContacted', className: 'border-brand/40 bg-brand-soft text-brand' },
  RESOLVED: { key: 'pro.statusResolved', className: 'border-brand/30 bg-brand-soft text-brand' },
  CANCELLED: { key: 'pro.statusCancelled', className: 'border-brand/30 bg-brand-soft text-brand' },
}

const TOPICS: TKey[] = ['topic.contraception', 'topic.sti', 'topic.pregnancy', 'topic.menstruation', 'topic.relationships', 'topic.consent']

function Saved({ text }: { text: string }) {
  return (
    <span role="status" className="inline-flex animate-[pop_400ms_ease-out] items-center gap-1 text-[0.88rem] font-semibold text-brand">
      <Icon name="check" size={15} /> {text}
    </span>
  )
}

/** "Talk to a health professional": the call-back request form (POST /professionals/referrals). */
function RequestForm({ setReferrals }: { setReferrals: (update: (r: ApiReferral[] | null) => ApiReferral[]) => void }) {
  const { t } = useLanguage()
  const [contact, setContact] = useState('')
  const [topic, setTopic] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setState('busy')
    try {
      const created = await api.requestReferral({ contactMethod: contact.trim(), ...(topic.trim() ? { topic: topic.trim() } : {}) })
      setReferrals((r) => [created, ...(r ?? [])])
      setContact('')
      setTopic('')
      setState('sent')
    } catch {
      setState('error')
    }
  }

  return (
    <section id="professional" className={`${sectionCard} scroll-mt-24`} aria-labelledby="pro-title">
      <div className="flex items-start gap-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
          <Icon name="phone" size={24} />
        </span>
        <div>
          <h2 id="pro-title" className="m-0 font-display text-[1.35rem]">
            {t('pro.title')}
          </h2>
          <p className="mt-1 mb-0 text-muted">{t('pro.text')}</p>
        </div>
      </div>

      <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={(e) => void submit(e)}>
        <div>
          <label className={label} htmlFor="pro-contact">
            {t('pro.contact')}
          </label>
          <input
            id="pro-contact"
            className="input"
            required
            autoComplete="tel"
            placeholder="+250 7XX XXX XXX"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
          />
        </div>
        <div>
          <label className={label} htmlFor="pro-topic">
            {t('pro.topic')}
          </label>
          <input
            id="pro-topic"
            className="input"
            list="pro-topics"
            maxLength={120}
            placeholder={t('pro.topicPlaceholder')}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
          <datalist id="pro-topics">
            {TOPICS.map((k) => (
              <option key={k} value={t(k)} />
            ))}
          </datalist>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" className="btn" disabled={state === 'busy'}>
            {state === 'busy' ? <span className="spinner size-4 border-2" aria-hidden="true" /> : <Icon name="send" size={16} />}
            {t('pro.submit')}
          </button>
          {state === 'sent' && <Saved text={t('pro.sent')} />}
          {state === 'error' && (
            <span role="alert" className="shake text-[0.88rem] font-semibold text-brand">
              {t('account.errorGeneric')}
            </span>
          )}
        </div>
      </form>
    </section>
  )
}

type Tab = 'overview' | 'chats' | 'learning' | 'myths' | 'groups' | 'help' | 'profile'

const TABS: { id: Tab; icon: IconName; key: TKey }[] = [
  { id: 'overview', icon: 'home', key: 'dash.overview' },
  { id: 'chats', icon: 'chat', key: 'dash.navChats' },
  { id: 'learning', icon: 'book', key: 'dash.navLearning' },
  { id: 'myths', icon: 'help', key: 'dash.navMyths' },
  { id: 'groups', icon: 'users', key: 'dash.navGroups' },
  { id: 'help', icon: 'phone', key: 'dash.help' },
  { id: 'profile', icon: 'user', key: 'account.profileTitle' },
]

/**
 * The Safe Space groups and which of them are this person's: joined on this device, or where their
 * account has posted (the backend keeps no membership, so that is what follows them to other devices).
 * Groups found that way are saved as joined, so the Safe Space pages agree.
 */
function useMyGroups(userId: string) {
  const [spaces, setSpaces] = useState<ApiCommunitySpace[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const joined = useJoinedGroups()

  useEffect(() => {
    let active = true
    api.communitySpaces().then(
      async (found) => {
        if (!active) return
        setSpaces(found)
        setFailed(false)
        const posted = await Promise.all(
          found
            .filter((s) => s._count.posts > 0)
            .map((s) => api.communityPosts(s.id).then((posts) => (posts.some((p) => p.userId === userId) ? s.id : null), () => null)),
        )
        const member = communityStore.loadMember()
        const ids = [...new Set([...member.joined, ...posted.filter((id): id is string => id !== null)])]
        if (active && ids.length !== member.joined.length) communityStore.saveMember({ ...member, joined: ids })
      },
      () => {
        if (!active) return
        setSpaces(null)
        setFailed(true)
      },
    )
    return () => {
      active = false
    }
  }, [userId, attempt])

  return { spaces, joined, failed, retry: () => setAttempt((a) => a + 1) }
}

type MyGroupsData = ReturnType<typeof useMyGroups>

/** "Today", "Yesterday" or a short date. */
function relativeDay(iso: string, lang: Lang, t: (key: TKey) => string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  return days < 7 ? timeAgo(iso, t) : formatDate(iso, lang, 'day')
}

const MONTH_MS = 30 * 86_400_000
const PAGE_SIZE = 8

/* ── Stats card ────────────────────────────────────────────────────────── */

function StatItem({ icon, label, value, children }: { icon: IconName; label: string; value: number | string; children?: ReactNode }) {
  return (
    <div className="flex min-h-[84px] items-center gap-4 p-1 max-sm:min-h-0">
      <span className="grid size-14 shrink-0 place-items-center rounded-[18px] bg-brand-soft text-brand">
        <Icon name={icon} size={25} />
      </span>
      <div className="min-w-0">
        <p className="m-0 text-[0.9rem] text-muted">{label}</p>
        <p className="m-0 font-display text-[2rem] leading-tight font-bold tracking-tight">{value}</p>
        {children}
      </div>
    </div>
  )
}

function StatsCard({ threads, groups, referrals, data }: { threads: number; groups: { count: number; names: string[] }; referrals: ApiReferral[] | null; data: DashboardData }) {
  const { t } = useLanguage()
  const [now] = useState(() => Date.now())
  const recentChats = chatStore.loadThreads().filter((th) => now - new Date(th.updatedAt).getTime() < MONTH_MS).length
  const waiting = referrals?.filter((r) => r.status === 'PENDING').length ?? 0
  const progress = data.progress.data
  const finished = progress?.filter((p) => p.status === 'COMPLETED').length
  const reading = progress?.filter((p) => p.status === 'IN_PROGRESS').length ?? 0

  return (
    <section className="grid grid-cols-4 gap-5 max-[1280px]:grid-cols-2 max-sm:grid-cols-1 max-sm:gap-3" aria-label={t('dash.overview')}>
      <div className="dash-stat-card">
        <StatItem icon="chat" label={t('dash.statChats')} value={threads}>
          <p className="m-0 mt-1 inline-flex items-center gap-1 text-[0.8rem] text-muted">
            <Icon name="arrowRight" size={14} className="-rotate-90 text-brand" />
            <strong className="text-brand">{fill(t('dash.thisMonth'), { n: recentChats })}</strong>
          </p>
        </StatItem>
      </div>

      <div className="dash-stat-card">
        <StatItem icon="users" label={t('dash.statGroups')} value={groups.count}>
          {groups.names.length > 0 && (
            <span className="mt-1.5 flex -space-x-2" aria-hidden="true">
              {groups.names.slice(0, 5).map((name) => (
                <span key={name} className="grid size-7 place-items-center rounded-full border-2 border-surface bg-brand-soft text-[0.7rem] font-bold text-brand" title={name}>
                  {name.charAt(0)}
                </span>
              ))}
            </span>
          )}
        </StatItem>
      </div>

      <div className="dash-stat-card">
        <StatItem icon="book" label={t('dash.statLearning')} value={finished ?? '–'}>
          {reading > 0 && (
            <p className="m-0 mt-1 inline-flex items-center gap-1 text-[0.8rem] text-brand">
              <Icon name="clock" size={14} />
              <strong>{fill(t('dash.inProgress'), { n: reading })}</strong>
            </p>
          )}
        </StatItem>
      </div>

      <div className="dash-stat-card transition-colors hover:border-brand/25 hover:bg-brand-soft/30">
        <StatItem icon="phone" label={t('dash.statRequests')} value={referrals?.length ?? '–'}>
          {waiting > 0 && (
            <p className="m-0 mt-1 inline-flex items-center gap-1 text-[0.8rem] text-brand">
              <Icon name="clock" size={14} />
              <strong>{fill(t('dash.waiting'), { n: waiting })}</strong>
            </p>
          )}
          <Link to="/dashboard?tab=help" className="mt-2 flex w-fit items-center gap-1 text-[0.82rem] font-semibold text-brand no-underline hover:underline">
            {t('pro.submit')}
          </Link>
        </StatItem>
      </div>
    </section>
  )
}

/* ── Table card: search, sort, pagination ──────────────────────────────── */

type Column<T> = { label: TKey; cell: (row: T) => ReactNode; className?: string }

function TableCard<T>({
  id,
  title,
  sub,
  rows,
  columns,
  getKey,
  getDate,
  getText,
  query,
  loading,
  empty,
  action,
}: {
  id: string
  title: string
  sub: string
  rows: T[] | null
  columns: Column<T>[]
  getKey: (row: T) => string
  getDate: (row: T) => string
  getText: (row: T) => string
  /** The search in the page header; the card has its own search too. */
  query: string
  loading?: boolean
  empty: string
  action?: ReactNode
}) {
  const { t } = useLanguage()
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState<'newest' | 'oldest'>('newest')
  const [page, setPage] = useState(1)

  const terms = [query, search].map((q) => q.trim().toLowerCase()).filter(Boolean)
  // Lists here are short (a person's own requests, chats and groups), so this runs on each render.
  const filtered = (rows ?? [])
    .filter((row) => terms.every((term) => getText(row).toLowerCase().includes(term)))
    .sort((a, b) => (order === 'newest' ? -1 : 1) * (new Date(getDate(a)).getTime() - new Date(getDate(b)).getTime()))

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const shown = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
  // 1 2 3 … 40: the first pages, the current one and the last.
  const pageList = [...new Set([1, 2, 3, current - 1, current, current + 1, pages])].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b)

  return (
    <section className="dash-card" aria-labelledby={id}>
      <div className="flex flex-wrap items-start justify-between gap-4 px-7 pt-8 pb-6 max-sm:px-5">
        <div>
          <h2 id={id} className="m-0 font-display text-[1.4rem] font-bold tracking-tight">
            {title}
          </h2>
          <p className="mt-1.5 mb-0 text-[0.85rem] font-medium text-brand">{sub}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 max-sm:w-full">
          <label className="relative block">
            <span className="sr-only">{t('dash.search')}</span>
            <Icon name="search" size={17} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder={t('dash.search')}
              className="dash-field w-[210px] pr-3 pl-10 max-sm:w-full"
            />
          </label>
          <label className="dash-field flex items-center gap-1.5 pr-2 pl-3.5 text-muted">
            {t('dash.sortBy')}:
            <select
              value={order}
              onChange={(e) => setOrder(e.target.value as 'newest' | 'oldest')}
              className="cursor-pointer bg-transparent pr-1 font-semibold text-fg outline-none"
            >
              <option value="newest">{t('dash.newest')}</option>
              <option value="oldest">{t('dash.oldest')}</option>
            </select>
          </label>
          {action}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-[0.9rem] font-medium">
          <thead>
            <tr className="border-b border-line text-[0.8rem] text-muted">
              {columns.map((c) => (
                <th key={c.label} scope="col" className={`px-7 pt-1 pb-4 font-medium max-sm:px-4 ${c.className ?? ''}`}>
                  {t(c.label)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading || rows === null ? (
              Array.from({ length: 3 }, (_, i) => (
                <tr key={i} className="border-b border-line">
                  <td colSpan={columns.length} className="px-7 py-4">
                    <span className="block h-5 animate-pulse rounded-lg bg-surface-2" />
                  </td>
                </tr>
              ))
            ) : shown.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-7 py-12 text-center text-muted">
                  {rows.length === 0 ? empty : t('dash.noMatch')}
                </td>
              </tr>
            ) : (
              shown.map((row) => (
                <tr key={getKey(row)} className="border-b border-line transition-colors last:border-0 hover:bg-[color-mix(in_srgb,var(--brand)_4%,transparent)]">
                  {columns.map((c) => (
                    <td key={c.label} className={`px-7 py-4 align-middle max-sm:px-4 ${c.className ?? ''}`}>
                      {c.cell(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-7 py-5 text-[0.85rem] text-muted max-sm:px-5">
        <p className="m-0">
          {fill(t('dash.showing'), {
            from: filtered.length ? (current - 1) * PAGE_SIZE + 1 : 0,
            to: Math.min(current * PAGE_SIZE, filtered.length),
            total: filtered.length,
          })}
        </p>
        {pages > 1 && (
          <nav className="flex items-center gap-1.5" aria-label={title}>
            <button type="button" className="pager-btn" aria-label={t('land.prev')} disabled={current === 1} onClick={() => setPage(current - 1)}>
              <Icon name="chevronRight" size={14} className="rotate-180" />
            </button>
            {pageList.map((p, i) => (
              <span key={p} className="flex items-center gap-1.5">
                {i > 0 && p - pageList[i - 1] > 1 && <span aria-hidden="true">…</span>}
                <button
                  type="button"
                  className="pager-btn"
                  aria-label={fill(t('dash.pageN'), { n: p })}
                  aria-current={p === current ? 'page' : undefined}
                  onClick={() => setPage(p)}
                >
                  {p}
                </button>
              </span>
            ))}
            <button type="button" className="pager-btn" aria-label={t('land.next')} disabled={current === pages} onClick={() => setPage(current + 1)}>
              <Icon name="chevronRight" size={14} />
            </button>
          </nav>
        )}
      </div>
    </section>
  )
}

function StatusBadge({ status }: { status: ReferralStatus }) {
  const { t } = useLanguage()
  const s = STATUS[status] ?? STATUS.PENDING
  return <span className={`inline-block rounded-md border px-3 py-1 text-[0.8rem] font-semibold whitespace-nowrap ${s.className}`}>{t(s.key)}</span>
}

function RequestsTable({ referrals, loadFailed, query, action }: { referrals: ApiReferral[] | null; loadFailed: boolean; query: string; action?: ReactNode }) {
  const { t, lang } = useLanguage()
  const date = (iso: string) => formatDate(iso, lang)

  return (
    <TableCard<ApiReferral>
      id="dash-requests"
      title={t('pro.mine')}
      sub={t('dash.requestsSub')}
      rows={loadFailed ? [] : referrals}
      empty={loadFailed ? t('account.errorNetwork') : t('pro.none')}
      query={query}
      getKey={(r) => r.id}
      getDate={(r) => r.createdAt}
      getText={(r) => `${r.topic ?? ''} ${r.contactMethod} ${r.notes ?? ''} ${t(STATUS[r.status]?.key ?? 'pro.statusPending')}`}
      action={action}
      columns={[
        { label: 'dash.colTopic', cell: (r) => <span className="font-semibold">{r.topic || t('pro.noTopic')}</span> },
        { label: 'dash.colContact', cell: (r) => r.contactMethod, className: 'whitespace-nowrap' },
        { label: 'dash.colDate', cell: (r) => date(r.createdAt), className: 'whitespace-nowrap text-muted' },
        {
          label: 'dash.colReply',
          cell: (r) => (r.notes ? <span className="line-clamp-2 max-w-[32ch]">{r.notes}</span> : <span className="text-muted">–</span>),
        },
        { label: 'dash.colStatus', cell: (r) => <StatusBadge status={r.status} />, className: 'text-center' },
      ]}
    />
  )
}

function ChatsTable({ query }: { query: string }) {
  const { t, lang } = useLanguage()
  const { openChat } = useChatWidget()
  const threads = chatStore.loadThreads()

  return (
    <TableCard
      id="dash-chats"
      title={t('dash.recentChats')}
      sub={t('dash.chatsSub')}
      rows={threads}
      empty={t('dash.noChats')}
      query={query}
      getKey={(th) => th.id}
      getDate={(th) => th.updatedAt}
      getText={(th) => th.title}
      action={
        <button
          type="button"
          className="btn h-11 min-h-0 px-4 text-[0.88rem]"
          onClick={openChat}
        >
          <Icon name="plus" size={16} /> {t('dash.openChat')}
        </button>
      }
      columns={[
        {
          label: 'dash.colChat',
          cell: (th) => (
            <button type="button" onClick={openChat} className="inline-flex items-center gap-2.5 text-left font-semibold text-fg hover:text-brand">
              <Icon name="chat" size={16} className="shrink-0 text-brand" /> <span className="line-clamp-1">{th.title}</span>
            </button>
          ),
        },
        { label: 'dash.colPosts', cell: (th) => th.messages.length, className: 'text-muted' },
        { label: 'dash.colUpdated', cell: (th) => relativeDay(th.updatedAt, lang, t), className: 'whitespace-nowrap text-muted' },
      ]}
    />
  )
}

function GroupCard({ space, joined }: { space: ApiCommunitySpace; joined: boolean }) {
  const { t } = useLanguage()
  return (
    <Link
      to={`/dashboard/community/${space.id}`}
      className="flex h-full flex-col gap-3 rounded-2xl border border-line bg-surface p-5 text-fg no-underline transition-colors hover:border-brand/40"
    >
      <span className="flex items-center gap-3">
        {space.imageUrl ? (
          <img src={space.imageUrl} alt="" className="size-11 shrink-0 rounded-full object-cover" />
        ) : (
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft font-display font-bold text-brand">{space.name.charAt(0)}</span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="leading-snug font-semibold">{space.name}</span>
            {joined && (
              <span className="dash-joined-badge inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.72rem] font-semibold">
                <Icon name="check" size={12} /> {t('community.joined')}
              </span>
            )}
          </span>
          <span className="block text-[0.8rem] text-muted">
            {fill(t('dash.posts'), { n: space._count.posts })}
            {space.moderator?.alias ? ` · ${fill(t('dash.moderatedBy'), { name: space.moderator.alias })}` : ''}
          </span>
        </span>
      </span>
      <span className="line-clamp-2 text-[0.88rem] text-muted">{space.description}</span>
      <span className="mt-auto inline-flex items-center gap-1.5 pt-1 text-[0.86rem] font-semibold text-brand">
        {joined ? t('dash.open') : t('dash.joinGroup')} <Icon name="arrowRight" size={14} />
      </span>
    </Link>
  )
}

/** Every group on the backend first; a switch at the top narrows it to the groups the person joined. */
function GroupsTab({ data, query }: { data: MyGroupsData; query: string }) {
  const { t } = useLanguage()
  const [view, setView] = useState<'all' | 'joined'>('all')
  const match = (s: ApiCommunitySpace) => !query.trim() || `${s.name} ${s.description}`.toLowerCase().includes(query.trim().toLowerCase())
  const all = data.spaces ?? []
  const joinedCount = all.filter((s) => data.joined.includes(s.id)).length
  const shown = all.filter((s) => (view === 'all' || data.joined.includes(s.id)) && match(s))
  const section = 'rounded-[24px] bg-surface p-7 shadow-[var(--shadow-soft)] max-sm:p-5'

  if (data.failed) {
    return (
      <div className={`${section} flex flex-wrap items-center justify-between gap-3`} role="alert">
        <p className="m-0 text-muted">{t('community.loadError')}</p>
        <button type="button" className="btn btn-sm" onClick={data.retry}>
          <Icon name="refresh" size={15} /> {t('dash.retry')}
        </button>
      </div>
    )
  }

  const views: { id: 'all' | 'joined'; label: string; count: number | null }[] = [
    { id: 'all', label: t('dash.allGroups'), count: data.spaces ? all.length : null },
    { id: 'joined', label: t('dash.tabJoined'), count: data.spaces ? joinedCount : null },
  ]

  return (
    <section className={section} aria-labelledby="dash-groups">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="dash-groups" className="m-0 font-display text-[1.3rem]">
            {view === 'all' ? t('dash.allGroups') : t('dash.tabJoined')}
          </h2>
          <p className="mt-1 mb-0 text-[0.85rem] text-muted">{view === 'all' ? t('dash.allGroupsSub') : t('dash.groupsSub')}</p>
        </div>
        <div className="dash-segment inline-flex rounded-full p-1" role="tablist" aria-label={t('dash.navGroups')}>
          {views.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={view === v.id}
              className="dash-segment-btn inline-flex items-center gap-2 rounded-full px-4 py-2 text-[0.86rem] font-semibold"
              onClick={() => setView(v.id)}
            >
              {v.label}
              {v.count !== null && <span className="dash-segment-count rounded-full px-1.5 text-[0.75rem] tabular-nums">{v.count}</span>}
            </button>
          ))}
        </div>
      </div>

      {data.spaces === null ? (
        <div className="grid gap-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className="block h-20 animate-pulse rounded-2xl bg-surface-2" />
          ))}
        </div>
      ) : shown.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" role="tabpanel">
          {shown.map((s) => (
            <li key={s.id}>
              <GroupCard space={s} joined={data.joined.includes(s.id)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 rounded-2xl bg-surface-2 p-4 text-[0.9rem] text-muted">
          {query.trim() ? t('dash.noMatch') : view === 'joined' ? t('dash.noGroupsYet') : t('dash.groupsEmptyAll')}
        </p>
      )}
    </section>
  )
}

/* ── Sidebar ───────────────────────────────────────────────────────────── */

function ProfileMenu({ name, since, onProfile }: { name: string; since?: string | null; onProfile: () => void }) {
  const { t } = useLanguage()
  const { logout } = useAccount()
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [menu])

  return (
    <div ref={menuRef} className="dash-profile-menu relative z-30">
      <button
        type="button"
        aria-expanded={menu}
        aria-label={t('dash.accountMenu')}
        onClick={() => setMenu((m) => !m)}
        className="dash-profile-trigger flex min-h-14 items-center gap-3 rounded-xl px-2.5 py-1.5 text-left transition-colors duration-200"
      >
        <span className="dash-profile-avatar grid size-12 shrink-0 place-items-center rounded-full font-display text-[1rem] font-bold uppercase">
          {name.charAt(0) || '?'}
        </span>
        <span className="dash-profile-details hidden min-w-0 max-w-40 lg:block">
          <span className="block truncate text-[0.9rem] font-semibold text-fg">{name}</span>
          {since && <span className="block truncate text-[0.76rem] text-muted">{`${t('account.memberSince')} ${since}`}</span>}
        </span>
        <Icon name="chevronRight" size={15} className={`shrink-0 text-muted transition-transform ${menu ? '-rotate-90' : 'rotate-90'}`} />
      </button>
      {menu && (
        <div className="absolute top-[calc(100%+8px)] right-0 z-50 w-60 rounded-[16px] border border-line bg-surface p-1.5 shadow-[var(--shadow-soft)]">
          <div className="mb-1 border-b border-line px-3 py-2 lg:hidden">
            <p className="m-0 truncate text-[0.88rem] font-semibold">{name}</p>
            {since && <p className="m-0 truncate text-[0.72rem] text-muted">{`${t('account.memberSince')} ${since}`}</p>}
          </div>
          <Link to="/" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[0.88rem] text-fg no-underline hover:bg-brand-soft hover:text-brand" onClick={() => setMenu(false)}>
            <Icon name="home" size={17} /> {t('dash.backToSite')}
          </Link>
          <button type="button" onClick={() => { setMenu(false); onProfile() }} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[0.88rem] text-fg hover:bg-brand-soft hover:text-brand">
            <Icon name="user" size={17} /> {t('account.profileTitle')}
          </button>
          <button type="button" onClick={logout} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[0.88rem] text-brand hover:bg-brand-soft">
            <Icon name="arrowLeft" size={17} /> {t('account.logout')}
          </button>
        </div>
      )}
    </div>
  )
}

const OPEN_KEY = 'intyoza.dashboard.openMenus'

type SubItem = { key: string; label: string; to: string; current: boolean }

/** Sub-items hanging from a sidebar entry along a thin guide line; the open one is highlighted. */
function SubMenu({ id, label, items, onClose }: { id: string; label: string; items: SubItem[]; onClose: () => void }) {
  return (
    <ul id={id} className="dash-rail-groups mt-1.5 mb-2 grid grid-cols-[minmax(0,1fr)] gap-1" aria-label={label}>
      {items.map((item) => (
        <li key={item.key}>
          <Link
            to={item.to}
            onClick={onClose}
            aria-current={item.current ? 'page' : undefined}
            title={item.label}
            className="dash-rail-group flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-[0.86rem] leading-snug no-underline"
          >
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {item.current && <Icon name="chevronRight" size={15} className="shrink-0" />}
          </Link>
        </li>
      ))}
    </ul>
  )
}

/**
 * A dark green panel at the page's left edge. The open page is a light tab cut into the panel's
 * right side, joined to the page by two curved corners (see .dash-rail-link in global.css).
 * My groups lists the joined groups and Myths & facts its three parts; each list folds away.
 */
function Sidebar({
  tab,
  goTo,
  open,
  onClose,
  groups,
}: {
  tab: Tab
  goTo: (tab: Tab) => void
  open: boolean
  onClose: () => void
  /** Joined groups, listed under "My groups" to go straight to one. */
  groups: { id: string; name: string }[]
}) {
  const { t } = useLanguage()
  const { pathname } = useLocation()
  const { logout } = useAccount()
  // Which nested lists are open; remembered with the other preferences.
  const [menus, setMenus] = useState<Partial<Record<Tab, boolean>>>(() => preferenceStorage.get<Partial<Record<Tab, boolean>>>(OPEN_KEY) ?? {})
  const isOpen = (id: Tab) => menus[id] ?? true
  const toggle = (id: Tab) => {
    setMenus((m) => {
      const next = { ...m, [id]: !(m[id] ?? true) }
      preferenceStorage.set(OPEN_KEY, next)
      return next
    })
  }

  const subItems: Partial<Record<Tab, SubItem[]>> = {
    groups: groups.map((g) => ({ key: g.id, label: g.name, to: `/dashboard/community/${g.id}`, current: pathname === `/dashboard/community/${g.id}` })),
  }

  return (
    <>
      {open && <button type="button" className="fixed inset-0 z-40 bg-scrim lg:hidden" aria-label={t('nav.closeMenu')} onClick={onClose} />}
      <div
        className={`dash-rail-wrap fixed inset-y-0 left-0 z-50 flex w-[260px] transition-transform duration-300 lg:sticky lg:top-0 lg:h-svh lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <aside className="dash-rail flex w-full flex-col py-8" aria-label={t('account.myDashboard')}>
          <div className="mb-10 flex items-center justify-between gap-2 px-6">
            <Link to="/" aria-label={t('brand.home')} className="block">
              <span aria-hidden="true" className="dash-rail-logo block h-[38px] w-[164px]" style={{ maskImage: `url(${logo})`, WebkitMaskImage: `url(${logo})` }} />
            </Link>
            <button type="button" className="dash-rail-close grid size-8 cursor-pointer place-items-center rounded-full border-0 lg:hidden" aria-label={t('nav.closeMenu')} onClick={onClose}>
              <Icon name="close" size={16} />
            </button>
          </div>

          <nav aria-label={t('account.myDashboard')}>
            <ul className="grid gap-1.5 pl-4">
              {TABS.map((x) => {
                const items = subItems[x.id] ?? []
                const foldable = items.length > 0
                const listId = `dash-rail-${x.id}`
                return (
                  <li key={x.id} className="relative">
                    <button
                      type="button"
                      aria-current={tab === x.id ? 'page' : undefined}
                      onClick={() => goTo(x.id)}
                      className="dash-rail-link relative flex min-h-12 w-full cursor-pointer items-center gap-3.5 border-0 py-2.5 pr-4 pl-4 text-left text-[0.9rem] leading-snug"
                    >
                      <Icon name={x.icon} size={18} className="shrink-0" />
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{t(x.key)}</span>
                      {foldable && <span className="w-7 shrink-0" aria-hidden="true" />}
                    </button>
                    {foldable && (
                      <button
                        type="button"
                        className="dash-rail-fold absolute top-2 right-3 grid size-8 cursor-pointer place-items-center rounded-full border-0"
                        aria-expanded={isOpen(x.id)}
                        aria-controls={listId}
                        aria-label={`${t(isOpen(x.id) ? 'dash.hideList' : 'dash.showList')}: ${t(x.key)}`}
                        title={t(isOpen(x.id) ? 'dash.hideList' : 'dash.showList')}
                        data-current={tab === x.id || undefined}
                        onClick={() => toggle(x.id)}
                      >
                        <Icon name="chevronRight" size={16} className={`transition-transform duration-200 ${isOpen(x.id) ? '-rotate-90' : 'rotate-90'}`} />
                      </button>
                    )}
                    {foldable && isOpen(x.id) && <SubMenu id={listId} label={t(x.key)} items={items} onClose={onClose} />}
                  </li>
                )
              })}
            </ul>
          </nav>

          <div className="mt-auto px-4 pt-6">
            <div className="dash-rail-settings mb-3 flex items-center justify-between gap-2 rounded-2xl p-2 lg:hidden">
              <LanguageSwitch />
              <ThemeToggle className="dash-rail-theme grid size-10 place-items-center rounded-xl" />
            </div>
            <button type="button" className="dash-rail-help mb-3 flex w-full cursor-pointer items-center gap-3 rounded-2xl border-0 p-3.5 text-left" onClick={() => goTo('help')}>
              <span className="grid size-9 shrink-0 place-items-center rounded-full">
                <Icon name="phone" size={16} />
              </span>
              <span className="min-w-0">
                <span className="block text-[0.84rem] leading-snug font-semibold">{t('dash.promoTitle')}</span>
                <span className="dash-rail-muted block text-[0.74rem] leading-snug">{t('pro.submit')}</span>
              </span>
            </button>
            <button type="button" className="dash-rail-logout flex h-12 w-full cursor-pointer items-center gap-3.5 rounded-xl border-0 px-4 text-left text-[0.9rem]" onClick={logout}>
              <Icon name="logout" size={18} className="shrink-0" />
              {t('account.logout')}
            </button>
          </div>
        </aside>
      </div>
    </>
  )
}

/* ── Page ──────────────────────────────────────────────────────────────── */

/** /dashboard: the logged-in person's own space, as a full-screen app with a sidebar. */
export function DashboardPage() {
  const { account } = useAccount()
  if (account?.mode !== 'account') return <Navigate to="/login?next=/dashboard" replace />
  return (
    <ChatWidgetProvider>
      <Dashboard />
      <ChatWidget />
    </ChatWidgetProvider>
  )
}

function Dashboard() {
  const { t, lang } = useLanguage()
  const { account, user } = useAccount()
  const location = useLocation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const learningRoute = location.pathname.startsWith('/dashboard/learn')
  const communityRoute = location.pathname.startsWith('/dashboard/community')
  const tab: Tab = learningRoute ? 'learning' : communityRoute ? 'groups' : TABS.some((x) => x.id === params.get('tab')) ? (params.get('tab') as Tab) : 'overview'
  const data = useDashboardData(lang)
  const referrals = data.referrals.data
  const loadFailed = data.referrals.failed
  const [query, setQuery] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)

  // The mobile sidebar is a slide-over; reset it when the desktop rail takes over.
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)')
    const onBreakpointChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMenuOpen(false)
    }
    desktop.addEventListener('change', onBreakpointChange)
    return () => desktop.removeEventListener('change', onBreakpointChange)
  }, [])

  const accountUser = account?.mode === 'account' ? account.user : null
  const myGroups = useMyGroups(user?.id ?? accountUser?.id ?? '')
  const threads = chatStore.loadThreads()

  const goTo = (next: Tab) => {
    if (location.pathname !== '/dashboard') {
      navigate(next === 'overview' ? '/dashboard' : `/dashboard?tab=${next}`, { replace: true })
    } else {
      setParams(next === 'overview' ? {} : { tab: next }, { replace: true })
    }
    setMenuOpen(false)
    scrollToY(0)
  }

  const name = displayName(user ?? accountUser!)
  const since = user ? formatDate(user.createdAt, lang, 'month') : null
  const joinedSpaces = myGroups.spaces?.filter((s) => myGroups.joined.includes(s.id)) ?? []
  const groups = { count: myGroups.spaces ? joinedSpaces.length : myGroups.joined.length, names: joinedSpaces.map((s) => s.name) }
  const openNotice = (target: NotificationTarget) => ('tab' in target ? goTo(target.tab) : navigate(target.path))
  const setReferrals = data.referrals.set

  return (
    <div className="dash-page flex min-h-svh">
      <a href="#dash-main" className="absolute top-2 -left-[9999px] z-[100] rounded-lg bg-brand px-3.5 py-2 text-on-brand focus:left-2">
        {t('common.skip')}
      </a>
      <Sidebar tab={tab} goTo={goTo} open={menuOpen} onClose={() => setMenuOpen(false)} groups={joinedSpaces.map((s) => ({ id: s.id, name: s.name }))} />

      <main id="dash-main" className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 py-8 pl-[clamp(24px,2.8vw,40px)] pr-[clamp(24px,3.9vw,56px)] max-sm:py-5">
        <header className="dash-header sticky top-0 z-40 -mt-8 mb-8 flex flex-wrap items-center gap-3 py-3.5 max-sm:-mt-5">
          {/* Below laptop width the sidebar slides in from this button. */}
          <button type="button" className="dash-menu-toggle inline-flex h-11 shrink-0 items-center gap-2 rounded-xl px-3.5 text-[0.9rem] lg:hidden" aria-label={t('nav.openMenu')} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <Icon name="menu" size={20} />
            <span className="max-sm:hidden">{t('nav.menu')}</span>
          </button>
          <h1 className="dash-title m-0 mr-2 min-w-0 flex-1 truncate font-display text-[1.25rem] leading-tight font-bold lg:flex-none">{t(TABS.find((x) => x.id === tab)?.key ?? 'account.myDashboard')}</h1>
          <label className="dash-search-control relative block max-md:order-last max-md:basis-full">
            <span className="sr-only">{t('dash.search')}</span>
            <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('dash.search')}
              className="h-11 w-[220px] rounded-xl border border-line bg-surface pr-3 pl-11 text-[0.88rem] text-fg outline-none transition-shadow focus:shadow-[0_0_0_3px_var(--brand-soft)] max-md:w-full"
            />
          </label>
          <span className="hidden flex-1 lg:block" aria-hidden="true" />
          <div className="hidden items-center gap-3 lg:flex">
            <LanguageSwitch />
            <ThemeToggle className="icon-btn header-control-toggle size-11" />
          </div>
          <NotificationBell key={(user ?? accountUser)?.id} user={user ?? accountUser} data={data} onOpen={openNotice} />
          <ProfileMenu name={name} since={since} onProfile={() => goTo('profile')} />
        </header>

        {/* minmax(0, 1fr): wide tables scroll inside their card instead of stretching the page. */}
        <div key={tab} data-dashboard-tab={tab} className="page-enter grid grid-cols-[minmax(0,1fr)] gap-6">
          {tab === 'overview' && (
            <>
              <StatsCard threads={threads.length} groups={groups} referrals={referrals} data={data} />
              <RequestsTable referrals={referrals} loadFailed={loadFailed} query={query} />
            </>
          )}
          {tab === 'chats' && <ChatsTable query={query} />}
          {tab === 'learning' &&
            (learningRoute ? (
              <Routes>
                <Route path="learn/course/:categoryId" element={<CourseOverview data={data} />} />
                <Route path="learn/:articleId" element={<ArticleReader data={data} />} />
                <Route path="*" element={<Navigate to="/dashboard?tab=learning" replace />} />
              </Routes>
            ) : (
              <LearningOverview data={data} query={query} />
            ))}
          {tab === 'myths' && <MythsTab data={data} query={query} />}
          {tab === 'groups' && (communityRoute ? (
            <Routes>
              <Route path="community" element={<Navigate to="/dashboard?tab=groups" replace />} />
              <Route path="community/:id" element={<CommunityGroupPage dashboardMode />} />
            </Routes>
          ) : (
            <GroupsTab data={myGroups} query={query} />
          ))}
          {tab === 'help' && (
            <>
              <RequestForm setReferrals={setReferrals} />
              <RequestsTable referrals={referrals} loadFailed={loadFailed} query={query} />
            </>
          )}
          {tab === 'profile' &&
            (user ? (
              <ProfilePage key={user.id} user={user} />
            ) : (
              <div className="grid place-items-center rounded-[24px] bg-surface p-10">
                <span className="spinner size-8" aria-label={t('community.loading')} />
              </div>
            ))}
        </div>
      </main>
    </div>
  )
}
