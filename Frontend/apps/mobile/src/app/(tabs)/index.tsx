import { useEffect, useState } from 'react'
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ApiCommunitySpace, ApiReferral, ReferralStatus } from '@intyoza/shared/api/client'
import { fill, type TKey } from '@intyoza/shared/i18n/translations'
import { mythOfTheDay } from '@intyoza/shared/myths/match'
import { localizeMyth } from '@intyoza/shared/myths/translations'
import { useMyths } from '@intyoza/shared/myths/useMyths'
import { Button } from '../../components/Button'
import { Backdrop, Icon, ProgressBar, TabHeader, type IconName, Text, TextInput } from '../../components/ui'
import { useAccount } from '../../features/account/context'
import { coverOf, doneIn, nextStep, percentOf, pick, useCourses, useLearnProgress, type Course } from '../../features/learn/learn'
import { useLanguage } from '../../i18n/context'
import { api, communityStore } from '../../lib/api'
import { colors, fonts, radius, shadow, TAB_BAR_SPACE } from '../../lib/theme'

const EXPLORE: { icon: IconName; title: TKey; text: TKey; to: string }[] = [
  { icon: 'pin', title: 'app.findCare', text: 'app.findCareText', to: '/services' },
  { icon: 'chat', title: 'app.askTile', text: 'app.askTileText', to: '/chat' },
  { icon: 'myth', title: 'nav.myths', text: 'app.mythTileText', to: '/myths' },
  { icon: 'users', title: 'app.communityTile', text: 'app.communityText', to: '/community' },
]

const STATUS: Record<ReferralStatus, TKey> = {
  PENDING: 'pro.statusPending',
  CONTACTED: 'pro.statusContacted',
  RESOLVED: 'pro.statusResolved',
  CANCELLED: 'pro.statusCancelled',
}

function greetingKey(): TKey {
  const h = new Date().getHours()
  return h < 12 ? 'dash.goodMorning' : h < 18 ? 'dash.goodAfternoon' : 'dash.goodEvening'
}

/** Home: the dashboard when logged in, the welcome page for a guest. */
export default function HomeScreen() {
  const { loggedIn } = useAccount()
  return loggedIn ? <Dashboard /> : <GuestHome />
}

/* ── Guest ───────────────────────────────────────────────────────────── */

/** A guest: "Space to grow", the learning card, logging in, then the rest of Intyoza. */
function GuestHome() {
  const { t } = useLanguage()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const open = (to: string) => (to === '/chat' ? router.navigate({ pathname: '/ask', params: { fresh: String(Date.now()) } }) : router.navigate(to as never))

  return (
    <View style={styles.screen}>
      <Backdrop />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]} showsVerticalScrollIndicator={false}>
        <TabHeader eyebrow={t('app.homeEyebrow')} title={t('app.homeTitle')} />

        <View style={styles.hero}>
          <Text style={styles.heroEyebrow}>{t('app.heroEyebrow')}</Text>
          <Text style={styles.heroTitle}>{t('app.heroTitle')}</Text>
          <Text style={styles.heroText}>{t('app.heroText')}</Text>
          <Button variant="light" label={t('app.exploreLearning')} onPress={() => router.navigate('/learn')} style={{ marginTop: 22 }} />
        </View>

        <View style={styles.guest}>
          <View style={styles.row}>
            <View style={styles.roundIcon}>
              <Icon name="user" size={20} color={colors.navy} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{t('app.browsingAsGuest')}</Text>
              <Text style={styles.small}>{t('app.guestText')}</Text>
            </View>
          </View>
          <View style={styles.actions}>
            <Button small label={t('app.logIn')} onPress={() => router.push('/login')} style={{ flex: 1 }} />
            <Button small variant="ghost" label={t('app.createAccount')} onPress={() => router.push('/register')} style={{ flex: 1 }} />
          </View>
        </View>

        <Text style={styles.section}>{t('app.exploreTitle')}</Text>
        <Text style={styles.sectionSub}>{t('app.exploreSub')}</Text>
        <View style={styles.grid}>
          {EXPLORE.map((item) => (
            <Pressable key={item.title} onPress={() => open(item.to)} accessibilityRole="button" style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}>
              <View style={styles.squareIcon}>
                <Icon name={item.icon} size={20} color={colors.navy} />
              </View>
              <Text style={styles.tileTitle}>{t(item.title)}</Text>
              <Text style={styles.small} numberOfLines={2}>
                {t(item.text)}
              </Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  )
}

/* ── Dashboard ───────────────────────────────────────────────────────── */

/**
 * The logged-in person's own space, like the web dashboard: their profile, their numbers, their
 * learning, help from a health professional, the myth of the day and their groups.
 */
function Dashboard() {
  const { t, lang } = useLanguage()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user } = useAccount()
  const { courses } = useCourses(lang)
  const progress = useLearnProgress()
  const [referrals, setReferrals] = useState<ApiReferral[] | null>(null)
  const [spaces, setSpaces] = useState<ApiCommunitySpace[] | null>(null)
  const [asking, setAsking] = useState(false)
  const joined = communityStore.loadMember().joined

  useEffect(() => {
    api.referrals().then(setReferrals, () => setReferrals([]))
    api.communitySpaces().then(setSpaces, () => setSpaces([]))
  }, [])

  const name = user?.alias || user?.email?.split('@')[0] || ''
  const filled = user ? [user.alias, user.ageBand !== 'UNKNOWN', user.gender && user.gender !== 'PREFER_NOT_TO_SAY', user.district].filter(Boolean).length : 0
  const profilePercent = Math.round((filled / 4) * 100)

  const started = courses.filter((c) => doneIn(c, progress) > 0)
  const inProgress = started.filter((c) => nextStep(c, progress))
  const finished = started.length - inProgress.length
  const myGroups = (spaces ?? []).filter((s) => joined.includes(s.id))

  const openCourse = (c: Course) => {
    router.push({ pathname: '/learn/topic/[id]', params: { id: c.slug } })
    const step = nextStep(c, progress)
    if (step) router.push({ pathname: '/learn/[slug]', params: { slug: step.id } })
  }

  return (
    <View style={styles.screen}>
      <Backdrop />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]} showsVerticalScrollIndicator={false}>
        <TabHeader eyebrow={t(greetingKey())} title={name} />

        {/* Profile: shown until it is complete, so answers fit them. */}
        {profilePercent < 100 && (
          <Pressable onPress={() => router.push('/profile-edit')} accessibilityRole="button" style={[styles.card, { marginTop: 20 }]}>
            <View style={styles.row}>
              <View style={styles.bigInitial}>
                <Text style={styles.bigInitialText}>{name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{t('dash.completeTitle')}</Text>
                <Text style={styles.small}>{t('dash.completeText')}</Text>
              </View>
              <Text style={styles.percent}>{profilePercent}%</Text>
            </View>
            <View style={{ marginTop: 12 }}>
              <ProgressBar value={profilePercent} />
            </View>
          </Pressable>
        )}

        {/* My numbers */}
        <View style={[styles.stats, profilePercent === 100 && { marginTop: 20 }]}>
          <Stat icon="book" value={`${finished}/${started.length}`} label={t('dash.navLearning')} onPress={() => router.navigate('/learn')} />
          <Stat icon="users" value={String(joined.length)} label={t('dash.navGroups')} onPress={() => router.navigate('/community')} />
          <Stat icon="phone" value={referrals ? String(referrals.length) : '…'} label={t('dash.help')} onPress={() => setAsking(true)} />
        </View>

        {/* My learning */}
        <SectionHead title={t('dash.navLearning')} action={t('app.allCourses')} onAction={() => router.navigate('/learn')} />
        {inProgress.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
            {inProgress.map((c) => (
              <Pressable key={c.slug} onPress={() => openCourse(c)} accessibilityRole="button" style={styles.course}>
                <Image source={coverOf(c)} style={styles.courseCover} />
                <View style={{ padding: 12 }}>
                  <Text style={styles.courseTitle} numberOfLines={2}>
                    {pick(c.title, lang)}
                  </Text>
                  <View style={{ marginTop: 10 }}>
                    <ProgressBar value={percentOf(c, progress)} />
                  </View>
                  <Text style={styles.courseMeta}>{fill(t('app.percentDone'), { n: percentOf(c, progress) })}</Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <Empty icon="learn" text={t('app.noStarted')} action={t('app.exploreLearning')} onPress={() => router.navigate('/learn')} />
        )}

        {/* Talk to a health professional */}
        <SectionHead title={t('dash.help')} />
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.roundIcon}>
              <Icon name="phone" size={20} color={colors.navy} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{t('pro.title')}</Text>
              <Text style={styles.small}>{t('pro.text')}</Text>
            </View>
          </View>
          <Button small icon="send" label={t('pro.submit')} onPress={() => setAsking(true)} style={{ marginTop: 14 }} />
          {referrals === null ? (
            <ActivityIndicator style={{ marginTop: 14 }} color={colors.navy} />
          ) : (
            referrals.slice(0, 3).map((r) => (
              <View key={r.id} style={styles.listRow}>
                <Text style={[styles.listTitle, { flex: 1 }]} numberOfLines={1}>
                  {r.topic || t('pro.title')}
                </Text>
                <Text style={styles.badge}>{t(STATUS[r.status] ?? STATUS.PENDING)}</Text>
              </View>
            ))
          )}
        </View>

        {/* Myth of the day */}
        <MythToday />

        {/* My groups */}
        <SectionHead title={t('dash.navGroups')} action={t('app.seeAll')} onAction={() => router.navigate('/community')} />
        {myGroups.length ? (
          <View style={styles.card}>
            {myGroups.map((g, i) => (
              <Pressable key={g.id} onPress={() => router.push({ pathname: '/community/[id]', params: { id: g.id } })} style={[styles.listRow, i === 0 && styles.firstRow]}>
                <Icon name="users" size={18} color={colors.navy} />
                <Text style={[styles.listTitle, { flex: 1 }]} numberOfLines={1}>
                  {g.name}
                </Text>
                <Icon name="next" size={16} color={colors.faint} />
              </Pressable>
            ))}
          </View>
        ) : (
          <Empty icon="users" text={t('app.communityText')} action={t('app.communityTile')} onPress={() => router.navigate('/community')} />
        )}
      </ScrollView>

      <RequestSheet visible={asking} onClose={() => setAsking(false)} onSent={(r) => setReferrals((list) => [r, ...(list ?? [])])} />
    </View>
  )
}

function Stat({ icon, value, label, onPress }: { icon: IconName; value: string; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.stat}>
      <Icon name={icon} size={18} color={colors.navy} />
      <Text style={styles.statNumber}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  )
}

function SectionHead({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={10}>
          <Text style={styles.link}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

function Empty({ icon, text, action, onPress }: { icon: IconName; text: string; action: string; onPress: () => void }) {
  return (
    <View style={[styles.card, styles.row]}>
      <View style={styles.roundIcon}>
        <Icon name={icon} size={20} color={colors.navy} />
      </View>
      <Text style={[styles.small, { flex: 1 }]}>{text}</Text>
      <Pressable onPress={onPress} hitSlop={8}>
        <Text style={styles.link}>{action}</Text>
      </Pressable>
    </View>
  )
}

/** Today's myth: tap to see the truth. */
function MythToday() {
  const { t, lang } = useLanguage()
  const { myths } = useMyths(api, lang)
  const myth = localizeMyth(mythOfTheDay(undefined, myths), lang)
  const [open, setOpen] = useState(false)
  return (
    <View style={styles.myth}>
      <Text style={styles.heroEyebrow}>{t('dash.mythTitle')}</Text>
      <Text style={styles.mythClaim}>“{myth.claim}”</Text>
      {open ? (
        <>
          <Text style={styles.mythVerdict}>{t(`verdict.${myth.verdict}` as TKey)}</Text>
          <Text style={styles.heroText}>{myth.truth}</Text>
        </>
      ) : (
        <Button small variant="light" label={t('dash.showTruth')} onPress={() => setOpen(true)} style={{ marginTop: 14, alignSelf: 'flex-start' }} />
      )}
    </View>
  )
}

/** "Request a call back": a phone number or email, and what it is about (POST /professionals/referrals). */
function RequestSheet({ visible, onClose, onSent }: { visible: boolean; onClose: () => void; onSent: (r: ApiReferral) => void }) {
  const { t } = useLanguage()
  const insets = useSafeAreaInsets()
  const [contact, setContact] = useState('')
  const [topic, setTopic] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle')

  const submit = async () => {
    setState('busy')
    try {
      const created = await api.requestReferral({ contactMethod: contact.trim(), ...(topic.trim() ? { topic: topic.trim() } : {}) })
      onSent(created)
      setContact('')
      setTopic('')
      setState('sent')
    } catch {
      setState('error')
    }
  }
  const close = () => {
    setState('idle')
    onClose()
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.scrim} onPress={close} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
        <Text style={styles.sheetTitle}>{t('pro.title')}</Text>
        <Text style={[styles.small, { marginTop: 6 }]}>{t('pro.text')}</Text>
        {state === 'sent' ? (
          <>
            <View style={[styles.row, { marginTop: 20 }]}>
              <Icon name="checkCircle" size={22} color={colors.ok} />
              <Text style={[styles.cardTitle, { flex: 1 }]}>{t('pro.sent')}</Text>
            </View>
            <Button label={t('common.close')} onPress={close} style={{ marginTop: 20 }} />
          </>
        ) : (
          <>
            <Text style={styles.label}>{t('pro.contact')}</Text>
            <TextInput style={styles.input} value={contact} onChangeText={setContact} placeholder="+250 7XX XXX XXX" placeholderTextColor={colors.faint} keyboardType="email-address" autoCapitalize="none" />
            <Text style={styles.label}>{t('pro.topic')}</Text>
            <TextInput style={styles.input} value={topic} onChangeText={setTopic} placeholder={t('pro.topicPlaceholder')} placeholderTextColor={colors.faint} maxLength={120} />
            {state === 'error' && <Text style={styles.error}>{t('account.errorGeneric')}</Text>}
            <Button icon="send" label={t('pro.submit')} busy={state === 'busy'} disabled={!contact.trim()} onPress={() => void submit()} style={{ marginTop: 20 }} />
          </>
        )}
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  content: { paddingHorizontal: 20, paddingBottom: TAB_BAR_SPACE },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  link: { fontFamily: fonts.semibold, fontSize: 13, color: colors.navy },
  card: { backgroundColor: colors.card, borderRadius: radius.md, padding: 16, ...shadow },
  cardTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  roundIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  squareIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  // Guest
  hero: { backgroundColor: colors.panel, borderRadius: radius.lg, padding: 22, marginTop: 20, ...shadow },
  heroEyebrow: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6, textTransform: 'uppercase', color: colors.onPanelMuted },
  heroTitle: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.5, color: colors.onPanel, marginTop: 12 },
  heroText: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21, color: colors.onPanelMuted, marginTop: 12 },
  guest: { marginTop: 18, backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, borderWidth: 1, borderColor: colors.line },
  section: { fontFamily: fonts.bold, fontSize: 21, letterSpacing: -0.3, color: colors.ink, marginTop: 28 },
  sectionSub: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.muted, marginTop: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 14 },
  tile: { width: '47%', flexGrow: 1, backgroundColor: colors.card, borderRadius: radius.md, padding: 16, ...shadow },
  tileTitle: { fontFamily: fonts.bold, fontSize: 15.5, color: colors.ink, marginTop: 14, marginBottom: 3 },
  // Dashboard
  bigInitial: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  bigInitialText: { fontFamily: fonts.bold, fontSize: 18, color: colors.onNavy },
  percent: { fontFamily: fonts.bold, fontSize: 15, color: colors.navy },
  stats: { flexDirection: 'row', gap: 8, marginTop: 12 },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: radius.sm, paddingVertical: 12, paddingHorizontal: 10, ...shadow },
  statNumber: { fontFamily: fonts.bold, fontSize: 20, letterSpacing: -0.4, color: colors.ink, marginTop: 8 },
  statLabel: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14, color: colors.muted, marginTop: 2 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 26, marginBottom: 10 },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink },
  rail: { gap: 12, paddingRight: 20 },
  course: { width: 200, backgroundColor: colors.card, borderRadius: radius.md, overflow: 'hidden', ...shadow },
  courseCover: { width: '100%', height: 96 },
  courseTitle: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.ink },
  courseMeta: { fontFamily: fonts.semibold, fontSize: 11.5, color: colors.navy, marginTop: 6 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.line, marginTop: 4 },
  firstRow: { borderTopWidth: 0, marginTop: 0, paddingTop: 0 },
  listTitle: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  badge: { fontFamily: fonts.semibold, fontSize: 11.5, color: colors.navy, backgroundColor: colors.tint, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, overflow: 'hidden' },
  myth: { backgroundColor: colors.panel, borderRadius: radius.lg, padding: 20, marginTop: 26, ...shadow },
  mythClaim: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, color: colors.onPanel, marginTop: 10 },
  mythVerdict: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.onPanel, marginTop: 14 },
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingHorizontal: 22, paddingTop: 24 },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink, marginTop: 18, marginBottom: 8 },
  input: { height: 50, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, paddingHorizontal: 14, fontFamily: fonts.regular, fontSize: 15, color: colors.ink },
  error: { fontFamily: fonts.medium, fontSize: 13, color: colors.danger, marginTop: 12 },
})
