import { Linking, Pressable, StyleSheet, View } from 'react-native'
import type { Escalation } from '@intyoza/shared/chat/types'
import { Icon, NavyPanel, Text } from '../../components/ui'
import { useLanguage } from '../../i18n/context'
import { colors, fonts, radius } from '../../lib/theme'

/** Urgent help right under the reply: numbers to call in one tap. */
export function UrgentCard({ escalation }: { escalation: Escalation }) {
  const { t } = useLanguage()
  return (
    <NavyPanel style={styles.card}>
      <Text style={styles.title} accessibilityRole="alert">
        {t('app.urgent')}
      </Text>
      {!escalation.reply && escalation.advice ? <Text style={styles.stepText}>{escalation.advice}</Text> : null}
      {escalation.steps?.map((s) => (
        <View key={s.title} style={styles.step}>
          <Text style={styles.stepTitle}>{s.title}</Text>
          <Text style={styles.stepText}>{s.text}</Text>
        </View>
      ))}
      {escalation.contacts && (
        <View style={styles.row}>
          {escalation.contacts.map((c) => (
            <Pressable key={c.number} onPress={() => Linking.openURL(`tel:${c.number}`)} style={styles.call} accessibilityRole="button">
              <Icon name="phone" size={15} color={colors.navy} strokeWidth={2.2} />
              <Text style={styles.callText}>{c.number}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </NavyPanel>
  )
}

const styles = StyleSheet.create({
  card: { gap: 12, padding: 18, borderRadius: radius.lg },
  title: { fontSize: 16, fontFamily: fonts.bold, color: colors.onPanel },
  step: { padding: 12, borderRadius: radius.sm, backgroundColor: colors.onPanelSoft },
  stepTitle: { fontSize: 14.5, fontFamily: fonts.bold, color: colors.onPanel },
  stepText: { fontSize: 13.5, lineHeight: 19, fontFamily: fonts.regular, color: colors.onPanelMuted, marginTop: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  call: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card, paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.pill },
  callText: { fontFamily: fonts.bold, fontSize: 15, color: colors.navy },
})
