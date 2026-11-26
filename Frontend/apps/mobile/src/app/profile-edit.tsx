import { useMemo, useState, type ReactNode } from 'react'
import { Modal, Pressable, ScrollView, SectionList, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ApiError } from '@intyoza/shared/api/client'
import { AGE_OPTIONS, DISTRICTS_BY_PROVINCE, GENDER_OPTIONS, PROVINCES } from '@intyoza/shared/chat/about'
import type { AgeBand, Gender } from '@intyoza/shared/chat/types'
import { Button } from '../components/Button'
import { Backdrop, BackHeader, Icon, Text, TextInput } from '../components/ui'
import { useAccount } from '../features/account/context'
import { useLanguage } from '../i18n/context'
import { colors, fonts, isDark, radius, shadow } from '../lib/theme'

/**
 * Edit profile: nickname, age, sex and district (used to tailor answers and courses), then an
 * optional contact card with the real name, used only when the person asks a health worker to call.
 * Every field is optional. The phone number waits for the backend to store it.
 */
export default function ProfileEditScreen() {
  const { t } = useLanguage()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user, updateProfile } = useAccount()
  const [alias, setAlias] = useState(user?.alias ?? '')
  const [name, setName] = useState(user?.name ?? '')
  const [ageBand, setAgeBand] = useState<AgeBand>(user?.ageBand ?? 'UNKNOWN')
  const [gender, setGender] = useState<Gender | undefined>(user?.gender)
  const [district, setDistrict] = useState(user?.district ?? '')
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const initial = (alias || user?.email || '?')[0].toUpperCase()
  const summary = [AGE_OPTIONS.find((o) => o.value === ageBand)?.label, gender && gender !== 'PREFER_NOT_TO_SAY' ? t(GENDER_OPTIONS.find((o) => o.value === gender)!.label) : null, district]
    .filter(Boolean)
    .join(' · ')

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      // An empty name clears it; the other fields keep their value when left empty.
      await updateProfile({ ...(alias.trim() ? { alias: alias.trim() } : {}), name: name.trim(), ageBand, gender, ...(district ? { district } : {}) })
      router.back()
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? t('account.errorAliasTaken') : t('account.errorGeneric'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.screen}>
      <Backdrop />
      <BackHeader title={t('app.editProfile')} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 110 }]} keyboardShouldPersistTaps="handled">
        <View style={[styles.card, styles.summary]}>
          <View style={styles.initial}>
            <Text style={styles.initialText}>{initial}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.summaryName} numberOfLines={1}>
              {alias || user?.email?.split('@')[0] || '…'}
            </Text>
            <Text style={styles.summaryText} numberOfLines={1}>
              {summary || t('app.notSet')}
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('app.aboutYou')}</Text>

          <Field label={t('app.nickname')}>
            <TextInput style={styles.input} value={alias} onChangeText={setAlias} placeholder={t('app.nickname')} placeholderTextColor={colors.faint} maxLength={30} />
          </Field>

          <Field label={t('app.age')}>
            <View style={styles.segment}>
              {AGE_OPTIONS.map((o) => {
                const on = ageBand === o.value
                return (
                  <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setAgeBand(o.value)} style={[styles.segmentItem, on && styles.selected]}>
                    <Text style={[styles.segmentText, on && styles.selectedText]}>{o.label ?? '–'}</Text>
                  </Pressable>
                )
              })}
            </View>
          </Field>

          <Field label={t('app.sex')}>
            <View style={styles.grid}>
              {GENDER_OPTIONS.map((o) => {
                const on = gender === o.value
                return (
                  <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setGender(o.value)} style={[styles.gridItem, on && styles.selected]}>
                    <Text style={[styles.gridText, on && styles.selectedText]} numberOfLines={1}>
                      {t(o.label)}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          </Field>

          <Field label={t('app.district')}>
            <Pressable accessibilityRole="button" onPress={() => setPicking(true)} style={styles.select}>
              <Icon name="pin" size={18} color={colors.navy} />
              <Text style={[styles.selectText, !district && { color: colors.faint }]}>{district || t('app.chooseDistrict')}</Text>
              <Icon name="down" size={18} color={colors.muted} />
            </Pressable>
          </Field>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>{t('app.contactTitle')}</Text>
            <Text style={styles.optional}>{t('app.optional')}</Text>
          </View>

          <Field label={t('app.fullName')}>
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder={t('app.fullNameHint')} placeholderTextColor={colors.faint} maxLength={100} autoComplete="name" />
          </Field>

          {/* Shown now, saved once the backend stores phone numbers. */}
          <Field label={t('app.phone')}>
            <View style={[styles.phoneRow, { opacity: 0.55 }]}>
              <View style={styles.prefix}>
                <Text style={styles.prefixText}>+250</Text>
              </View>
              <TextInput style={[styles.input, { flex: 1 }]} editable={false} placeholder={t('app.comingSoon')} placeholderTextColor={colors.faint} />
            </View>
          </Field>

          <View style={styles.note}>
            <Icon name="lock" size={16} color={colors.navy} />
            <Text style={styles.noteText}>{t('app.contactNote')}</Text>
          </View>
        </View>

        {error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 14 }]}>
        <Button label={t('app.save')} busy={busy} onPress={save} />
      </View>

      <DistrictSheet open={picking} value={district} onClose={() => setPicking(false)} onPick={(d) => {
          setDistrict(d)
          setPicking(false)
        }} />
    </View>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 7 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  )
}

/** A bottom sheet with a search box and the districts grouped by province. */
function DistrictSheet({ open, value, onClose, onPick }: { open: boolean; value: string; onClose: () => void; onPick: (district: string) => void }) {
  const { t } = useLanguage()
  const insets = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const sections = useMemo(() => {
    const q = query.trim().toLowerCase()
    return PROVINCES.map((p) => ({ title: t(p.label), data: (DISTRICTS_BY_PROVINCE[p.value] ?? []).filter((d) => !q || d.toLowerCase().includes(q)) })).filter((s) => s.data.length)
  }, [query, t])

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel={t('common.close')} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 10 }]}>
        <View style={styles.handle} />
        <View style={styles.sheetHead}>
          <Text style={styles.sheetTitle}>{t('app.chooseDistrict')}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t('common.close')} style={styles.sheetClose}>
            <Icon name="close" size={16} />
          </Pressable>
        </View>
        <View style={styles.search}>
          <Icon name="search" size={18} color={colors.muted} />
          <TextInput style={styles.searchInput} value={query} onChangeText={setQuery} placeholder={t('app.searchDistrict')} placeholderTextColor={colors.faint} autoCorrect={false} />
        </View>
        <SectionList
          sections={sections}
          keyExtractor={(d) => d}
          keyboardShouldPersistTaps="handled"
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => <Text style={styles.province}>{section.title.toUpperCase()}</Text>}
          renderItem={({ item }) => {
            const on = item === value
            return (
              <Pressable onPress={() => onPick(item)} style={[styles.districtRow, on && styles.districtOn]}>
                <Text style={[styles.districtText, on && { fontFamily: fonts.bold }]}>{item}</Text>
                {on && <Icon name="check" size={18} color={colors.navy} strokeWidth={2.4} />}
              </Pressable>
            )
          }}
        />
      </View>
    </Modal>
  )
}

const field = isDark ? '#121212' : colors.bg

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  content: { paddingHorizontal: 20, paddingTop: 8, gap: 16 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 16, ...shadow },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  initial: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  initialText: { fontFamily: fonts.extrabold, fontSize: 22, color: colors.onNavy },
  summaryName: { fontFamily: fonts.extrabold, fontSize: 17, color: colors.ink },
  summaryText: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted, marginTop: 3 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.navy },
  optional: { fontFamily: fonts.bold, fontSize: 11, color: colors.navy, backgroundColor: colors.tint, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, overflow: 'hidden' },
  fieldLabel: { fontFamily: fonts.bold, fontSize: 13, color: colors.muted },
  input: { height: 48, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: field, fontFamily: fonts.regular, fontSize: 16, color: colors.ink },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: field },
  segmentItem: { flex: 1, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontFamily: fonts.bold, fontSize: 13, color: colors.muted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gridItem: { flexBasis: '48%', flexGrow: 1, height: 42, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: field, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  gridText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  selected: { backgroundColor: colors.button, borderColor: colors.button },
  selectedText: { color: colors.onButton, fontFamily: fonts.extrabold },
  select: { height: 48, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: field, flexDirection: 'row', alignItems: 'center', gap: 10 },
  selectText: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.ink },
  phoneRow: { flexDirection: 'row', gap: 8 },
  prefix: { height: 48, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: field, justifyContent: 'center' },
  prefixText: { fontFamily: fonts.bold, fontSize: 15, color: colors.muted },
  note: { flexDirection: 'row', gap: 10 },
  noteText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.muted },
  error: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.danger },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, backgroundColor: colors.screen },
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { height: '78%', backgroundColor: colors.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 10, borderTopWidth: isDark ? 1 : 0, borderColor: colors.line },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 12 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sheetTitle: { fontFamily: fonts.extrabold, fontSize: 19, color: colors.ink },
  sheetClose: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingHorizontal: 14, borderRadius: 23, borderWidth: 1, borderColor: colors.line, backgroundColor: field, marginBottom: 6 },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.ink },
  province: { fontFamily: fonts.bold, fontSize: 11.5, letterSpacing: 1.4, color: colors.navy, marginTop: 16, marginBottom: 4 },
  districtRow: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.line, paddingHorizontal: 4 },
  districtOn: { backgroundColor: colors.tint, borderRadius: 14, borderBottomWidth: 0, paddingHorizontal: 12 },
  districtText: { fontFamily: fonts.regular, fontSize: 16, color: colors.ink },
})
