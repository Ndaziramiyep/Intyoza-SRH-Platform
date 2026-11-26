import { useMemo, useState } from 'react'
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { fill } from '@intyoza/shared/i18n/translations'
import type { CourseLevel } from '@intyoza/shared/learn/courses/sampleData'
import { Chip } from '../../components/Chip'
import { Backdrop, Icon, ProgressBar, TabHeader, Text, TextInput } from '../../components/ui'
import { useAccount } from '../../features/account/context'
import { LoginGate } from '../../features/account/LoginGate'
import { continueTarget, coverOf, doneIn, levelLabel, LEVELS, percentOf, pick, useCourses, useLearnProgress, type Course } from '../../features/learn/learn'
import { useLanguage } from '../../i18n/context'
import { colors, fonts, radius, shadow, TAB_BAR_SPACE } from '../../lib/theme'

/**
 * The Learning Hub: Continue, then the courses with search, level and My learning filters.
 * Course page: learn/topic/[id] (the course slug); lesson: learn/[slug] (the lesson id).
 */
export default function LearnScreen() {
  const { t, lang } = useLanguage()
  const router = useRouter()
  const { loggedIn } = useAccount()
  const { state, courses } = useCourses(lang, loggedIn)
  const progress = useLearnProgress()
  const [mine, setMine] = useState(false)
  const [level, setLevel] = useState<CourseLevel | 'all'>('all')
  const [query, setQuery] = useState('')
  const insets = useSafeAreaInsets()

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return courses
      .filter((c) => !mine || doneIn(c, progress) > 0)
      .filter((c) => level === 'all' || c.level === level)
      .filter((c) => !q || [c.title.en, c.title.rw, c.description.en, ...c.steps.map((s) => s.title.en)].join(' ').toLowerCase().includes(q))
  }, [courses, mine, level, query, progress])

  const next = continueTarget(courses, progress)
  const openCourse = (c: Course) => router.push({ pathname: '/learn/topic/[id]', params: { id: c.slug } })

  return (
    <View style={styles.screen}>
      <Backdrop />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <TabHeader eyebrow={t('nav.learn')} title={`${t('app.learnTitleA')} ${t('app.learnTitleBold')}`} />

        {!loggedIn ? (
          <View style={{ marginTop: 22 }}>
            <LoginGate icon="learn" title={t('app.loginLearn')} text={t('app.loginLearnText')} />
          </View>
        ) : state === 'loading' ? (
          <ActivityIndicator style={{ marginTop: 50 }} color={colors.navy} />
        ) : !courses.length ? (
          <Text style={styles.empty}>{t('app.noLessons')}</Text>
        ) : (
          <>
            {next && (
              <Pressable
                onPress={() => {
                  // Course page first, so Back and Finish return to the course.
                  openCourse(next.course)
                  router.push({ pathname: '/learn/[slug]', params: { slug: next.step.id } })
                }}
                style={({ pressed }) => [styles.continue, pressed && { opacity: 0.92 }]}
              >
                <Image source={coverOf(next.course)} style={styles.continueCover} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.continueEyebrow}>{next.started ? t('app.continue') : t('app.startHere')}</Text>
                  <Text style={styles.continueTitle} numberOfLines={2}>
                    {pick(next.course.title, lang)}
                  </Text>
                  <Text style={styles.continueStep} numberOfLines={1}>
                    {pick(next.step.title, lang)}
                  </Text>
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${percentOf(next.course, progress)}%` }]} />
                  </View>
                </View>
              </Pressable>
            )}

            <View style={styles.switch}>
              <Chip label={t('app.allCourses')} selected={!mine} onPress={() => setMine(false)} />
              <Chip label={t('app.myLearning')} selected={mine} onPress={() => setMine(true)} />
            </View>

            <View style={styles.search}>
              <Icon name="search" size={18} color={colors.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={t('app.searchCourses')}
                placeholderTextColor={colors.faint}
                style={styles.searchInput}
                returnKeyType="search"
              />
              {query ? (
                <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear">
                  <Icon name="close" size={16} color={colors.muted} />
                </Pressable>
              ) : null}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.levels}>
              <Chip label={t('app.allLevels')} selected={level === 'all'} onPress={() => setLevel('all')} />
              {LEVELS.map((l) => (
                <Chip key={l.id} label={t(l.label)} selected={level === l.id} onPress={() => setLevel(l.id)} />
              ))}
            </ScrollView>

            {shown.length ? (
              <View style={{ gap: 16, marginTop: 14 }}>
                {shown.map((c) => (
                  <CourseCard key={c.slug} course={c} onPress={() => openCourse(c)} />
                ))}
              </View>
            ) : (
              <Text style={styles.empty}>{mine && !query && level === 'all' ? t('app.noStarted') : t('app.noCourseMatch')}</Text>
            )}
          </>
        )}
      </ScrollView>
    </View>
  )
}

function CourseCard({ course, onPress }: { course: Course; onPress: () => void }) {
  const { t, lang } = useLanguage()
  const progress = useLearnProgress()
  const percent = percentOf(course, progress)
  const started = doneIn(course, progress) > 0
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}>
      <Image source={coverOf(course)} style={styles.cover} />
      <View style={styles.cardBody}>
        <View style={styles.tags}>
          <Text style={styles.tag}>{t(levelLabel(course.level))}</Text>
          <Text style={styles.tag}>{fill(t('app.nModules'), { n: course.modules.length })}</Text>
          {course.minutes > 0 && <Text style={styles.tag}>{fill(t('app.minutes'), { n: course.minutes })}</Text>}
        </View>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {pick(course.title, lang)}
        </Text>
        {pick(course.description, lang) ? (
          <Text style={styles.cardText} numberOfLines={2}>
            {pick(course.description, lang)}
          </Text>
        ) : null}
        {started && (
          <View style={styles.cardProgress}>
            <View style={{ flex: 1 }}>
              <ProgressBar value={percent} />
            </View>
            <Text style={styles.cardPercent}>{percent === 100 ? t('app.courseDone') : fill(t('app.percentDone'), { n: percent })}</Text>
          </View>
        )}
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  content: { paddingHorizontal: 20, paddingBottom: TAB_BAR_SPACE },
  empty: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 24, textAlign: 'center' },
  continue: { flexDirection: 'row', gap: 14, alignItems: 'center', backgroundColor: colors.panel, borderRadius: radius.lg, padding: 14, marginTop: 22, ...shadow },
  continueCover: { width: 84, height: 84, borderRadius: radius.sm },
  continueEyebrow: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6, textTransform: 'uppercase', color: colors.onPanelMuted },
  continueTitle: { fontFamily: fonts.bold, fontSize: 16.5, lineHeight: 21, color: colors.onPanel, marginTop: 4 },
  continueStep: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.onPanelMuted, marginTop: 2 },
  track: { height: 5, borderRadius: 3, backgroundColor: colors.onPanelSoft, marginTop: 10, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3, backgroundColor: colors.onPanel },
  switch: { flexDirection: 'row', gap: 8, marginTop: 24 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, marginTop: 14, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14.5, color: colors.ink, paddingVertical: 0 },
  levels: { gap: 8, paddingTop: 12, paddingRight: 20 },
  card: { backgroundColor: colors.card, borderRadius: radius.md, overflow: 'hidden', ...shadow },
  cover: { width: '100%', height: 140 },
  cardBody: { padding: 16 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { fontFamily: fonts.semibold, fontSize: 11.5, color: colors.navy, backgroundColor: colors.tint, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, overflow: 'hidden' },
  cardTitle: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22, color: colors.ink, marginTop: 10 },
  cardText: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.muted, marginTop: 4 },
  cardProgress: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  cardPercent: { fontFamily: fonts.semibold, fontSize: 12, color: colors.navy },
})
