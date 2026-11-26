import { useEffect, useRef, useState } from 'react'
import { Alert, Animated, Dimensions, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ChatThread } from '@intyoza/shared/chat/chatStore'
import type { TKey } from '@intyoza/shared/i18n/translations'
import { Icon, Wordmark, Text } from '../../components/ui'
import { useLanguage } from '../../i18n/context'
import { colors, fonts, radius } from '../../lib/theme'
import { useChat } from './ChatProvider'

const WIDTH = Math.min(340, Dimensions.get('window').width * 0.84)

/** Chats grouped by when they were last used. */
function groupThreads(threads: ChatThread[]) {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const today = start.getTime()
  const yesterday = today - 86400000
  const groups: { label: TKey; items: ChatThread[] }[] = [
    { label: 'app.today', items: [] },
    { label: 'app.yesterday', items: [] },
    { label: 'app.earlier', items: [] },
  ]
  for (const thread of threads) {
    const at = new Date(thread.updatedAt).getTime()
    groups[at >= today ? 0 : at >= yesterday ? 1 : 2].items.push(thread)
  }
  return groups.filter((g) => g.items.length)
}

/** The chat history, hidden at the side of the chat until the menu button opens it. */
export function ChatDrawer({ open, onClose, onHome }: { open: boolean; onClose: () => void; onHome: () => void }) {
  const { t } = useLanguage()
  const insets = useSafeAreaInsets()
  const { threads, active, selectChat, newChat, deleteChat } = useChat()
  const slide = useRef(new Animated.Value(0)).current
  const [visible, setVisible] = useState(open)

  useEffect(() => {
    if (open) setVisible(true)
    Animated.timing(slide, { toValue: open ? 1 : 0, duration: 220, useNativeDriver: true }).start(() => {
      if (!open) setVisible(false)
    })
  }, [open, slide])

  const pick = (id: string | null) => {
    if (id) selectChat(id)
    else newChat()
    onClose()
  }

  const confirmDelete = (thread: ChatThread) =>
    Alert.alert(t('app.deleteChat'), t('app.deleteChatConfirm'), [
      { text: t('app.cancel'), style: 'cancel' },
      { text: t('app.delete'), style: 'destructive', onPress: () => deleteChat(thread.id) },
    ])

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[styles.scrim, { opacity: slide }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={t('common.close')} />
      </Animated.View>
      <Animated.View
        style={[
          styles.drawer,
          { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 12 },
          { transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [-WIDTH, 0] }) }] },
        ]}
      >
        <View style={styles.head}>
          <Wordmark />
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={t('common.close')}>
            <Icon name="close" size={22} />
          </Pressable>
        </View>

        <Pressable onPress={() => pick(null)} style={({ pressed }) => [styles.newChat, pressed && { opacity: 0.9 }]}>
          <Icon name="compose" size={18} color={colors.onNavy} />
          <Text style={styles.newChatText}>{t('app.startChat')}</Text>
        </Pressable>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
          {threads.length === 0 && <Text style={styles.empty}>{t('app.noChats')}</Text>}
          {groupThreads(threads).map((group) => (
            <View key={group.label}>
              <Text style={styles.group}>{t(group.label)}</Text>
              {group.items.map((thread) => {
                const current = thread.id === active?.id
                return (
                  <Pressable
                    key={thread.id}
                    onPress={() => pick(thread.id)}
                    onLongPress={() => confirmDelete(thread)}
                    style={({ pressed }) => [styles.row, current && styles.rowOn, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={[styles.rowText, current && styles.rowTextOn]} numberOfLines={1}>
                      {thread.title}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          ))}
        </ScrollView>

        <Pressable onPress={onHome} style={styles.home}>
          <Icon name="home" size={19} color={colors.muted} />
          <Text style={styles.homeText}>{t('app.backHome')}</Text>
        </Pressable>
      </Animated.View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  drawer: { position: 'absolute', top: 0, bottom: 0, left: 0, width: WIDTH, backgroundColor: colors.card, paddingHorizontal: 14, borderTopRightRadius: radius.lg, borderBottomRightRadius: radius.lg },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 },
  newChat: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.navy, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 13, marginTop: 22, marginBottom: 8 },
  newChatText: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.onNavy },
  group: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.faint, marginTop: 18, marginBottom: 6, paddingHorizontal: 6 },
  row: { paddingHorizontal: 12, paddingVertical: 12, borderRadius: radius.sm },
  rowOn: { backgroundColor: colors.tint },
  rowText: { fontFamily: fonts.medium, fontSize: 14.5, color: colors.ink },
  rowTextOn: { fontFamily: fonts.semibold, color: colors.navy },
  empty: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.muted, marginTop: 18, paddingHorizontal: 6 },
  home: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.line },
  homeText: { fontFamily: fonts.medium, fontSize: 14.5, color: colors.muted },
})
