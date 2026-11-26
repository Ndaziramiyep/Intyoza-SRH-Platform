import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { formatDate } from '@intyoza/shared/format'
import { Backdrop, HeaderActions, Icon, LogoMark, Status, Text, TextInput } from '../components/ui'
import { useAccount } from '../features/account/context'
import { LoginNudge } from '../features/account/LoginGate'
import { ChatDrawer } from '../features/ask/ChatDrawer'
import { useChat } from '../features/ask/ChatProvider'
import { MessageBubble, TypingBubble } from '../features/ask/MessageBubble'
import { useVoiceInput } from '../features/ask/useVoiceInput'
import { useLanguage } from '../i18n/context'
import { storage } from '../lib/storage'
import { colors, fonts, radius, shadow, TAB_BAR_HEIGHT } from '../lib/theme'

const NUDGE_KEY = 'intyoza.nudge.chat'

/** When a message was written: its id starts with the time it was created. */
const sentAt = (id: string) => {
  const ms = Number(id.split('-')[0])
  return Number.isFinite(ms) && ms > 0 ? ms : undefined
}

/** True while the on-screen keyboard is open. */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true))
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  return open
}

/** A private conversation with Intyoza. `inTab`: shown as the Ask tab, above the tab bar. */
export default function ChatScreen({ inTab = false }: { inTab?: boolean }) {
  const keyboardOpen = useKeyboardOpen()
  const { t, lang } = useLanguage()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { fresh } = useLocalSearchParams<{ fresh?: string }>()
  const { messages, pending, busy, send, newChat, active } = useChat()
  const [text, setText] = useState('')
  const [drawer, setDrawer] = useState(false)
  const { loggedIn } = useAccount()
  const [nudgeClosed, setNudgeClosed] = useState(() => storage.get<boolean>(NUDGE_KEY) === true)
  // After a guest's first answer: logging in lets answers fit their age range.
  const showNudge = !loggedIn && !nudgeClosed && !pending && messages.some((m) => m.role === 'assistant')
  const list = useRef<FlatList>(null)

  // Opened from "new chat": start empty.
  useEffect(() => {
    if (fresh) newChat()
  }, [fresh, newChat])

  const ask = (message: string) => {
    if (!message.trim() || busy) return
    setText('')
    void send(message)
  }

  // A spoken question lands in the box, so it can be fixed before sending.
  const voice = useVoiceInput(loggedIn, useCallback((spoken: string) => setText((current) => (current.trim() ? `${current.trim()} ${spoken}` : spoken)), []))
  // Guests whose phone has no speech recognizer (or in Expo Go) log in to use Intyoza's own.
  const speak = () => (voice.available ? void voice.start() : router.push('/login'))
  const clock = `${Math.floor(voice.seconds / 60)}:${String(voice.seconds % 60).padStart(2, '0')}`

  const day = active ? formatDate(active.createdAt, lang, 'day') : t('app.today')
  const canSend = Boolean(text.trim()) && !busy

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Backdrop />
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <Pressable onPress={() => setDrawer(true)} hitSlop={12} accessibilityLabel={t('app.openChats')} style={styles.menu}>
          <Icon name="menu" size={22} />
        </Pressable>
        <LogoMark size={38} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>
            Intyoza
          </Text>
          <Status label={t('app.privateChat')} />
        </View>
        <Pressable onPress={newChat} hitSlop={12} accessibilityLabel={t('app.startChat')} style={styles.newButton}>
          <Icon name="compose" size={19} color={colors.navy} />
        </Pressable>
        {/* Language, light/dark and the profile circle, as on every screen. */}
        <HeaderActions compact />
      </View>

      <FlatList
        ref={list}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.messages}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        ListHeaderComponent={
          messages.length ? (
            <Text style={styles.day}>{day.toUpperCase()}</Text>
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>{t('app.chatEmptyTitle')}</Text>
              <Text style={styles.emptyText}>{t('app.chatEmptyText')}</Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const at = sentAt(item.id)
          return (
            <MessageBubble
              message={item}
              time={at ? formatDate(at, lang, 'time') : undefined}
            />
          )
        }}
        ListFooterComponent={
          pending ? (
            <TypingBubble />
          ) : showNudge ? (
            <LoginNudge
              title={t('app.nudgeChatTitle')}
              text={t('app.nudgeChatText')}
              onClose={() => {
                storage.set(NUDGE_KEY, true)
                setNudgeClosed(true)
              }}
            />
          ) : undefined
        }
      />

      {/* In the Ask tab the box sits above the tab bar; the bar hides while the keyboard is open. */}
      <View style={[styles.composerWrap, { paddingBottom: inTab && !keyboardOpen ? TAB_BAR_HEIGHT + Math.max(insets.bottom, 12) + 8 : Math.max(insets.bottom, 12) }]}>
        {voice.error && (
          <Pressable onPress={voice.clearError} style={styles.voiceError}>
            <Text style={styles.voiceErrorText}>{t(voice.error)}</Text>
            <Icon name="close" size={14} color={colors.danger} />
          </Pressable>
        )}
        {voice.phase === 'idle' ? (
          <View style={styles.composer}>
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={setText}
              placeholder={t('app.message')}
              placeholderTextColor={colors.faint}
              multiline
              maxLength={1000}
              autoFocus={Boolean(fresh)}
            />
            {text.trim() ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('ask.send')} onPress={() => ask(text)} disabled={!canSend} style={[styles.send, !canSend && { opacity: 0.35 }]}>
                <Icon name="arrowUp" size={20} color={colors.onNavy} strokeWidth={2.2} />
              </Pressable>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={t('app.voiceStart')} onPress={speak} disabled={busy} style={[styles.send, busy && { opacity: 0.35 }]}>
                <Icon name="mic" size={20} color={colors.onNavy} strokeWidth={2} />
              </Pressable>
            )}
          </View>
        ) : (
          <View style={[styles.composer, styles.voiceBar]}>
            {voice.phase === 'recording' ? (
              <>
                <Pressable onPress={() => void voice.cancel()} hitSlop={10} accessibilityLabel={t('app.cancel')}>
                  <Icon name="close" size={20} color={colors.muted} />
                </Pressable>
                <View style={styles.recDot} />
                <Text style={styles.voiceText}>
                  {t('app.listening')} {clock}
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel={t('app.stopRecording')} onPress={() => void voice.stop()} style={styles.send}>
                  <Icon name="check" size={20} color={colors.onNavy} strokeWidth={2.4} />
                </Pressable>
              </>
            ) : (
              <>
                <ActivityIndicator color={colors.navy} />
                <Text style={styles.voiceText}>{t('app.transcribing')}</Text>
              </>
            )}
          </View>
        )}
      </View>

      <ChatDrawer
        open={drawer}
        onClose={() => setDrawer(false)}
        onHome={() => {
          setDrawer(false)
          if (inTab) router.navigate('/')
          else if (router.canGoBack()) router.back()
          else router.replace('/')
        }}
      />
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingBottom: 12, backgroundColor: colors.chrome, borderBottomWidth: 1, borderBottomColor: colors.line },
  menu: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: fonts.bold, fontSize: 16, color: colors.ink, marginBottom: 2 },
  newButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  messages: { padding: 18, gap: 16, flexGrow: 1 },
  day: { textAlign: 'center', fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6, color: colors.faint },
  empty: { flex: 1, justifyContent: 'center', paddingVertical: 60, paddingHorizontal: 8 },
  emptyTitle: { fontFamily: fonts.light, fontSize: 30, letterSpacing: -0.6, color: colors.ink },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted, marginTop: 8 },
  composerWrap: { paddingHorizontal: 14, paddingTop: 8, backgroundColor: colors.chrome },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, backgroundColor: colors.card, borderRadius: radius.xl, paddingLeft: 18, paddingRight: 6, paddingVertical: 6, ...shadow },
  input: { flex: 1, minHeight: 40, maxHeight: 120, paddingVertical: 9, fontSize: 15, fontFamily: fonts.regular, color: colors.ink },
  send: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.navy },
  voiceBar: { alignItems: 'center', gap: 12, minHeight: 54 },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger },
  voiceText: { flex: 1, fontFamily: fonts.medium, fontSize: 14.5, color: colors.ink },
  voiceError: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center', backgroundColor: colors.dangerSoft, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7, marginBottom: 8 },
  voiceErrorText: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.danger },
})
