import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { fill } from '@intyoza/shared/i18n/translations'
import { Button } from '../../../components/Button'
import { Backdrop, BackHeader, Icon, ProgressBar, Txt, Text } from '../../../components/ui'
import { coverOf, doneIn, levelLabel, nextStep, percentOf, pick, useCourses, useLearnProgress, type Step } from '../../../features/learn/learn'
import { useLanguage } from '../../../i18n/context'
import { colors, fonts, radius, shadow } from '../../../lib/theme'

const TYPE_ICON = { article: 'article', audio: 'audio', video: 'play', quiz: 'quiz', myth_fact: 'myth' } as const

/**
 * A course page: cover, level and time, what you will be able to do, Start or Continue, the modules
 * with their lessons, then the final quiz. The route param is the course slug.
 */
export default function CourseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { t, lang } = useLanguage()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { state, courses } = useCourses(lang)
  const progress = useLearnProgress()
  const course = courses.find((c) => c.slug === id)

  const open = (s: Step) => router.push({ pathname: '/learn/[slug]', params: { slug: s.id } })

  if (state === 'loading')
    return (
      <View style={styles.screen}>
      <Backdrop />
        <BackHeader />
        <ActivityIndicator style={{ marginTop: 60 }} color={colors.navy} />
      </View>
    )
  if (!course)
    return (
      <View style={styles.screen}>
      <Backdrop />
        <BackHeader />
        <Txt style={{ padding: 20 }}>{t('app.notFound')}</Txt>
      </View>
    )

  const done = doneIn(course, progress)
  const next = nextStep(course, progress)
  const startLabel = !next ? t('app.reviewCourse') : done ? t('app.continueCourse') : t('app.startCourse')

  return (
    <View style={styles.screen}>
      <Backdrop />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 30 }} showsVerticalScrollIndicator={false}>
        <View>
          <Image source={coverOf(course)} style={[styles.cover, { height: 210 + insets.top }]} />
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} hitSlop={12} style={[styles.back, { top: insets.top + 8 }]}>
            <Icon name="back" size={20} />
          </Pressable>
        </View>

        <View style={styles.body}>
          <View style={styles.tags}>
            <Text style={styles.tag}>{t(levelLabel(course.level))}</Text>
            <Text style={styles.tag}>{fill(t('app.nModules'), { n: course.modules.length })}</Text>
            {course.minutes > 0 && <Text style={styles.tag}>{fill(t('app.minutes'), { n: course.minutes })}</Text>}
          </View>
          <Text style={styles.title}>{pick(course.title, lang)}</Text>
          {pick(course.description, lang) ? <Text style={styles.lead}>{pick(course.description, lang)}</Text> : null}

          {course.whatYouLearn.length > 0 && (
            <View style={styles.outcomes}>
              <Text style={styles.outcomesTitle}>{t('app.youWillLearn')}</Text>
              {course.whatYouLearn.map((w, i) => (
                <View key={i} style={styles.outcome}>
                  <Icon name="checkCircle" size={17} color={colors.navy} />
                  <Text style={styles.outcomeText}>{pick(w, lang)}</Text>
                </View>
              ))}
            </View>
          )}

          <View style={styles.progress}>
            <View style={{ flex: 1 }}>
              <ProgressBar value={percentOf(course, progress)} />
            </View>
            <Text style={styles.count}>{fill(t('app.doneCount'), { n: done, total: course.steps.length })}</Text>
          </View>
          <Button style={{ marginTop: 14 }} icon={next ? 'play' : 'check'} label={startLabel} onPress={() => open(next ?? course.steps[0])} />

          <Text style={styles.section}>{t('app.modulesTitle')}</Text>
          {course.modules.map((m, mi) => {
            const mDone = m.steps.filter((s) => progress.done.includes(s.id)).length
            return (
              <View key={mi} style={styles.module}>
                <View style={styles.moduleHead}>
                  <View style={[styles.moduleNo, mDone === m.steps.length && styles.moduleNoDone]}>
                    {mDone === m.steps.length ? <Icon name="check" size={15} color={colors.onNavy} strokeWidth={2.6} /> : <Text style={styles.moduleNoText}>{mi + 1}</Text>}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.moduleEyebrow}>{fill(t('app.moduleOf'), { n: mi + 1, total: course.modules.length })}</Text>
                    <Text style={styles.moduleTitle}>{pick(m.title, lang)}</Text>
                  </View>
                  <Text style={styles.count}>
                    {mDone}/{m.steps.length}
                  </Text>
                </View>
                {m.steps.map((s) => (
                  <StepRow key={s.id} step={s} done={progress.done.includes(s.id)} onPress={() => open(s)} />
                ))}
              </View>
            )
          })}

          {course.quiz.length > 0 && (
            <View style={styles.module}>
              <View style={styles.moduleHead}>
                <View style={[styles.moduleNo, course.quiz.every((s) => progress.done.includes(s.id)) && styles.moduleNoDone]}>
                  <Icon name="quiz" size={15} color={course.quiz.every((s) => progress.done.includes(s.id)) ? colors.onNavy : colors.navy} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.moduleEyebrow}>{t('app.afterLastModule')}</Text>
                  <Text style={styles.moduleTitle}>{t('app.finalQuiz')}</Text>
                </View>
              </View>
              {course.quiz.map((s) => (
                <StepRow key={s.id} step={s} done={progress.done.includes(s.id)} onPress={() => open(s)} />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  )
}

function StepRow({ step, done, onPress }: { step: Step; done: boolean; onPress: () => void }) {
  const { lang, t } = useLanguage()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}>
      <Icon name={done ? 'checkCircle' : TYPE_ICON[step.type]} size={18} color={done ? colors.ok : colors.muted} />
      <Text style={[styles.rowTitle, done && { color: colors.muted }]} numberOfLines={2}>
        {pick(step.title, lang)}
      </Text>
      {step.minutes ? <Text style={styles.rowMeta}>{fill(t('app.minutes'), { n: step.minutes })}</Text> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  cover: { width: '100%' },
  back: { position: 'absolute', left: 20, width: 38, height: 38, borderRadius: 19, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', ...shadow },
  body: { paddingHorizontal: 20, paddingTop: 18 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { fontFamily: fonts.semibold, fontSize: 11.5, color: colors.navy, backgroundColor: colors.tint, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, overflow: 'hidden' },
  title: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.5, color: colors.ink, marginTop: 12 },
  lead: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.muted, marginTop: 6 },
  outcomes: { backgroundColor: colors.card, borderRadius: radius.md, padding: 16, marginTop: 18, gap: 10, ...shadow },
  outcomesTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
  outcome: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  outcomeText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.ink },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20 },
  count: { fontFamily: fonts.semibold, fontSize: 12, color: colors.muted },
  section: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink, marginTop: 28, marginBottom: 12 },
  module: { backgroundColor: colors.card, borderRadius: radius.md, padding: 16, marginBottom: 12, ...shadow },
  moduleHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  moduleNo: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  moduleNoDone: { backgroundColor: colors.ok, borderColor: colors.ok },
  moduleNoText: { fontFamily: fonts.bold, fontSize: 13, color: colors.navy },
  moduleEyebrow: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.muted },
  moduleTitle: { fontFamily: fonts.bold, fontSize: 15.5, color: colors.ink, marginTop: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingLeft: 46, borderTopWidth: 1, borderTopColor: colors.line },
  rowTitle: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 19, color: colors.ink },
  rowMeta: { fontFamily: fonts.medium, fontSize: 12, color: colors.faint },
})
