import { useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { fill } from '@intyoza/shared/i18n/translations'
import type { Verdict } from '@intyoza/shared/myths/data'
import { EMPTY_STATS, addRound, newRound, type GameStats } from '@intyoza/shared/myths/game'
import { localizeMyth } from '@intyoza/shared/myths/translations'
import { useMyths } from '@intyoza/shared/myths/useMyths'
import { Button } from '../components/Button'
import { Backdrop, BackHeader, Card, Icon, NavyPanel, ProgressBar, Tag, Title, Txt, Text } from '../components/ui'
import { useAccount } from '../features/account/context'
import { LoginNudge } from '../features/account/LoginGate'
import { useLanguage } from '../i18n/context'
import { api } from '../lib/api'
import { storage } from '../lib/storage'
import { colors, fonts } from '../lib/theme'

const STATS_KEY = 'intyoza.myths.game'
// Players choose only myth or fact; claims marked partly true are left out of rounds.
const VERDICTS: Verdict[] = ['myth', 'fact']

/** Myth Buster: say myth, fact or partly true, then see the truth. */
export default function MythsScreen() {
  const { t, lang } = useLanguage()
  const insets = useSafeAreaInsets()
  const { loggedIn } = useAccount()
  const { myths, published } = useMyths(api, lang)
  const [seed, setSeed] = useState(0)
  // Rounds use the myths admins publish (GET /myths): each is played twice, once as the belief (a myth)
  // and once as the fact that answers it. Offline, or before any is published, the built-in myths.
  const pool = useMemo(
    () =>
      published.length
        ? published.flatMap((m) => [m, { ...m, id: `${m.id}:fact`, claim: m.truth, verdict: 'fact' as const }])
        : myths.filter((m) => m.topic && VERDICTS.includes(m.verdict)).map((m) => localizeMyth(m, lang)),
    [published, myths, lang],
  )
  const round = useMemo(() => newRound(10, Math.random, pool), [pool, seed])
  const [i, setI] = useState(0)
  const [answer, setAnswer] = useState<Verdict | null>(null)
  const [right, setRight] = useState<string[]>([])
  const [stats, setStats] = useState<GameStats>(() => storage.get<GameStats>(STATS_KEY) ?? EMPTY_STATS)
  const finished = i >= round.length
  const myth = round[i]
  const correct = answer !== null && answer === myth?.verdict

  const choose = (v: Verdict) => {
    setAnswer(v)
    if (v === myth.verdict) setRight((r) => [...r, myth.id])
  }

  const next = () => {
    setAnswer(null)
    if (i + 1 >= round.length) {
      const updated = addRound(stats, right, right.length)
      storage.set(STATS_KEY, updated)
      setStats(updated)
    }
    setI(i + 1)
  }

  return (
    <View style={styles.screen}>
      <Backdrop />
      <BackHeader title={t('nav.myths')} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 30 }]}>
        <Title a={t('app.mythsTitleA')} bold={t('app.mythsTitleBold')} />

        {finished ? (
          <NavyPanel style={styles.done}>
            <Icon name="trophy" size={36} color={colors.onPanel} />
            <Text style={styles.doneTitle}>{t('app.roundDone')}</Text>
            <Text style={styles.doneScore}>{fill(t('app.score'), { n: right.length, total: round.length })}</Text>
            <Button
              variant="light"
              style={{ marginTop: 20, alignSelf: 'stretch' }}
              label={t('app.playAgain')}
              onPress={() => {
                setSeed((s) => s + 1)
                setI(0)
                setRight([])
              }}
            />
          </NavyPanel>
        ) : null}
        {finished && !loggedIn && <LoginNudge title={t('app.nudgeMythsTitle')} text={t('app.nudgeMythsText')} />}
        {finished ? null : myth ? (
          <>
            <View style={styles.progress}>
              <View style={{ flex: 1 }}>
                <ProgressBar value={(i / round.length) * 100} />
              </View>
              <Text style={styles.count}>
                {i + 1}/{round.length}
              </Text>
            </View>
            <NavyPanel style={styles.claimCard}>
              <Txt variant="eyebrow" style={{ color: colors.onPanelMuted }}>
                {t('app.mythsQuestion')}
              </Txt>
              <Text style={styles.claim}>“{myth.claim}”</Text>
            </NavyPanel>
            {!answer ? (
              <View style={{ gap: 10 }}>
                {VERDICTS.map((v) => (
                  <Button key={v} variant="ghost" label={t(`verdict.${v}`)} onPress={() => choose(v)} />
                ))}
              </View>
            ) : (
              <Card style={{ gap: 14 }}>
                <View style={styles.verdictRow}>
                  <Icon name={correct ? 'checkCircle' : 'close'} size={20} color={correct ? colors.ok : colors.danger} />
                  <Tag tone={correct ? 'ok' : 'plain'} label={t(`verdict.${myth.verdict}`)} />
                </View>
                <Text style={styles.truth}>{myth.truth}</Text>
                {myth.sources?.length ? <Text style={styles.sources}>{myth.sources.join(' · ')}</Text> : null}
                <Button label={t('app.nextMyth')} icon="arrowRight" onPress={next} />
              </Card>
            )}
          </>
        ) : null}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  content: { paddingHorizontal: 20, paddingTop: 8, gap: 16 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  count: { fontFamily: fonts.bold, fontSize: 12, color: colors.muted },
  claimCard: { paddingVertical: 30, minHeight: 210, justifyContent: 'center' },
  claim: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 30, color: colors.onPanel, marginTop: 12 },
  verdictRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  truth: { fontFamily: fonts.regular, fontSize: 15.5, lineHeight: 23, color: colors.ink },
  sources: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  done: { alignItems: 'center', paddingVertical: 34 },
  doneTitle: { fontFamily: fonts.bold, fontSize: 22, color: colors.onPanel, marginTop: 12 },
  doneScore: { fontFamily: fonts.light, fontSize: 18, color: colors.onPanelMuted, marginTop: 6 },
})
