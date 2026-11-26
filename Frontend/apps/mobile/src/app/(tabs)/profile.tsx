import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AGE_OPTIONS } from '@intyoza/shared/chat/about'
import { formatDate } from '@intyoza/shared/format'
import { fill } from '@intyoza/shared/i18n/translations'
import { Button } from '../../components/Button'
import { Backdrop, Group, Icon, NavyPanel, Row, TabHeader, Txt, Text } from '../../components/ui'
import { useAccount } from '../../features/account/context'
import { useLanguage } from '../../i18n/context'
import { colors, fonts, radius, TAB_BAR_SPACE } from '../../lib/theme'

/** The Profile tab: the account and its details. Language and light/dark are in every screen's header. */
export default function ProfileScreen() {
  const { t, lang } = useLanguage()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user, loggedIn, logout } = useAccount()

  const name = user?.alias || user?.email?.split('@')[0] || ''
  const details = [AGE_OPTIONS.find((a) => a.value === user?.ageBand)?.label, user?.district].filter(Boolean).join(' · ')

  // Asks first, then goes back to Home as a guest, so the next person on this phone can log in.
  const confirmLogout = () =>
    Alert.alert(t('app.logout'), t('app.logoutConfirm'), [
      { text: t('app.cancel'), style: 'cancel' },
      {
        text: t('app.logout'),
        style: 'destructive',
        onPress: () => {
          logout()
          if (router.canDismiss()) router.dismissAll()
          router.navigate('/')
        },
      },
    ])

  return (
    <View style={styles.screen}>
      <Backdrop />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 14, paddingBottom: TAB_BAR_SPACE }]}>
        <View style={{ marginBottom: 18 }}>
          <TabHeader eyebrow="Intyoza" title={t('app.tabProfile')} avatar={false} />
        </View>
        <NavyPanel style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={styles.ring}>{name ? <Text style={styles.initial}>{name[0].toUpperCase()}</Text> : <Icon name="user" size={26} color={colors.onPanel} />}</View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {loggedIn ? name || '…' : t('app.guest')}
              </Text>
              <Text style={styles.details} numberOfLines={2}>
                {loggedIn
                  ? [details, user ? fill(t('app.since'), { date: formatDate(user.createdAt, lang, 'month') }) : ''].filter(Boolean).join(' · ')
                  : t('app.guestText')}
              </Text>
            </View>
          </View>
          {loggedIn ? (
            <Pressable onPress={() => router.push('/profile-edit')} style={styles.edit}>
              <Text style={styles.editText}>{t('app.editProfile')}</Text>
            </Pressable>
          ) : (
            <View style={styles.guestActions}>
              <Button small variant="light" label={t('app.logIn')} onPress={() => router.push('/login')} style={{ flex: 1 }} />
              <Button small variant="outlineLight" label={t('app.createAccount')} onPress={() => router.push('/register')} style={{ flex: 1 }} />
            </View>
          )}
        </NavyPanel>

        {loggedIn && (
          <>
            <Txt variant="label" style={styles.section}>
              {t('app.aboutYou')}
            </Txt>
            <Group>
              <Row last icon="user" label={t('app.aboutYou')} value={details || t('app.notSet')} onPress={() => router.push('/profile-edit')} />
            </Group>

            <Txt variant="label" style={styles.section}>
              {t('app.account')}
            </Txt>
            <Group>
              <Row last danger icon="logout" label={t('app.logout')} onPress={confirmLogout} />
            </Group>
          </>
        )}
      </ScrollView>

    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  content: { paddingHorizontal: 20 },
  hero: { padding: 22 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  ring: { width: 62, height: 62, borderRadius: 31, backgroundColor: colors.onPanelSoft, borderWidth: 2, borderColor: 'rgba(255,255,255,0.4)', alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.bold, fontSize: 24, color: colors.onPanel },
  name: { fontFamily: fonts.bold, fontSize: 20, color: colors.onPanel },
  details: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.onPanelMuted, marginTop: 4 },
  edit: { alignSelf: 'flex-start', marginTop: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)', borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9 },
  editText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.onPanel },
  guestActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  section: { marginTop: 26, marginBottom: 10, marginLeft: 4 },
})
