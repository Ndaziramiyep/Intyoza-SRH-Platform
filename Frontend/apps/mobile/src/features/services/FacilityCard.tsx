import { Linking, Pressable, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import type { Facility, FacilityType, ServiceId } from '@intyoza/shared/services/types'
import { bestCost, directionsUrl, formatDistance, hoursKnown, isOpenNow, openStatus, typeKey } from '@intyoza/shared/services/utils'
import { Button } from '../../components/Button'
import { IconBadge, type IconName, Text } from '../../components/ui'
import { useLanguage } from '../../i18n/context'
import { colors, fonts, radius, shadow } from '../../lib/theme'

const TYPE_ICONS: Record<FacilityType, IconName> = {
  'health-center': 'stethoscope',
  hospital: 'hospital',
  'youth-corner': 'users',
  'one-stop-centre': 'shieldPlus',
  clinic: 'building',
}
export const facilityIcon = (type: FacilityType) => TYPE_ICONS[type] ?? 'stethoscope'

/** Short cost label for a service: free, low cost or paid. Nothing when the cost isn't known. */
export const costLabel = (cost: string) => ({ free: 'app.free', subsidized: 'app.lowCost', paid: 'app.paid' } as const)[cost as 'free']

/** One place in the list: what it is, how far, open or not, and Call / Directions. */
export function FacilityCard({ facility: f, distance, services }: { facility: Facility; distance?: number; services: ServiceId[] }) {
  const { t } = useLanguage()
  const router = useRouter()
  const open = f.open24h || isOpenNow(f)
  const free = bestCost(f, services) === 'free'
  const where = [t(typeKey(f.type)), f.sector || f.district].filter(Boolean).join(' · ')

  return (
    <Pressable onPress={() => router.push({ pathname: '/services/[id]', params: { id: f.id } })} style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}>
      <View style={styles.top}>
        <IconBadge name={facilityIcon(f.type)} size={48} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={2}>
            {f.name}
          </Text>
          <Text style={styles.where} numberOfLines={1}>
            {where}
          </Text>
        </View>
        {distance !== undefined && <Text style={styles.distance}>{formatDistance(distance)}</Text>}
      </View>

      <View style={styles.facts}>
        {hoursKnown(f) && (
          <View style={styles.fact}>
            <View style={[styles.dot, { backgroundColor: open ? colors.ok : colors.faint }]} />
            <Text style={[styles.factText, { color: open ? colors.okInk : colors.muted }]}>{openStatus(f, t)}</Text>
          </View>
        )}
        {free && <Text style={[styles.pill, styles.pillOk]}>{t('app.free')}</Text>}
        {f.youthFriendly && <Text style={styles.pill}>{t('app.youthFriendly')}</Text>}
      </View>

      <View style={styles.actions}>
        {f.phone ? <Button small variant="ghost" icon="phone" label={t('app.call')} onPress={() => Linking.openURL(`tel:${f.phone}`)} style={{ flex: 1 }} /> : null}
        <Button small icon="navigate" label={t('app.directions')} onPress={() => Linking.openURL(directionsUrl(f))} style={{ flex: 1 }} />
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, ...shadow },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 21, color: colors.ink },
  where: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, marginTop: 3 },
  distance: { fontFamily: fonts.bold, fontSize: 13, color: colors.navy, alignSelf: 'flex-start', marginTop: 2 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 14 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: 4 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  factText: { fontFamily: fonts.semibold, fontSize: 12.5 },
  pill: { fontFamily: fonts.semibold, fontSize: 11.5, color: colors.navy, backgroundColor: colors.tint, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  pillOk: { color: colors.okInk, backgroundColor: colors.okSoft },
  actions: { flexDirection: 'row', gap: 10, marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
})
