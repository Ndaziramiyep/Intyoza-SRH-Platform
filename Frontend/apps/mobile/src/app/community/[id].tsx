import { useState } from 'react'
import { ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { checkPost } from '@intyoza/shared/community/moderation'
import { localizedRules } from '@intyoza/shared/community/translations'
import type { Post, ReportReason } from '@intyoza/shared/community/types'
import { useLiveCommunity } from '@intyoza/shared/community/useLiveCommunity'
import { timeAgo } from '@intyoza/shared/format'
import { fill, type TKey } from '@intyoza/shared/i18n/translations'
import { Button } from '../../components/Button'
import { Backdrop, BackHeader, Card, Icon, NavyPanel, Txt, Text, TextInput } from '../../components/ui'
import { useLanguage } from '../../i18n/context'
import { api, communityStore } from '../../lib/api'
import { colors, fonts, radius, shadow } from '../../lib/theme'

const REASONS: { id: ReportReason; label: TKey }[] = [
  { id: 'someone-in-danger', label: 'report.danger' },
  { id: 'harassment', label: 'report.harassment' },
  { id: 'personal-info', label: 'report.personal' },
  { id: 'harmful-advice', label: 'report.harmful' },
  { id: 'spam', label: 'report.spam' },
  { id: 'other', label: 'report.other' },
]

/** A Safe Space group: agree to the rules to join, then talk. */
export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { t, lang } = useLanguage()
  const insets = useSafeAreaInsets()
  const live = useLiveCommunity(api, communityStore, lang, id)
  const group = live.communities.find((c) => c.id === id)
  const joined = Boolean(group && live.member.joined.includes(group.id))
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reporting, setReporting] = useState<string | null>(null)

  const send = async (anyway = false) => {
    const message = text.trim()
    if (!message) return
    const check = checkPost(message)
    if (check.blocked) return setError(t(check.blocked))
    if (check.warnings.length && !anyway) {
      return Alert.alert(t('community.mayInclude'), check.warnings.map((w) => t(w)).join(t('community.and')), [
        { text: t('app.cancel'), style: 'cancel' },
        { text: t('community.post'), onPress: () => void send(true) },
      ])
    }
    setError(null)
    setSending(true)
    const ok = await live.addPost(message)
    setSending(false)
    if (ok) setText('')
    else setError(t('app.sendError'))
  }

  const report = async (reason: ReportReason) => {
    if (!reporting) return
    const ok = await live.report(reporting, reason)
    setReporting(null)
    if (!ok) Alert.alert(t('app.sendError'))
  }

  if (live.status !== 'ready' || !group)
    return (
      <View style={styles.screen}>
      <Backdrop />
        <BackHeader />
        {live.status === 'loading' ? <ActivityIndicator style={{ marginTop: 60 }} color={colors.navy} /> : <Txt style={{ padding: 20 }}>{t(live.status === 'error' ? 'app.loadError' : 'app.notFound')}</Txt>}
      </View>
    )

  const hero = (
    <NavyPanel style={styles.hero}>
      <View style={styles.heroTop}>
        {group.imageUrl ? (
          <Image source={{ uri: group.imageUrl }} style={styles.heroImage} />
        ) : (
          <View style={styles.heroIcon}>
            <Icon name="users" size={24} color={colors.onPanel} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.groupName}>{group.name}</Text>
          {group.moderators ? (
            <View style={styles.modRow}>
              <Icon name="shield" size={13} color={colors.onPanelMuted} />
              <Text style={styles.modText} numberOfLines={1}>
                {fill(t('app.moderatedBy'), { name: group.moderators })}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </NavyPanel>
  )

  if (!joined)
    return (
      <View style={styles.screen}>
      <Backdrop />
        <BackHeader />
        <FlatList
          data={localizedRules(lang)}
          keyExtractor={(r) => r.title}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 30 }]}
          ListHeaderComponent={
            <View style={{ gap: 18 }}>
              {hero}
              <Txt variant="label">{t('app.rules')}</Txt>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.rule}>
              <Icon name="checkCircle" size={18} color={colors.ok} />
              <Text style={styles.ruleText}>{item.title}</Text>
            </View>
          )}
          ListFooterComponent={
            <View style={{ gap: 12, marginTop: 14 }}>
              {live.myName && <Text style={styles.appearAs}>{fill(t('app.youAppearAs'), { name: live.myName })}</Text>}
              <Button
                label={t('app.acceptJoin')}
                onPress={() => {
                  live.acceptRules()
                  live.join(group.id)
                }}
              />
            </View>
          }
        />
      </View>
    )

  const posts = live.posts.filter((p) => !live.member.reported.includes(p.id))

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <BackHeader
        right={
          <Pressable
            hitSlop={10}
            onPress={() =>
              Alert.alert(t('app.leave'), group.name, [
                { text: t('app.cancel'), style: 'cancel' },
                { text: t('app.leave'), style: 'destructive', onPress: () => live.leave(group.id) },
              ])
            }
          >
            <Icon name="more" size={22} />
          </Pressable>
        }
      />
      <FlatList
        data={posts}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={<View style={{ marginBottom: 4 }}>{hero}</View>}
        renderItem={({ item }) => <PostCard post={item} onReply={live.addReply} onReport={() => setReporting(item.id)} />}
        ListEmptyComponent={
          live.postsStatus === 'loading' ? (
            <ActivityIndicator style={{ marginTop: 30 }} color={colors.navy} />
          ) : (
            <Text style={styles.empty}>{t(live.postsStatus === 'error' ? 'app.loadError' : 'app.noPosts')}</Text>
          )
        }
      />
      <View style={[styles.composerWrap, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {error && <Text style={styles.error}>{error}</Text>}
        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={(v) => {
              setText(v)
              setError(null)
            }}
            placeholder={t('app.write')}
            placeholderTextColor={colors.faint}
            multiline
            maxLength={1000}
          />
          <Pressable onPress={() => send()} disabled={!text.trim() || sending} style={[styles.send, (!text.trim() || sending) && { opacity: 0.35 }]}>
            {sending ? <ActivityIndicator color={colors.onNavy} size="small" /> : <Icon name="arrowUp" size={20} color={colors.onNavy} strokeWidth={2.2} />}
          </Pressable>
        </View>
      </View>

      <Modal visible={reporting !== null} transparent animationType="slide" onRequestClose={() => setReporting(null)}>
        <Pressable style={styles.scrim} onPress={() => setReporting(null)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 18 }]}>
          <Text style={styles.sheetTitle}>{t('app.reportWhy')}</Text>
          {REASONS.map((r, i) => (
            <Pressable key={r.id} onPress={() => report(r.id)} style={[styles.reason, i < REASONS.length - 1 && styles.reasonLine]}>
              <Text style={styles.reasonText}>{t(r.label)}</Text>
              <Icon name="next" size={18} color={colors.faint} />
            </Pressable>
          ))}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  )
}

function PostCard({ post, onReply, onReport }: { post: Post; onReply: (postId: string, text: string) => Promise<boolean>; onReport: () => void }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)

  const sendReply = async () => {
    const message = reply.trim()
    if (!message || checkPost(message).blocked) return
    setBusy(true)
    if (await onReply(post.id, message)) setReply('')
    setBusy(false)
  }

  return (
    <Card style={styles.post}>
      <View style={styles.postTop}>
        <View style={[styles.avatar, post.isModerator && { backgroundColor: colors.navy }]}>
          <Text style={[styles.avatarText, post.isModerator && { color: colors.onNavy }]}>{post.author[0]}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.author} numberOfLines={1}>
            {post.author}
          </Text>
          <Text style={styles.time}>{timeAgo(post.createdAt, t)}</Text>
        </View>
        {!post.isMine && (
          <Pressable onPress={onReport} hitSlop={10}>
            <Icon name="flag" size={16} color={colors.faint} />
          </Pressable>
        )}
      </View>
      <Text style={styles.postText}>{post.text}</Text>
      <Pressable onPress={() => setOpen((o) => !o)} style={styles.replyToggle}>
        <Icon name="chat" size={15} color={colors.navy} />
        <Text style={styles.replyToggleText}>{post.replies.length ? fill(t('app.replies'), { n: post.replies.length }) : t('app.reply')}</Text>
      </Pressable>
      {open && (
        <View style={styles.replies}>
          {post.replies.map((r) => (
            <View key={r.id} style={styles.reply}>
              <Text style={styles.replyAuthor}>{r.author}</Text>
              <Text style={styles.replyText}>{r.text}</Text>
            </View>
          ))}
          <View style={styles.replyComposer}>
            <TextInput style={styles.replyInput} value={reply} onChangeText={setReply} placeholder={t('app.reply')} placeholderTextColor={colors.faint} multiline />
            <Pressable onPress={sendReply} disabled={!reply.trim() || busy} style={{ opacity: !reply.trim() || busy ? 0.35 : 1 }}>
              <Icon name="send" size={18} color={colors.navy} />
            </Pressable>
          </View>
        </View>
      )}
    </Card>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  list: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 20, gap: 12 },
  hero: { padding: 18 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroImage: { width: 56, height: 56, borderRadius: 18 },
  heroIcon: { width: 56, height: 56, borderRadius: 18, backgroundColor: colors.onPanelSoft, alignItems: 'center', justifyContent: 'center' },
  groupName: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 24, color: colors.onPanel },
  modRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  modText: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 12.5, color: colors.onPanelMuted },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 15, ...shadow },
  ruleText: { flex: 1, fontFamily: fonts.semibold, fontSize: 14.5, color: colors.ink },
  appearAs: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted, textAlign: 'center' },
  post: { padding: 16, gap: 10 },
  postTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bold, fontSize: 14, color: colors.navy },
  author: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
  time: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.faint, marginTop: 1 },
  postText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.ink },
  replyToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  replyToggleText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.navy },
  replies: { gap: 8, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10 },
  reply: { backgroundColor: colors.bg, borderRadius: radius.sm, padding: 10 },
  replyAuthor: { fontFamily: fonts.bold, fontSize: 12, color: colors.ink },
  replyText: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.ink, marginTop: 2 },
  replyComposer: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.bg, borderRadius: radius.pill, paddingHorizontal: 14 },
  replyInput: { flex: 1, minHeight: 40, fontFamily: fonts.regular, fontSize: 14, color: colors.ink },
  empty: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted, textAlign: 'center', marginTop: 24 },
  composerWrap: { paddingHorizontal: 14, paddingTop: 8, backgroundColor: colors.chrome },
  error: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.danger, marginBottom: 6, marginHorizontal: 6 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, backgroundColor: colors.card, borderRadius: radius.xl, paddingLeft: 18, paddingRight: 6, paddingVertical: 6, ...shadow },
  input: { flex: 1, minHeight: 40, maxHeight: 120, paddingVertical: 9, fontSize: 15, fontFamily: fonts.regular, color: colors.ink },
  send: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.navy },
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingHorizontal: 22, paddingTop: 22 },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 19, color: colors.ink, marginBottom: 6 },
  reason: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 15 },
  reasonLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  reasonText: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
})
