import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReferralStatus } from '@intyoza/shared/api/client'
import type { IconName } from '@intyoza/shared/icons'
import { timeAgo } from '@intyoza/shared/format'
import { fill, type TKey } from '@intyoza/shared/i18n/translations'
import { Icon } from '../../components/Icon'
import { useLanguage } from '../../i18n/context'
import { preferenceStorage } from '../../lib/privacy/consent'
import type { DashboardData } from './dashboardData'

export type NotificationTarget = { tab: 'help' | 'profile' | 'learning' | 'myths' } | { path: string }

type Notice = { id: string; icon: IconName; text: string; at: string; target: NotificationTarget }

const REFERRAL_TEXT: Record<ReferralStatus, TKey> = {
  PENDING: 'notif.referralPending',
  CONTACTED: 'notif.referralContacted',
  RESOLVED: 'notif.referralResolved',
  CANCELLED: 'notif.referralCancelled',
}

/** The signed-in person; createdAt is known once the full profile has loaded. */
type NoticeUser = { id: string; alias?: string | null; createdAt?: string }

const readKey = (userId: string) => `intyoza.notifications.read.${userId}`

const startOfToday = () => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

/**
 * Updates for this person, built from their backend data: call-back requests and their status,
 * lessons started but not finished, answers to myths they sent, a missing alias and the myth of the day. Each id changes when the
 * thing it describes changes (a request moving to "contacted", another lesson done), so it shows as
 * new again. Read ids are kept with the other preferences on this device.
 */
function useNotifications(user: NoticeUser | null, data: DashboardData) {
  const { t } = useLanguage()
  const referrals = data.referrals.data
  const progress = data.progress.data
  const submissions = data.submissions.data
  const hasMyth = (data.myths.data?.length ?? 0) > 0
  // The bell is keyed by the user's id (see DashboardPage), so this reads the right person's list.
  const userId = user?.id
  const [read, setRead] = useState<string[]>(() => (userId ? (preferenceStorage.get<string[]>(readKey(userId)) ?? []) : []))

  const items = useMemo(() => {
    const list: Notice[] = []
    for (const r of referrals ?? []) {
      list.push({
        id: `referral-${r.id}-${r.status}`,
        icon: 'phone',
        text: fill(t(REFERRAL_TEXT[r.status]), { topic: r.topic?.trim() || t('notif.topicFallback') }),
        at: r.status === 'PENDING' ? r.createdAt : r.updatedAt,
        target: { tab: 'help' },
      })
    }
    for (const p of (progress ?? []).filter((p) => p.status === 'IN_PROGRESS').slice(0, 3)) {
      list.push({
        id: `lesson-${p.articleId}`,
        icon: 'book',
        text: fill(t('notif.lesson'), { title: p.article.title }),
        at: p.startedAt,
        target: { path: `/dashboard/learn/${p.articleId}` },
      })
    }
    for (const s of (submissions ?? []).filter((s) => s.status === 'ANSWERED')) {
      list.push({
        id: `myth-answer-${s.id}`,
        icon: 'help',
        text: fill(t('notif.submissionAnswered'), { text: s.mythText.length > 60 ? `${s.mythText.slice(0, 60)}…` : s.mythText }),
        at: s.respondedAt ?? s.createdAt,
        target: { tab: 'myths' },
      })
    }
    if (user?.createdAt && !user.alias) {
      list.push({ id: 'alias', icon: 'user', text: t('notif.alias'), at: user.createdAt, target: { tab: 'profile' } })
    }
    if (hasMyth) {
      const today = startOfToday()
      list.push({ id: `myth-${today.toISOString().slice(0, 10)}`, icon: 'help', text: t('notif.myth'), at: today.toISOString(), target: { tab: 'myths' } })
    }
    return list.sort((a, b) => b.at.localeCompare(a.at))
  }, [referrals, progress, submissions, hasMyth, user, t])

  const save = (ids: string[]) => {
    // Only ids that still exist, so the list doesn't grow forever.
    const kept = ids.filter((id) => items.some((n) => n.id === id))
    setRead(kept)
    if (userId) preferenceStorage.set(readKey(userId), kept)
  }

  return {
    items,
    isRead: (id: string) => read.includes(id),
    unread: items.filter((n) => !read.includes(n.id)).length,
    markRead: (id: string) => !read.includes(id) && save([...read, id]),
    markAllRead: () => save(items.map((n) => n.id)),
  }
}

/** The bell in the dashboard header, with its list of updates. */
export function NotificationBell({
  user,
  data,
  onOpen,
}: {
  user: NoticeUser | null
  data: DashboardData
  onOpen: (target: NotificationTarget) => void
}) {
  const { t } = useLanguage()
  const { items, isRead, unread, markRead, markAllRead } = useNotifications(user, data)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        className="dash-bell icon-btn relative size-11"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={unread ? `${t('dash.notifications')} (${fill(t('dash.notificationsNew'), { n: unread })})` : t('dash.notifications')}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="bell" size={19} />
        {unread > 0 && (
          <span className="dash-bell-count absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[0.68rem] font-bold tabular-nums" aria-hidden="true">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="dash-notifications absolute top-[calc(100%+10px)] right-0 z-50 w-[min(360px,calc(100vw-32px))] overflow-hidden rounded-[18px] border border-line bg-surface shadow-[var(--shadow-soft)]">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
            <p className="m-0 font-display text-[1rem] font-semibold">
              {t('dash.notifications')}
              {unread > 0 && <span className="ml-2 text-[0.8rem] font-medium text-muted">{fill(t('dash.notificationsNew'), { n: unread })}</span>}
            </p>
            {unread > 0 && (
              <button type="button" className="cursor-pointer border-0 bg-transparent p-0 text-[0.8rem] font-semibold text-brand hover:underline" onClick={markAllRead}>
                {t('dash.markAllRead')}
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <p className="m-0 px-4 py-8 text-center text-[0.88rem] text-muted">{t('dash.notificationsEmpty')}</p>
          ) : (
            <ul className="max-h-[380px] overflow-y-auto">
              {items.map((n) => {
                const fresh = !isRead(n.id)
                return (
                  <li key={n.id} className="border-b border-line last:border-b-0">
                    <button
                      type="button"
                      className="dash-notice flex w-full cursor-pointer items-start gap-3 border-0 bg-transparent px-4 py-3.5 text-left"
                      data-fresh={fresh || undefined}
                      onClick={() => {
                        markRead(n.id)
                        setOpen(false)
                        onOpen(n.target)
                      }}
                    >
                      <span className="dash-notice-icon grid size-9 shrink-0 place-items-center rounded-full">
                        <Icon name={n.icon} size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-[0.86rem] leading-snug ${fresh ? 'font-semibold text-fg' : 'text-muted'}`}>{n.text}</span>
                        <span className="mt-1 block text-[0.75rem] text-muted">{timeAgo(n.at, t)}</span>
                      </span>
                      {fresh && <span className="dash-notice-dot mt-1.5 size-2 shrink-0 rounded-full" aria-hidden="true" />}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
