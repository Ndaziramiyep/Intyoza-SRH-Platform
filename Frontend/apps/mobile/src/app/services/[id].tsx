import { useEffect, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { fill } from '@intyoza/shared/i18n/translations'
import { fetchFacility } from '@intyoza/shared/services/api'
import type { Facility } from '@intyoza/shared/services/types'
import { directionsUrl, distanceKm, formatDistance, formatHours, hoursKnown, isOpenNow, openStatus, serviceKey, typeKey } from '@intyoza/shared/services/utils'
import { Backdrop, BackHeader, Icon, IconBadge, Txt, type IconName, Text } from '../../components/ui'
import { costLabel, facilityIcon } from '../../features/services/FacilityCard'
import { useLocation } from '../../features/services/useFacilities'
import { useLanguage } from '../../i18n/context'
import { colors, fonts, radius, shadow } from '../../lib/theme'

/** One place: open or not, Call / Directions / Share, what it offers and when. */
export default function FacilityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { t, lang } = useLanguage()
  const insets = useSafeAreaInsets()
  const { coords } = useLocation()
  const [state, setState] = useState<{ facility?: Facility } | null>(null)

  useEffect(() => {
    let active = true
    fetchFacility(id).then((r) => {
      if (active) setState(r)
    })
    return () => {
      active = false
    }
  }, [id])

  const f = state?.facility
  if (!state || !f)
    return (
      <View style={styles.screen}>
      <Backdrop />
        <BackHeader />
        {!state ? <ActivityIndicator style={{ marginTop: 60 }} color={colors.navy} /> : <Txt style={{ padding: 20 }}>{t('app.notFound')}</Txt>}
      </View>
    )

  const open = f.open24h || isOpenNow(f)
  // The backend often repeats the sector or district in the address, so each part is shown once.
  const where = [...new Set([f.address, f.sector, f.district].map((x) => x?.trim()).filter(Boolean))].join(', ')
  const share = () => Share.share({ message: `${f.name}\n${where}${f.phone ? `\n${f.phone}` : ''}\n${directionsUrl(f)}` })

  return (
    <View style={styles.screen}>
      <Backdrop />
      <BackHeader />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 30 }]} showsVerticalScrollIndicator={false}>
        <View style={styles.head}>
          <IconBadge name={facilityIcon(f.type)} size={56} />
          <Text style={styles.name}>{f.name}</Text>
          <Text style={styles.type}>
            {[t(typeKey(f.type)), f.district].filter(Boolean).join(' · ')}
            {coords ? ` · ${fill(t('app.away'), { d: formatDistance(distanceKm(coords, f)) })}` : ''}
          </Text>
          <View style={styles.facts}>
            {hoursKnown(f) && (
              <View style={styles.fact}>
                <View style={[styles.dot, { backgroundColor: open ? colors.ok : colors.faint }]} />
                <Text style={[styles.factText, { color: open ? colors.okInk : colors.muted }]}>{openStatus(f, t)}</Text>
              </View>
            )}
            {f.youthFriendly && <Text style={styles.pill}>{t('app.youthFriendly')}</Text>}
          </View>
        </View>

        <View style={styles.actions}>
          {f.phone ? <Action icon="phone" label={t('app.call')} onPress={() => Linking.openURL(`tel:${f.phone}`)} primary /> : null}
          <Action icon="navigate" label={t('app.directions')} onPress={() => Linking.openURL(directionsUrl(f))} primary={!f.phone} />
          <Action icon="share" label={t('app.share')} onPress={share} />
        </View>

        <Text style={styles.section}>{t('app.services')}</Text>
        <View style={styles.card}>
          {f.services.map((s, i) => {
            const cost = costLabel(s.cost)
            return (
              <View key={s.id} style={[styles.row, i > 0 && styles.line]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{t(serviceKey(s.id))}</Text>
                  {s.likely && <Text style={styles.rowNote}>{t('app.callConfirm')}</Text>}
                </View>
                {cost && <Text style={[styles.pill, s.cost === 'free' && styles.pillOk]}>{t(cost)}</Text>}
              </View>
            )
          })}
        </View>

        <Text style={styles.section}>{t('app.hours')}</Text>
        <View style={styles.card}>
          {formatHours(f.hours, t, lang, f.open24h, f.hoursText).map((h, i) => (
            <View key={h} style={[styles.info, i > 0 && styles.line]}>
              <Icon name="clock" size={18} color={colors.navy} />
              <Text style={styles.infoText}>{h}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.section}>{t('app.address')}</Text>
        <View style={styles.card}>
          <Pressable onPress={() => Linking.openURL(directionsUrl(f))} style={styles.info}>
            <Icon name="pin" size={18} color={colors.navy} />
            <Text style={styles.infoText}>{where}</Text>
            <Icon name="next" size={18} color={colors.faint} />
          </Pressable>
          {f.phone ? (
            <Pressable onPress={() => Linking.openURL(`tel:${f.phone}`)} style={[styles.info, styles.line]}>
              <Icon name="phone" size={18} color={colors.navy} />
              <Text style={styles.infoText}>{f.phone}</Text>
              <Icon name="next" size={18} color={colors.faint} />
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </View>
  )
}

function Action({ icon, label, onPress, primary }: { icon: IconName; label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.action, pressed && { opacity: 0.85 }]} accessibilityRole="button">
      <View style={[styles.actionIcon, primary && styles.actionIconOn]}>
        <Icon name={icon} size={21} color={primary ? colors.onNavy : colors.navy} />
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  content: { paddingHorizontal: 20, paddingTop: 6 },
  head: { alignItems: 'flex-start' },
  name: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.5, color: colors.ink, marginTop: 16 },
  type: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.muted, marginTop: 4 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 14 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  factText: { fontFamily: fonts.semibold, fontSize: 13 },
  pill: { fontFamily: fonts.semibold, fontSize: 11.5, color: colors.navy, backgroundColor: colors.tint, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  pillOk: { color: colors.okInk, backgroundColor: colors.okSoft },
  actions: { flexDirection: 'row', gap: 10, marginTop: 22 },
  action: { flex: 1, alignItems: 'center', gap: 8, backgroundColor: colors.card, borderRadius: radius.md, paddingVertical: 14, ...shadow },
  actionIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  actionIconOn: { backgroundColor: colors.navy },
  actionLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  section: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6, textTransform: 'uppercase', color: colors.muted, marginTop: 26, marginBottom: 10, marginLeft: 4 },
  card: { backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: 16, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  line: { borderTopWidth: 1, borderTopColor: colors.line },
  rowTitle: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
  rowNote: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  infoText: { flex: 1, fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 20, color: colors.ink },
})
