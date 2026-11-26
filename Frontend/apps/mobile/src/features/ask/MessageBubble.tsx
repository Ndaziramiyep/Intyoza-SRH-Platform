import { Pressable, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { ChatMessage } from '@intyoza/shared/chat/types'
import { RichText } from '../../components/RichText'
import { Icon, Text } from '../../components/ui'
import { useLanguage } from '../../i18n/context'
import { colors, fonts, radius, shadow } from '../../lib/theme'
import { UrgentCard } from './UrgentCard'

type Props = { message: ChatMessage; time?: string }

/** One message: the person's own in navy on the right, Intyoza's in white on the left. */
/** Suggested follow-up questions are not shown: people ask their own. */
export function MessageBubble({ message, time }: Props) {
  const { t } = useLanguage()
  const router = useRouter()

  if (message.role === 'user') {
    return (
      <View style={styles.mine}>
        <View style={styles.userBubble}>
          <Text style={styles.userText}>{message.text}</Text>
        </View>
        {time && <Text style={[styles.time, { textAlign: 'right' }]}>{time}</Text>}
      </View>
    )
  }

  const urgent = message.escalation?.level === 'urgent'
  const need = message.places ?? (message.escalation?.level === 'soon' ? message.escalation.need : undefined)
  const meta = [time, message.source === 'offline' ? t('app.offline') : null, message.sources?.[0]].filter(Boolean).join(' · ')

  return (
    <View style={styles.theirs}>
      <View style={styles.answer}>
        <RichText text={message.text} />
        {!urgent && need && (
          <Pressable onPress={() => router.navigate({ pathname: '/services', params: { need } })} style={styles.care} accessibilityRole="button">
            <Icon name="pin" size={14} color={colors.navy} />
            <Text style={styles.careText}>{t('app.clinicsNear')}</Text>
          </Pressable>
        )}
      </View>
      {meta ? <Text style={styles.time}>{meta}</Text> : null}

      {urgent && message.escalation && (
        <View style={{ marginTop: 10 }}>
          <UrgentCard escalation={message.escalation} />
        </View>
      )}

    </View>
  )
}

/** Three dots while Intyoza is answering. */
export function TypingBubble() {
  return (
    <View style={[styles.answer, styles.typing]}>
      {[1, 0.65, 0.35].map((o) => (
        <View key={o} style={[styles.typingDot, { opacity: o }]} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  mine: { alignSelf: 'flex-end', maxWidth: '82%' },
  userBubble: { backgroundColor: colors.navy, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 22, borderBottomRightRadius: 6 },
  userText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.onNavy },
  theirs: { alignSelf: 'flex-start', maxWidth: '90%' },
  answer: { backgroundColor: colors.card, padding: 16, borderRadius: 22, borderTopLeftRadius: 6, gap: 12, ...shadow },
  time: { fontFamily: fonts.medium, fontSize: 10.5, color: colors.faint, marginTop: 6, marginHorizontal: 4 },
  care: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: colors.tint, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill },
  careText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.navy },
  typing: { flexDirection: 'row', alignSelf: 'flex-start', gap: 5, paddingVertical: 16 },
  typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.navy },
})
