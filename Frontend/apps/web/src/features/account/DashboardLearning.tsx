import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import type { ApiArticle, ApiArticleProgress, ApiCategory } from '@intyoza/shared/api/client'
import { formatDate } from '@intyoza/shared/format'
import { fill, type TKey } from '@intyoza/shared/i18n/translations'
import learnPhoto from '../../assets/features/learn.webp'
import chatPhoto from '../../assets/features/chat.webp'
import communityPhoto from '../../assets/features/community.webp'
import privacyPhoto from '../../assets/features/privacy.webp'
import servicesPhoto from '../../assets/features/services.webp'
import friendsPhoto from '../../assets/hero/friends-talking.webp'
import youthPhoto from '../../assets/hero/youth-learning.webp'
import { Icon } from '../../components/Icon'
import { RichText } from '../../components/RichText'
import { useLanguage } from '../../i18n/context'
import { api } from '../../lib/api'
import { useRemote, type DashboardData, type Remote } from './dashboardData'

export const card = 'rounded-[24px] bg-surface p-7 shadow-[var(--shadow-soft)] max-sm:p-5'

/** Loading, failed (with a retry) or the content. */
export function Loaded<T>({ remote, children, rows = 3 }: { remote: Remote<T>; children: (data: T) => ReactNode; rows?: number }) {
  const { t } = useLanguage()
  if (remote.failed) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-2 p-4" role="alert">
        <p className="m-0 text-[0.9rem] text-muted">{t('dash.loadFailed')}</p>
        <button type="button" className="btn btn-sm" onClick={remote.reload}>
          <Icon name="refresh" size={15} /> {t('dash.retry')}
        </button>
      </div>
    )
  }
  if (remote.data === null) {
    return (
      <div className="grid gap-3" aria-busy="true">
        {Array.from({ length: rows }, (_, i) => (
          <span key={i} className="block h-14 animate-pulse rounded-2xl bg-surface-2" />
        ))}
      </div>
    )
  }
  return <>{children(remote.data)}</>
}

/* ── Courses, built from the backend ───────────────────────────────────────
   A course is a Learning Hub category; its lessons are the category's published articles in the
   chosen language (GET /learning/categories, /learning/articles), and progress is the person's
   own (GET /learning/my-progress). The backend has course tables but no course endpoints yet. */

type Course = {
  category: ApiCategory
  /** Oldest first, so lesson 1 is the first one the team published. */
  lessons: ApiArticle[]
  done: number
  started: boolean
  cover: string
}

const PHOTOS = [learnPhoto, youthPhoto, chatPhoto, friendsPhoto, communityPhoto, servicesPhoto, privacyPhoto]

/** An uploaded lesson picture when there is one, otherwise one of the app's photos (always the same for a course). */
function coverFor(categoryId: string, lessons: ApiArticle[]) {
  const uploaded = lessons.find((l) => l.mediaType === 'IMAGE' && l.mediaUrl)?.mediaUrl
  if (uploaded) return uploaded
  let hash = 0
  for (const ch of categoryId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return PHOTOS[hash % PHOTOS.length]
}

function buildCourses(categories: ApiCategory[], articles: ApiArticle[], progress: ApiArticleProgress[]): Course[] {
  const byCategory = new Map<string, ApiArticle[]>()
  for (const a of [...articles].reverse()) byCategory.set(a.categoryId, [...(byCategory.get(a.categoryId) ?? []), a])
  return categories
    .filter((c) => byCategory.has(c.id))
    .map((category) => {
      const lessons = byCategory.get(category.id)!
      const mine = progress.filter((p) => lessons.some((l) => l.id === p.articleId))
      return {
        category,
        lessons,
        done: mine.filter((p) => p.status === 'COMPLETED').length,
        started: mine.length > 0,
        cover: coverFor(category.id, lessons),
      }
    })
}

/** The courses, rebuilt whenever the backend data changes. Null while anything is still loading. */
function useCourses(data: DashboardData) {
  const categories = data.categories.data
  const articles = data.articles.data
  const progress = data.progress.data
  return useMemo(
    () => (categories && articles ? buildCourses(categories, articles, progress ?? []) : null),
    [categories, articles, progress],
  )
}

type CourseState = 'done' | 'progress' | 'new'
/** Enrolled: the person has started at least one lesson of the course (saved on the backend). */
const enrolled = (c: Course) => c.started
const lessonCount = (n: number, t: (key: TKey) => string) => (n === 1 ? t('course.lessonOne') : fill(t('course.lessons'), { n }))
const stateOf = (c: Course): CourseState => (c.done === c.lessons.length ? 'done' : c.started ? 'progress' : 'new')
const nameOf = (c: ApiCategory, lang: string) => (lang === 'rw' ? c.nameRw : c.nameEn)
const percentOf = (c: Course) => Math.round((c.done / c.lessons.length) * 100)
/** The first lesson not finished yet, or the first one. */
const resumeLesson = (c: Course, progress: ApiArticleProgress[]) =>
  c.lessons.find((l) => progress.find((p) => p.articleId === l.id)?.status !== 'COMPLETED') ?? c.lessons[0]

function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <span className="course-bar block h-1.5 overflow-hidden rounded-full" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={label}>
      <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${value}%` }} />
    </span>
  )
}

function Chip({ children, tone }: { children: ReactNode; tone?: 'free' }) {
  return (
    <span className="course-chip inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[0.74rem] font-semibold" data-tone={tone}>
      {children}
    </span>
  )
}

/* ── Catalogue ─────────────────────────────────────────────────────────── */

function CourseCard({ course }: { course: Course }) {
  const { t, lang } = useLanguage()
  const state = stateOf(course)
  const titles = course.lessons.slice(0, 3).map((l) => l.title)
  return (
    <Link to={`/dashboard/learn/course/${course.category.id}`} className="course-card group flex h-full flex-col overflow-hidden rounded-[22px] text-fg no-underline">
      <span className="relative block aspect-[16/10] overflow-hidden">
        <img src={course.cover} alt="" loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
        {state !== 'new' && (
          <span className="course-badge absolute top-3 left-3 rounded-full px-3 py-1 text-[0.74rem] font-bold">
            {state === 'done' ? t('course.filterDone') : t('course.enrolled')}
          </span>
        )}
      </span>
      <span className="flex flex-1 flex-col gap-3 p-5">
        <span className="flex flex-wrap gap-1.5">
          <Chip>{lessonCount(course.lessons.length, t)}</Chip>
          <Chip tone="free">{t('course.free')}</Chip>
        </span>
        <span className="font-display text-[1.15rem] leading-snug font-bold">{nameOf(course.category, lang)}</span>
        <span className="line-clamp-2 text-[0.88rem] leading-relaxed text-muted">{fill(t('course.includes'), { list: titles.join(' · ') })}</span>
        <span className="mt-auto grid gap-3 pt-1">
          {state !== 'new' && (
            <span className="flex items-center gap-3 text-[0.8rem] font-semibold">
              <span className="flex-1">
                <ProgressBar value={percentOf(course)} label={t('course.progress')} />
              </span>
              {course.done}/{course.lessons.length}
            </span>
          )}
          <span className="flex items-center justify-between text-[0.82rem] text-muted">
            <span>
              {t('course.selfPaced')} · {lessonCount(course.lessons.length, t)}
            </span>
            <span className="course-link inline-flex items-center gap-1 font-semibold">
              {t('course.view')} <Icon name="arrowRight" size={14} />
            </span>
          </span>
        </span>
      </span>
    </Link>
  )
}

const FILTERS: { id: 'all' | CourseState; key: TKey }[] = [
  { id: 'all', key: 'course.filterAll' },
  { id: 'progress', key: 'course.filterProgress' },
  { id: 'done', key: 'course.filterDone' },
  { id: 'new', key: 'course.filterNew' },
]

export function LearningOverview({ data, query }: { data: DashboardData; query: string }) {
  const { t, lang } = useLanguage()
  const courses = useCourses(data)
  const [filter, setFilter] = useState<'all' | CourseState>('all')
  const failed = data.categories.failed || data.articles.failed

  if (failed) {
    return (
      <div className={card}>
        {data.categories.failed ? <Loaded remote={data.categories}>{() => null}</Loaded> : <Loaded remote={data.articles}>{() => null}</Loaded>}
      </div>
    )
  }

  const matching = (courses ?? []).filter((c) => !query.trim() || `${nameOf(c.category, lang)} ${c.lessons.map((l) => l.title).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()))
  const shown = matching.filter((c) => filter === 'all' || stateOf(c) === filter)
  const current = (courses ?? []).find((c) => stateOf(c) === 'progress')

  return (
    <div className="grid gap-7">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="m-0 font-display text-[clamp(1.6rem,2.4vw,2rem)] leading-tight">{t('dash.navLearning')}</h2>
          <p className="mt-1.5 mb-0 max-w-[60ch] text-muted">{t('course.catalogSub')}</p>
        </div>
      </header>

      {current && (
        <Link to={`/dashboard/learn/${resumeLesson(current, data.progress.data ?? []).id}`} className="course-resume flex flex-wrap items-center gap-5 rounded-[22px] p-5 no-underline">
          <img src={current.cover} alt="" className="size-16 shrink-0 rounded-2xl object-cover" />
          <span className="min-w-0 flex-1">
            <span className="block text-[0.78rem] font-bold tracking-[0.08em] uppercase opacity-80">{t('course.continueBanner')}</span>
            <span className="mt-0.5 block font-display text-[1.15rem] font-bold">{nameOf(current.category, lang)}</span>
            <span className="mt-2 flex max-w-[360px] items-center gap-3 text-[0.8rem] font-semibold">
              <span className="flex-1">
                <ProgressBar value={percentOf(current)} label={t('course.progress')} />
              </span>
              {current.done}/{current.lessons.length}
            </span>
          </span>
          <span className="course-resume-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[0.9rem] font-bold">
            {t('course.continue')} <Icon name="arrowRight" size={16} />
          </span>
        </Link>
      )}

      <div>
        <p className="m-0 mb-3 text-[0.76rem] font-bold tracking-[0.12em] text-muted uppercase">{t('course.filterLabel')}</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('course.filterLabel')}>
          {FILTERS.map((f) => {
            const count = f.id === 'all' ? matching.length : matching.filter((c) => stateOf(c) === f.id).length
            return (
              <button key={f.id} type="button" className="course-filter inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[0.88rem] font-semibold" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                {t(f.key)}
                <span className="opacity-60 tabular-nums">{courses ? count : '–'}</span>
              </button>
            )
          })}
        </div>
      </div>

      {courses === null ? (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className="block h-[360px] animate-pulse rounded-[22px] bg-surface-2" />
          ))}
        </div>
      ) : courses.length === 0 ? (
        <p className={`${card} m-0 text-muted`}>{t('dash.libraryEmpty')}</p>
      ) : shown.length === 0 ? (
        <p className={`${card} m-0 text-muted`}>{query.trim() ? t('dash.noMatch') : t('course.noneInFilter')}</p>
      ) : (
        <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) => (
            <li key={c.category.id}>
              <CourseCard course={c} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ── Course page ───────────────────────────────────────────────────────── */

function NotFound() {
  const { t } = useLanguage()
  return (
    <div className={`${card} grid gap-4`}>
      <p className="m-0 text-muted">{t('dash.libraryEmpty')}</p>
      <Link to="/dashboard?tab=learning" className="btn w-fit">
        <Icon name="arrowLeft" size={15} /> {t('dash.backToLearning')}
      </Link>
    </div>
  )
}

/** The opening paragraph of the first lesson, as the course's "About" text. */
function useAbout(course: Course | undefined) {
  const first = course?.lessons[0]?.id ?? ''
  const article = useRemote(`about-${first}`, () => (first ? api.article(first) : Promise.resolve(null)))
  const content = article.data?.content ?? ''
  return content.split(/\n\s*\n/).find((p) => p.trim() && !p.trim().startsWith('##') && !/^\s*(•|\d+\.)/.test(p))?.trim() ?? ''
}

export function CourseOverview({ data }: { data: DashboardData }) {
  const { t, lang } = useLanguage()
  const { categoryId = '' } = useParams()
  const courses = useCourses(data)
  const course = courses?.find((c) => c.category.id === categoryId)
  const about = useAbout(course)
  const progress = data.progress.data ?? []
  const [enrolling, setEnrolling] = useState<'idle' | 'busy' | 'failed'>('idle')

  /**
   * The backend has an Enrollment table but no endpoint for it yet, so enrolling records the start
   * of the first lesson (POST /learning/articles/:id/start): the course then shows as enrolled on
   * any device, and the first lesson is ready.
   */
  const enroll = (first: ApiArticle) => {
    setEnrolling('busy')
    api.startArticle(first.id).then(
      () => {
        setEnrolling('idle')
        data.progress.reload()
      },
      () => setEnrolling('failed'),
    )
  }

  if (courses === null) return <div className={card}><Loaded remote={data.articles}>{() => null}</Loaded></div>
  if (!course) return <NotFound />

  const state = stateOf(course)
  const resume = resumeLesson(course, progress)
  const name = nameOf(course.category, lang)
  const isEnrolled = enrolled(course)

  return (
    <div className="grid gap-8">
      <section className="course-hero relative overflow-hidden rounded-[28px]" aria-labelledby="course-title">
        <div className="relative grid items-center gap-8 px-10 pt-10 pb-16 lg:grid-cols-[1.2fr_1fr] max-sm:px-6 max-sm:pt-7">
          <div>
            <nav className="course-crumbs mb-4 flex flex-wrap items-center gap-2 text-[0.84rem]" aria-label={t('course.overview')}>
              <Link to="/dashboard?tab=learning">{t('dash.navLearning')}</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{name}</span>
            </nav>
            <p className="m-0 text-[0.76rem] font-extrabold tracking-[0.14em] uppercase opacity-75">{t('course.eyebrow')}</p>
            <h1 id="course-title" className="mt-2 mb-4 font-display text-[clamp(1.8rem,3vw,2.5rem)] leading-tight">
              {name}
            </h1>
            <div className="mb-6 flex flex-wrap gap-2">
              <span className="course-hero-chip inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[0.82rem] font-semibold">
                <Icon name="book" size={14} /> {lessonCount(course.lessons.length, t)}
              </span>
              <span className="course-hero-chip rounded-lg px-3 py-1.5 text-[0.82rem] font-semibold">{t('course.selfPaced')}</span>
              <span className="course-hero-chip rounded-lg px-3 py-1.5 text-[0.82rem] font-semibold" data-tone="free">
                {t('course.free')}
              </span>
            </div>
            {!isEnrolled && <p className="m-0 mb-4 max-w-[52ch] text-[0.9rem] opacity-85">{enrolling === 'failed' ? t('dash.loadFailed') : t('course.enrollNote')}</p>}
            <div className="flex flex-wrap items-center gap-3">
              {isEnrolled ? (
                <>
                  <span className="course-hero-chip inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-[0.88rem] font-semibold">
                    <Icon name="check" size={15} /> {t('course.enrolled')} · {course.done} / {course.lessons.length}
                  </span>
                  <Link to={`/dashboard/learn/${resume.id}`} className="course-cta inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-[0.92rem] font-bold no-underline">
                    {course.done === 0 ? t('course.start') : state === 'done' ? t('course.review') : t('course.continue')} <Icon name="arrowRight" size={16} />
                  </Link>
                </>
              ) : (
                <button type="button" className="course-cta inline-flex cursor-pointer items-center gap-2 rounded-xl border-0 px-5 py-2.5 text-[0.92rem] font-bold" disabled={enrolling === 'busy'} onClick={() => enroll(course.lessons[0])}>
                  {enrolling === 'busy' ? <span className="spinner size-4 border-2" aria-hidden="true" /> : <Icon name="plus" size={16} />}
                  {enrolling === 'busy' ? t('course.enrolling') : t('course.enroll')}
                </button>
              )}
              <Link to="/dashboard?tab=learning" className="course-ghost inline-flex items-center rounded-xl px-4 py-2.5 text-[0.88rem] font-semibold no-underline">
                {t('dash.navLearning')}
              </Link>
            </div>
          </div>
          <img src={course.cover} alt="" className="aspect-[16/10] w-full rounded-[20px] object-cover shadow-[0_24px_48px_-24px_rgb(0_0_0/0.6)] max-lg:hidden" />
        </div>
        <svg className="course-wave absolute inset-x-0 bottom-0 h-10 w-full" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 40 C 360 90, 1080 -10, 1440 40 L1440 80 L0 80 Z" />
        </svg>
      </section>

      <div className="grid items-start gap-8 lg:grid-cols-[1fr_1.15fr]">
        <section aria-labelledby="course-about">
          <h2 id="course-about" className="m-0 mb-3 font-display text-[1.25rem]">
            {t('course.about')}
          </h2>
          <p className="m-0 leading-relaxed text-muted">{about || fill(t('course.aboutFallback'), { n: course.lessons.length })}</p>
          {state !== 'new' && (
            <div className="mt-6 max-w-[360px]">
              <div className="mb-2 flex justify-between text-[0.84rem] font-semibold">
                <span>{t('course.progress')}</span>
                <span>{percentOf(course)}%</span>
              </div>
              <ProgressBar value={percentOf(course)} label={t('course.progress')} />
            </div>
          )}
        </section>

        <section className={`${card} p-0 max-sm:p-0`} aria-labelledby="course-curriculum">
          <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-4">
            <h2 id="course-curriculum" className="m-0 font-display text-[1.25rem]">
              {t('course.curriculum')}
            </h2>
            <span className="text-[0.84rem] text-muted">{lessonCount(course.lessons.length, t)}</span>
          </div>
          <ol className="border-t border-line">
            {course.lessons.map((l, i) => {
              const status = progress.find((p) => p.articleId === l.id)?.status
              return (
                <li key={l.id} className="border-b border-line last:border-b-0">
                  <Link
                    to={isEnrolled ? `/dashboard/learn/${l.id}` : '#'}
                    aria-disabled={!isEnrolled || undefined}
                    title={isEnrolled ? undefined : t('course.locked')}
                    onClick={(e) => {
                      if (isEnrolled) return
                      e.preventDefault()
                      enroll(course.lessons[0])
                    }}
                    className="course-lesson flex items-center gap-4 px-6 py-3.5 text-fg no-underline"
                  >
                    <span className="course-num grid size-8 shrink-0 place-items-center rounded-lg text-[0.8rem] font-bold" data-done={status === 'COMPLETED' || undefined}>
                      {status === 'COMPLETED' ? <Icon name="check" size={15} /> : i + 1}
                    </span>
                    <span className="min-w-0 flex-1">{l.title}</span>
                    {status === 'IN_PROGRESS' && <span className="text-[0.76rem] font-semibold text-muted">{t('dash.statusReading')}</span>}
                    <Icon name={isEnrolled ? 'chevronRight' : 'lock'} size={15} className="shrink-0 text-muted" />
                  </Link>
                </li>
              )
            })}
          </ol>
        </section>
      </div>
    </div>
  )
}

/* ── Lesson player ─────────────────────────────────────────────────────── */

/**
 * One lesson (GET /learning/articles/:id) with its course's lessons on the left. Opening it records
 * the start (POST …/start) and the button records the finish (POST …/complete).
 */
export function ArticleReader({ data }: { data: DashboardData }) {
  const { t, lang } = useLanguage()
  const { articleId = '' } = useParams()
  const article = useRemote(`article-${articleId}`, () => api.article(articleId))
  const courses = useCourses(data)
  const course = courses?.find((c) => c.lessons.some((l) => l.id === articleId))
  const progress = data.progress.data ?? []
  const entry: ApiArticleProgress | undefined = progress.find((p) => p.articleId === articleId)
  const progressLoaded = data.progress.data !== null
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const reloadProgress = data.progress.reload

  // Records the start only for courses the person enrolled in (the course page asks first).
  const mayStart = courses !== null && (!course || enrolled(course))
  useEffect(() => {
    if (!progressLoaded || entry || article.data === null || !mayStart) return
    let active = true
    api.startArticle(articleId).then(
      () => active && reloadProgress(),
      () => undefined,
    )
    return () => {
      active = false
    }
    // reloadProgress is a new function each render; the start is only needed once per lesson.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [articleId, progressLoaded, Boolean(entry), article.data === null, mayStart])

  const finish = () => {
    setSaving(true)
    setSaveFailed(false)
    api.completeArticle(articleId).then(
      () => {
        setSaving(false)
        reloadProgress()
      },
      () => {
        setSaving(false)
        setSaveFailed(true)
      },
    )
  }

  // Not enrolled yet: the course page asks first. (Opening a lesson would otherwise enrol silently.)
  if (course && progressLoaded && !enrolled(course)) return <Navigate to={`/dashboard/learn/course/${course.category.id}`} replace />

  const index = course ? course.lessons.findIndex((l) => l.id === articleId) : -1
  const prev = course && index > 0 ? course.lessons[index - 1] : undefined
  const next = course && index >= 0 && index < course.lessons.length - 1 ? course.lessons[index + 1] : undefined
  const courseName = course ? nameOf(course.category, lang) : ''

  return (
    <div className={`grid items-start gap-6 ${course ? 'lg:grid-cols-[280px_minmax(0,1fr)]' : ''}`}>
      {course && (
        <aside className="lesson-nav sticky top-24 overflow-hidden rounded-[22px] max-lg:static" aria-label={courseName}>
          <Link to={`/dashboard/learn/course/${course.category.id}`} className="lesson-nav-back flex items-center gap-2 px-5 pt-5 pb-3 text-[0.88rem] font-semibold no-underline">
            <Icon name="arrowLeft" size={15} /> {t('course.overview')}
          </Link>
          <div className="px-5 pb-4">
            <div className="mb-2 flex justify-between text-[0.78rem] font-semibold">
              <span>{t('course.progress')}</span>
              <span>
                {course.done} / {course.lessons.length}
              </span>
            </div>
            <ProgressBar value={percentOf(course)} label={t('course.progress')} />
          </div>
          <p className="lesson-nav-title m-0 flex items-center justify-between gap-2 px-5 py-3 text-[0.9rem] font-bold">
            <span className="min-w-0 truncate">{courseName}</span>
            <span className="shrink-0 opacity-60">{course.lessons.length}</span>
          </p>
          <ol className="grid gap-1 p-2.5">
            {course.lessons.map((l, i) => {
              const status = progress.find((p) => p.articleId === l.id)?.status
              const current = l.id === articleId
              return (
                <li key={l.id}>
                  <Link
                    to={`/dashboard/learn/${l.id}`}
                    aria-current={current ? 'page' : undefined}
                    className="lesson-nav-item flex items-center gap-3 rounded-xl px-3 py-2.5 text-[0.88rem] leading-snug no-underline"
                  >
                    <span className="lesson-nav-num grid size-6 shrink-0 place-items-center rounded-md text-[0.72rem] font-bold" data-done={status === 'COMPLETED' || undefined}>
                      {status === 'COMPLETED' ? <Icon name="check" size={13} /> : i + 1}
                    </span>
                    <span className="min-w-0 flex-1">{l.title}</span>
                  </Link>
                </li>
              )
            })}
          </ol>
        </aside>
      )}

      <div className="grid min-w-0 gap-5">
        <header>
          <nav className="mb-3 flex flex-wrap items-center gap-2 text-[0.85rem] text-muted" aria-label={t('course.overview')}>
            <Link to="/dashboard?tab=learning" className="text-muted">
              {t('dash.navLearning')}
            </Link>
            {course && (
              <>
                <span aria-hidden="true">/</span>
                <Link to={`/dashboard/learn/course/${course.category.id}`} className="text-muted">
                  {courseName}
                </Link>
              </>
            )}
          </nav>
          {course && <p className="m-0 text-[0.76rem] font-extrabold tracking-[0.14em] text-muted uppercase">{courseName}</p>}
          <h1 className="mt-1.5 mb-2 font-display text-[clamp(1.6rem,2.6vw,2.2rem)] leading-tight">{article.data?.title ?? '…'}</h1>
          {course && (
            <p className="m-0 text-[0.9rem] text-muted">
              {fill(t('course.lessonOf'), { n: index + 1, total: course.lessons.length })} · {fill(t('course.percent'), { n: percentOf(course) })}
            </p>
          )}
        </header>

        <article className={card}>
          <Loaded remote={article} rows={6}>
            {(a) => (
              <>
                {a.mediaUrl && a.mediaType === 'IMAGE' && <img src={a.mediaUrl} alt="" className="mb-6 max-h-[440px] w-full rounded-2xl object-cover" />}
                {a.mediaUrl && a.mediaType === 'VIDEO' && <video src={a.mediaUrl} controls preload="none" className="mb-6 w-full rounded-2xl bg-black" />}
                <div className="rich max-w-[70ch] leading-relaxed">
                  <RichText text={a.content ?? ''} />
                </div>
                <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-6">
                  {entry?.status === 'COMPLETED' ? (
                    <span className="inline-flex items-center gap-2 font-semibold text-brand">
                      <Icon name="check" size={18} /> {fill(t('dash.doneOn'), { date: formatDate(entry.completedAt ?? entry.updatedAt, lang) })}
                    </span>
                  ) : (
                    <button type="button" className="btn" disabled={saving} onClick={finish}>
                      {saving ? <span className="spinner size-4 border-2" aria-hidden="true" /> : <Icon name="check" size={16} />}
                      {t('dash.markDone')}
                    </button>
                  )}
                  {saveFailed && (
                    <span role="alert" className="text-[0.88rem] font-semibold text-brand">
                      {t('dash.loadFailed')}
                    </span>
                  )}
                  <span className="ml-auto flex flex-wrap gap-2">
                    {prev && (
                      <Link to={`/dashboard/learn/${prev.id}`} className="course-ghost-light inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-[0.88rem] font-semibold no-underline">
                        <Icon name="arrowLeft" size={15} /> {t('course.prev')}
                      </Link>
                    )}
                    {next ? (
                      <Link to={`/dashboard/learn/${next.id}`} className="course-ghost-light inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-[0.88rem] font-semibold no-underline">
                        {t('course.next')} <Icon name="arrowRight" size={15} />
                      </Link>
                    ) : (
                      course && (
                        <Link to={`/dashboard/learn/course/${course.category.id}`} className="course-ghost-light inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-[0.88rem] font-semibold no-underline">
                          {t('course.finishCourse')} <Icon name="arrowRight" size={15} />
                        </Link>
                      )
                    )}
                  </span>
                </div>
              </>
            )}
          </Loaded>
        </article>
      </div>
    </div>
  )
}
