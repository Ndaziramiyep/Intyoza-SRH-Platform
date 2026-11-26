import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { fill } from '@intyoza/shared/i18n/translations'
import type { ApiArticle } from '@intyoza/shared/api/client'
import type { QuizQuestion } from '@intyoza/shared/learn/types'
import { RichText } from '../../components/RichText'
import { Button } from '../../components/Button'
import { Backdrop, BackHeader, Card, Icon, ProgressBar, Tag, Txt, Text } from '../../components/ui'
import { markDone, markOpened, parseQuiz, percentOf, pick, placeOf, useCourses, useLearnProgress, type Step } from '../../features/learn/learn'
import { useLanguage } from '../../i18n/context'
import { api } from '../../lib/api'
import { colors, fonts, radius } from '../../lib/theme'

/**
 * One lesson of a course: the module bar (Module 1, Module 2…, Final quiz), "Lesson 2 of 3", the
 * course's progress, the lesson itself, then Previous and Mark done & next. The param is the lesson id.
 */
export default function LessonScreen() {
  const { slug: id } = useLocalSearchParams<{ slug: string }>()
  const { t, lang } = useLanguage()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const progress = useLearnProgress()
  const { state, courses } = useCourses(lang)
  const done = progress.done.includes(id)

  const course = courses.find((c) => c.steps.some((s) => s.id === id))
  const step = course?.steps.find((s) => s.id === id)

  useEffect(() => {
    if (step) markOpened(step.id)
  }, [step])

  if (state === 'loading' || !course || !step)
    return (
      <View style={styles.screen}>
      <Backdrop />
        <BackHeader />
        {state === 'loading' ? <ActivityIndicator style={{ marginTop: 60 }} color={colors.navy} /> : <Txt style={{ padding: 20 }}>{t('app.notFound')}</Txt>}
      </View>
    )

  const at = course.steps.findIndex((s) => s.id === id)
  const prev = course.steps[at - 1]
  const next = course.steps[at + 1]
  const place = placeOf(course, id)

  // Next, Previous and the module bar replace this screen, so Back always returns to the course page.
  const go = (s: Step) => router.replace({ pathname: '/learn/[slug]', params: { slug: s.id } })
  const forward = () => {
    if (!done) markDone(id)
    if (next) go(next)
    else router.back()
  }
  const firstOf = (steps: Step[]) => steps.find((s) => !progress.done.includes(s.id)) ?? steps[0]

  return (
    <View style={styles.screen}>
      <Backdrop />
      <BackHeader title={pick(course.title, lang)} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 30 }]} showsVerticalScrollIndicator={false}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bar}>
          {course.modules.map((m, i) => (
            <ModuleTab key={i} label={fill(t('app.moduleOf'), { n: i + 1, total: course.modules.length })} on={place.module === i} done={m.steps.every((s) => progress.done.includes(s.id))} onPress={() => place.module !== i && go(firstOf(m.steps))} />
          ))}
          {course.quiz.length > 0 && <ModuleTab label={t('app.finalQuiz')} on={place.quiz} done={course.quiz.every((s) => progress.done.includes(s.id))} onPress={() => !place.quiz && go(firstOf(course.quiz))} />}
        </ScrollView>

        <Txt variant="eyebrow" style={{ marginTop: 14 }}>
          {place.quiz ? t('app.finalQuiz') : `${pick(course.modules[place.module].title, lang)} · ${fill(t('app.lessonInModule'), { n: place.index + 1, total: place.total })}`}
        </Txt>
        <View style={{ marginTop: 8 }}>
          <ProgressBar value={percentOf(course, progress)} />
        </View>

        <Text style={styles.title}>{pick(step.title, lang)}</Text>
        <View style={styles.metaRow}>
          {step.minutes ? <Text style={styles.meta}>{fill(t('app.minutes'), { n: step.minutes })}</Text> : null}
          {done && <Tag tone="ok" label={t('app.done')} />}
        </View>

        <LessonBody step={step} />

        <View style={styles.actions}>
          <Button variant="ghost" icon="back" label={t('app.previous')} disabled={!prev} onPress={() => prev && go(prev)} style={{ flex: 1 }} />
          <Button
            icon={next ? 'arrowRight' : 'check'}
            label={done ? (next ? t('app.nextLesson') : t('app.finishCourse')) : next ? t('app.doneNext') : t('app.doneFinish')}
            onPress={forward}
            style={{ flex: 1.4 }}
          />
        </View>
      </ScrollView>
    </View>
  )
}

function ModuleTab({ label, on, done, onPress }: { label: string; on: boolean; done: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.tab, on && styles.tabOn]}>
      {done && <Icon name="check" size={13} color={on ? colors.onNavy : colors.ok} strokeWidth={2.6} />}
      <Text style={[styles.tabText, on && { color: colors.onNavy }]}>{label}</Text>
    </Pressable>
  )
}

/** The lesson's text from the backend; a quiz lesson is shown as questions to answer. */
function LessonBody({ step }: { step: Step }) {
  const { t } = useLanguage()
  const [article, setArticle] = useState<ApiArticle | null | undefined>(undefined)

  useEffect(() => {
    let active = true
    setArticle(undefined)
    api.article(step.id).then(
      (a) => active && setArticle(a ?? null),
      () => active && setArticle(null),
    )
    return () => {
      active = false
    }
  }, [step.id])

  if (article === undefined) return <ActivityIndicator style={{ marginTop: 30 }} color={colors.navy} />
  if (!article?.content) return <Card style={{ marginTop: 8 }}><Txt>{t('app.notFound')}</Txt></Card>

  const quiz = step.type === 'quiz' ? parseQuiz(article.content) : null
  if (quiz)
    return (
      <View style={{ gap: 12, marginTop: 8 }}>
        {quiz.intro ? <Text style={styles.summary}>{quiz.intro}</Text> : null}
        <Quiz key={step.id} questions={quiz.questions} />
      </View>
    )
  return (
    <Card style={{ marginTop: 8 }}>
      <RichText text={article.content} />
    </Card>
  )
}

function Quiz({ questions }: { questions: QuizQuestion[] }) {
  const { t } = useLanguage()
  const [answers, setAnswers] = useState<Record<number, number>>({})
  const right = questions.filter((q, i) => answers[i] === q.answer).length
  const finished = Object.keys(answers).length === questions.length
  return (
    <View style={{ gap: 12 }}>
      {questions.map((q, i) => {
        const picked = answers[i]
        const answered = picked !== undefined
        return (
          <Card key={i}>
            <Text style={styles.qNo}>{i + 1} / {questions.length}</Text>
            <Text style={styles.question}>{q.question}</Text>
            <View style={{ gap: 8, marginTop: 12 }}>
              {q.options.map((o, j) => (
                <Pressable
                  key={j}
                  disabled={answered}
                  onPress={() => setAnswers((a) => ({ ...a, [i]: j }))}
                  style={[styles.option, answered && j === q.answer && styles.choiceRight, answered && picked === j && j !== q.answer && styles.choiceWrong]}
                >
                  <Text style={styles.choiceText}>{o}</Text>
                </Pressable>
              ))}
            </View>
            {answered && (
              <Text style={styles.explain}>
                <Text style={{ fontFamily: fonts.bold }}>{picked === q.answer ? t('app.rightAnswer') : t('app.wrongAnswer')} </Text>
                {q.explanation}
              </Text>
            )}
          </Card>
        )
      })}
      {finished && (
        <View style={styles.score}>
          <Icon name="trophy" size={22} color={colors.onPanel} />
          <Text style={styles.scoreText}>{fill(t('app.quizResult'), { n: right, total: questions.length })}</Text>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  content: { paddingHorizontal: 20, paddingTop: 4 },
  bar: { gap: 8, paddingRight: 20 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  tabOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  tabText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.ink },
  title: { fontFamily: fonts.bold, fontSize: 25, lineHeight: 31, letterSpacing: -0.5, color: colors.ink, marginTop: 16 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  meta: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.muted },
  summary: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22, color: colors.muted },
  qNo: { fontFamily: fonts.semibold, fontSize: 11.5, color: colors.muted, marginBottom: 4 },
  question: { fontFamily: fonts.semibold, fontSize: 15.5, lineHeight: 22, color: colors.ink },
  option: { paddingVertical: 12, paddingHorizontal: 14, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.line },
  choiceRight: { borderColor: colors.ok, backgroundColor: colors.okSoft },
  choiceWrong: { borderColor: colors.danger, backgroundColor: colors.dangerSoft },
  choiceText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  explain: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.ink, marginTop: 12 },
  score: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.panel, borderRadius: radius.md, padding: 16 },
  scoreText: { fontFamily: fonts.bold, fontSize: 16, color: colors.onPanel },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
})
