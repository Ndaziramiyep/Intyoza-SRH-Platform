import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { apiLanguage, type ApiArticle, type ApiCategory } from '@intyoza/shared/api/client'
import type { Lang, TKey } from '@intyoza/shared/i18n/translations'
import type { Localized, QuizQuestion } from '@intyoza/shared/learn/types'
import type { LessonType } from '@intyoza/shared/learn/courses/types'
import type { CourseLevel } from '@intyoza/shared/learn/courses/sampleData'
import { api } from '../../lib/api'
import { storage } from '../../lib/storage'

// Helpers for the Learning Hub screens. Categories and lessons are written by admins in the
// backend (GET /api/v1/learning/...); the app only shows them.

// Progress is kept on this phone until the backend has a progress API.
type Progress = { done: string[]; lastOpened?: string }
const PROGRESS_KEY = 'intyoza.learn.progress'
let progress: Progress = storage.get<Progress>(PROGRESS_KEY) ?? { done: [] }
const listeners = new Set<() => void>()

function update(next: Progress) {
  progress = next
  storage.set(PROGRESS_KEY, next)
  listeners.forEach((l) => l())
}

export const markOpened = (id: string) => progress.lastOpened !== id && update({ ...progress, lastOpened: id })
export const markDone = (id: string) => !progress.done.includes(id) && update({ ...progress, done: [...progress.done, id] })

/** Which lessons are done and which was opened last; re-renders when either changes. */
export function useLearnProgress() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => progress,
  )
}

/** Categories and lessons from the backend, in the reader's language (all lessons while none are in it). */
export function useLessons(lang: Lang, enabled = true) {
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading')
  const [categories, setCategories] = useState<ApiCategory[]>([])
  const [articles, setArticles] = useState<ApiArticle[]>([])

  const load = useCallback(async () => {
    setState('loading')
    try {
      const [cats, inLang] = await Promise.all([api.learningCategories(), api.articles({ language: apiLanguage(lang) })])
      setArticles(inLang.length ? inLang : await api.articles())
      setCategories(cats)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [lang])

  useEffect(() => {
    if (enabled) void load()
  }, [enabled, load])

  return { state, categories, articles, load }
}

// ── Courses ─────────────────────────────────────────────────────
// A course is one backend category and the lessons an admin wrote in it. The lesson titles give
// the layout: "Course introduction", "Lesson 2.1: …" (module 2), "Module 2 check: <module name>"
// (the module's quiz) and "Final assessment: …" (the final quiz). Lessons with other titles keep the
// order they were added in, in one module named after the category.

/** A lesson of a course, as the backend lists it; its text is loaded when it is opened. */
export type Step = {
  id: string
  type: LessonType
  title: Localized
  minutes?: number
}

export type Module = { title: Localized; steps: Step[] }

export type Course = {
  slug: string
  categoryId: string
  title: Localized
  description: Localized
  level: CourseLevel
  whatYouLearn: Localized[]
  modules: Module[]
  quiz: Step[]
  /** Every lesson in order: the modules, then the quiz. */
  steps: Step[]
  minutes: number
}

/** Text in the reader's language, else English. */
export const pick = (text: Localized | undefined, lang: Lang) => (text ? text[lang] || text.en : '')

export const LEVELS: { id: CourseLevel; label: TKey }[] = [
  { id: 'beginner', label: 'app.levelBeginner' },
  { id: 'intermediate', label: 'app.levelIntermediate' },
  { id: 'advanced', label: 'app.levelAdvanced' },
]
export const levelLabel = (level: CourseLevel): TKey => LEVELS.find((l) => l.id === level)?.label ?? 'app.levelBeginner'

/** Course covers, one picture per topic (copied from the web app's pictures), chosen by category slug. */
const PICTURES: [number, string[]][] = [
  [require('../../../assets/learn/periods.webp'), ['periods', 'periods-puberty', 'puberty-adolescence', 'know-your-body', 'puberty-periods']],
  [require('../../../assets/learn/contraception.jpg'), ['contraception', 'contraception-choices']],
  [require('../../../assets/learn/pregnancy.webp'), ['pregnancy', 'pregnancy-after-birth']],
  [require('../../../assets/learn/sti-hiv.webp'), ['stis', 'stis-hiv', 'hiv-aids', 'sti-hiv']],
  [require('../../../assets/learn/relationships.webp'), ['consent-relationships', 'relationships', 'communication', 'talking-with-parents', 'sexuality']],
  [require('../../../assets/learn/feelings.webp'), ['feelings', 'feelings-mental-health', 'values-decisions', 'planning-future']],
  [require('../../../assets/learn/safety.webp'), ['safety', 'safety-getting-help', 'gbv-safety', 'rights-law', 'abortion-law', 'abortion-laws-rwanda', 'gender-equality']],
]
const COVERS: Record<string, number> = Object.fromEntries(PICTURES.flatMap(([pic, slugs]) => slugs.map((slug) => [slug, pic])))
export const coverOf = (course: Course) => COVERS[course.categoryId] ?? COVERS['consent-relationships']

const BACKEND_TYPE: Record<ApiArticle['format'], LessonType> = { ARTICLE: 'article', VIDEO: 'video', AUDIO: 'audio', QUIZ: 'quiz' }

const INTRO = /^(course\s+)?introduction\b/i
const LESSON = /^lesson\s+(\d+)\.(\d+)\b/i
const CHECK = /^module\s+(\d+)\s+(?:check|quiz)\b\s*[:.\-–]?\s*(.*)$/i
const FINAL = /^final\s+(?:assessment|quiz|test|exam)\b/i

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** One course from a category and its lessons (oldest first). */
function courseOf(category: ApiCategory, lessons: ApiArticle[]): Course {
  const name: Localized = { en: category.nameEn || category.nameRw, rw: category.nameRw || category.nameEn }
  const intro: Step[] = []
  const other: Step[] = []
  const quiz: Step[] = []
  const groups = new Map<number, { name?: string; lessons: { n: number; step: Step }[]; checks: Step[] }>()
  const group = (n: number) => groups.get(n) ?? groups.set(n, { lessons: [], checks: [] }).get(n)!

  for (const a of lessons) {
    const title = a.title.trim()
    const step: Step = { id: a.id, type: BACKEND_TYPE[a.format] ?? 'article', title: { en: title } }
    let m: RegExpMatchArray | null
    if (FINAL.test(title)) quiz.push(step)
    else if (INTRO.test(title)) intro.push(step)
    else if ((m = title.match(LESSON))) group(Number(m[1])).lessons.push({ n: Number(m[2]), step })
    else if ((m = title.match(CHECK))) {
      const g = group(Number(m[1]))
      g.checks.push(step)
      if (m[2]) g.name = capital(m[2].trim())
    } else if (a.format === 'QUIZ') quiz.push(step)
    else other.push(step)
  }

  const modules: Module[] = [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([n, g]) => ({
      title: { en: g.name ?? `Module ${n}` },
      steps: [...g.lessons.sort((a, b) => a.n - b.n).map((l) => l.step), ...g.checks],
    }))
  if (other.length) modules.push({ title: name, steps: other })
  // The introduction opens the first module.
  if (intro.length) {
    if (modules.length) modules[0].steps.unshift(...intro)
    else modules.push({ title: name, steps: intro })
  }

  return {
    slug: category.slug,
    categoryId: category.slug,
    title: name,
    description: { en: '' },
    level: 'beginner',
    whatYouLearn: [],
    modules,
    quiz,
    steps: [...modules.flatMap((m) => m.steps), ...quiz],
    minutes: 0,
  }
}

/** The courses: every visible category that has lessons, in the admins' order. */
export function buildCourses(categories: ApiCategory[], articles: ApiArticle[]): Course[] {
  // The backend lists the newest lesson first; a course reads oldest first.
  const oldestFirst = [...articles].reverse()
  return [...categories]
    .filter((c) => c.visible !== false)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.nameEn.localeCompare(b.nameEn))
    .map((c) => courseOf(c, oldestFirst.filter((a) => a.categoryId === c.id)))
    .filter((c) => c.steps.length)
}

/**
 * A quiz lesson's text as questions. The admins write it as:
 *   1. Question?
 *      A. Option   B. Option …
 *   Answer: B. Option
 *   Why: explanation
 * Text before the first question is the introduction. Null when no question can be read.
 */
export function parseQuiz(text: string): { intro: string; questions: QuizQuestion[] } | null {
  const intro: string[] = []
  const questions: (QuizQuestion & { letters: string[] })[] = []
  let field: 'question' | 'option' | 'explanation' | null = null
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const q = questions[questions.length - 1]
    let m: RegExpMatchArray | null
    if ((m = line.match(/^(\d+)[.)]\s+(.+)$/))) {
      questions.push({ question: m[2], options: [], letters: [], answer: -1, explanation: '' })
      field = 'question'
    } else if (q && (m = line.match(/^([A-Fa-f])[.)]\s+(.+)$/))) {
      q.letters.push(m[1].toUpperCase())
      q.options.push(m[2])
      field = 'option'
    } else if (q && (m = line.match(/^answer\s*:\s*([A-Fa-f])\b/i))) {
      q.answer = q.letters.indexOf(m[1].toUpperCase())
      field = null
    } else if (q && (m = line.match(/^(?:why|explanation)\s*:\s*(.*)$/i))) {
      q.explanation = m[1]
      field = 'explanation'
    } else if (!q) intro.push(line)
    else if (field === 'question') q.question += ` ${line}`
    else if (field === 'option') q.options[q.options.length - 1] += ` ${line}`
    else if (field === 'explanation') q.explanation += ` ${line}`
  }
  const ok = questions.filter((q) => q.options.length >= 2 && q.answer >= 0).map(({ letters: _, ...q }) => q)
  return ok.length ? { intro: intro.join('\n\n'), questions: ok } : null
}

/** Lessons of the course already done. */
export const doneIn = (course: Course, p: Progress) => course.steps.filter((s) => p.done.includes(s.id)).length

export const percentOf = (course: Course, p: Progress) => (course.steps.length ? Math.round((doneIn(course, p) / course.steps.length) * 100) : 0)

/** The first lesson not done yet; undefined when the course is finished. */
export const nextStep = (course: Course, p: Progress) => course.steps.find((s) => !p.done.includes(s.id))

/** Where a lesson sits: its module (or the final quiz) and its place there. */
export function placeOf(course: Course, id: string) {
  const m = course.modules.findIndex((x) => x.steps.some((s) => s.id === id))
  if (m >= 0) return { module: m, index: course.modules[m].steps.findIndex((s) => s.id === id), total: course.modules[m].steps.length, quiz: false }
  const q = course.quiz.findIndex((s) => s.id === id)
  return { module: -1, index: q, total: course.quiz.length, quiz: q >= 0 }
}

/** For the Continue card: the course opened last, else one already started. */
export function continueTarget(courses: Course[], p: Progress) {
  const last = courses.find((c) => c.steps.some((s) => s.id === p.lastOpened))
  for (const course of [last, ...courses.filter((c) => doneIn(c, p) > 0)]) {
    const step = course && nextStep(course, p)
    if (course && step) return { course, step, started: true }
  }
  return courses[0] ? { course: courses[0], step: courses[0].steps[0], started: false } : undefined
}

/** The courses from the backend, in the reader's language (all lessons while none are in it). */
export function useCourses(lang: Lang, enabled = true) {
  const { state, categories, articles, load } = useLessons(lang, enabled)
  const courses = useMemo(() => buildCourses(categories, articles), [categories, articles])
  return { state, courses, load }
}
