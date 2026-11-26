import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useLiveCommunity } from '@intyoza/shared/community/useLiveCommunity'
import { fill, type TKey } from '@intyoza/shared/i18n/translations'
import { Button } from '../../components/Button'
import { Backdrop, BackHeader, Card, Icon, IconBadge, Tag, Title, Txt, type IconName, Text } from '../../components/ui'
import { useAccount } from '../../features/account/context'
import { LoginGate } from '../../features/account/LoginGate'
import { useLanguage } from '../../i18n/context'
import { api, communityStore } from '../../lib/api'
import { colors, fonts, radius } from '../../lib/theme'

const PROMISES: { icon: IconName; label: TKey }[] = [
  { icon: 'eyeOff', label: 'app.promiseAnon' },
  { icon: 'shield', label: 'app.promiseMod' },
  { icon: 'lock', label: 'app.promiseSafe' },
]

/** Safe Space: moderated, anonymous peer groups. Opened from Home's Explore Intyoza list. */
export default function CommunityScreen() {
  const { t } = useLanguage()
  const { loggedIn } = useAccount()

  return (
    <View style={styles.screen}>
      <Backdrop />
      <BackHeader />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Txt variant="eyebrow">{t('nav.community')}</Txt>
        <View style={{ marginTop: 8 }}>
          <Title a={t('app.safeTitleA')} bold={t('app.safeTitleBold')} />
        </View>
        <View style={styles.promises}>
          {PROMISES.map((p) => (
            <View key={p.label} style={styles.promise}>
              <Icon name={p.icon} size={15} color={colors.navy} />
              <Text style={styles.promiseText}>{t(p.label)}</Text>
            </View>
          ))}
        </View>
        {loggedIn ? (
          <Groups />
        ) : (
          <View style={{ marginTop: 22 }}>
            <LoginGate icon="users" title={t('app.loginSafe')} text={t('app.loginSafeText')} />
          </View>
        )}
      </ScrollView>
    </View>
  )
}

function Groups() {
  const { t, lang } = useLanguage()
  const router = useRouter()
  const live = useLiveCommunity(api, communityStore, lang)

  if (live.status === 'loading') return <ActivityIndicator style={{ marginTop: 40 }} color={colors.navy} />
  if (live.status === 'error')
    return (
      <View style={{ marginTop: 24, gap: 14 }}>
        <Txt variant="small">{t('app.loadError')}</Txt>
        <Button label={t('app.retry')} onPress={live.retry} />
      </View>
    )

  const isJoined = (id: string) => live.member.joined.includes(id)
  const ordered = [...live.communities].sort((a, b) => Number(isJoined(b.id)) - Number(isJoined(a.id)))

  return (
    <View style={{ marginTop: 22, gap: 12 }}>
      {ordered.map((c) => (
        <Card key={c.id} style={styles.group} onPress={() => router.push({ pathname: '/community/[id]', params: { id: c.id } })}>
          {c.imageUrl ? <Image source={{ uri: c.imageUrl }} style={styles.image} /> : <IconBadge name="users" size={52} />}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.name} numberOfLines={2}>
              {c.name}
            </Text>
            {c.moderators ? (
              <Text style={styles.mod} numberOfLines={1}>
                {fill(t('app.moderatedBy'), { name: c.moderators })}
              </Text>
            ) : null}
            {isJoined(c.id) && (
              <View style={{ marginTop: 4 }}>
                <Tag tone="ok" label={t('app.joined')} />
              </View>
            )}
          </View>
          <Icon name="next" size={18} color={colors.faint} />
        </Card>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 40 },
  promises: { flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap' },
  promise: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 7 },
  promiseText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.navy },
  group: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  image: { width: 52, height: 52, borderRadius: 18 },
  name: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 21, color: colors.ink },
  mod: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted },
})
