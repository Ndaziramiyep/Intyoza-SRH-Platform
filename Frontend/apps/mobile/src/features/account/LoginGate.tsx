import { Pressable, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Button } from '../../components/Button'
import { Icon, IconBadge, NavyPanel, Txt, type IconName, Text } from '../../components/ui'
import { useLanguage } from '../../i18n/context'
import { colors, fonts } from '../../lib/theme'

/** Shown in place of a feature that needs an account (Learning Hub, Safe Space). */
export function LoginGate({ icon, title, text, points }: { icon: IconName; title: string; text: string; points?: { icon: IconName; text: string }[] }) {
  const { t } = useLanguage()
  const router = useRouter()
  return (
    <View style={{ gap: 14 }}>
      <NavyPanel style={styles.panel}>
        <IconBadge name={icon} bg={colors.onPanelSoft} color={colors.onPanel} size={48} />
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.text}>{text}</Text>
        <View style={styles.actions}>
          <Button variant="light" label={t('app.logIn')} onPress={() => router.push('/login')} />
          <Button variant="outlineLight" label={t('app.createAccount')} onPress={() => router.push('/register')} />
        </View>
      </NavyPanel>
      {points?.map((p) => (
        <View key={p.text} style={styles.point}>
          <IconBadge name={p.icon} size={36} />
          <Txt variant="small" style={{ flex: 1, color: colors.ink }}>
            {p.text}
          </Txt>
        </View>
      ))}
    </View>
  )
}

/** A small card asking a guest to log in, with what they get. Can be closed. */
export function LoginNudge({ title, text, onClose }: { title: string; text: string; onClose?: () => void }) {
  const { t } = useLanguage()
  const router = useRouter()
  return (
    <View style={styles.nudge}>
      <View style={styles.nudgeTop}>
        <IconBadge name="user" size={38} />
        <View style={{ flex: 1 }}>
          <Text style={styles.nudgeTitle}>{title}</Text>
          <Text style={styles.nudgeText}>{text}</Text>
        </View>
        {onClose && (
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t('common.close')}>
            <Icon name="close" size={18} color={colors.faint} />
          </Pressable>
        )}
      </View>
      <View style={styles.nudgeActions}>
        <Button small label={t('app.logIn')} onPress={() => router.push('/login')} style={{ flex: 1 }} />
        <Button small variant="ghost" label={t('app.createAccount')} onPress={() => router.push('/register')} style={{ flex: 1 }} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  nudge: { backgroundColor: colors.card, borderRadius: 24, padding: 16, borderWidth: 1, borderColor: colors.line },
  nudgeTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nudgeTitle: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.ink },
  nudgeText: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.muted, marginTop: 2 },
  nudgeActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  panel: { padding: 22 },
  title: { fontFamily: fonts.bold, fontSize: 21, lineHeight: 27, color: colors.onPanel, marginTop: 16 },
  text: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.onPanelMuted, marginTop: 8 },
  actions: { gap: 10, marginTop: 20 },
  point: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 },
})
