import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useLocalSearchParams } from 'expo-router'
import type { ServiceNeed } from '@intyoza/shared/chat/types'
import { fill, type TKey } from '@intyoza/shared/i18n/translations'
import type { Facility, FacilityType } from '@intyoza/shared/services/types'
import { NEED_TO_SERVICES, bestCost, distanceKm, isOpenNow, isServiceNeed, typeKey } from '@intyoza/shared/services/utils'
import { Button } from '../../components/Button'
import { Chip } from '../../components/Chip'
import { Backdrop, Icon, TabHeader, type IconName, Text, TextInput } from '../../components/ui'
import { FacilityCard } from '../../features/services/FacilityCard'
import { useFacilities, useLocation } from '../../features/services/useFacilities'
import { useLanguage } from '../../i18n/context'
import { colors, fonts, radius, shadow, TAB_BAR_SPACE } from '../../lib/theme'

// What people come for, in the order young people ask for it most.
const CATEGORIES: { need: ServiceNeed; label: TKey; icon: IconName }[] = [
  { need: 'family-planning', label: 'app.catFamily', icon: 'calendarHeart' },
  { need: 'sti-hiv', label: 'app.catStiHiv', icon: 'testTube' },
  { need: 'counseling', label: 'app.catCounsel', icon: 'messages' },
  { need: 'maternal', label: 'app.catMaternal', icon: 'baby' },
  { need: 'gbv', label: 'app.catGbv', icon: 'shieldPlus' },
  { need: 'consultation', label: 'app.catNurse', icon: 'stethoscope' },
]

type Filters = { openNow: boolean; free: boolean; youth: boolean; types: FacilityType[]; districts: string[] }
type Sort = 'nearest' | 'open' | 'name'

const NO_FILTERS: Filters = { openNow: false, free: false, youth: false, types: [], districts: [] }
const TYPES: FacilityType[] = ['health-center', 'youth-corner', 'hospital', 'one-stop-centre', 'clinic']
const SORTS: { id: Sort; label: TKey }[] = [
  { id: 'nearest', label: 'app.sortNearest' },
  { id: 'open', label: 'app.sortOpen' },
  { id: 'name', label: 'app.sortName' },
]

const isOpen = (f: Facility) => Boolean(f.open24h) || isOpenNow(f)
const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item])

/** Find services: search, what you need, your location, then places with Call and Directions. */
export default function ServicesScreen() {
  const { t } = useLanguage()
  const { need } = useLocalSearchParams<{ need?: string }>()
  const { facilities, loading } = useFacilities()
  const { coords, status, locate } = useLocation()
  const [category, setCategory] = useState<ServiceNeed | null>(null)
  const insets = useSafeAreaInsets()
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [sort, setSort] = useState<Sort>('nearest')
  const [sheet, setSheet] = useState<{ filters: Filters; sort: Sort } | null>(null)
  const [query, setQuery] = useState('')

  // "Clinics near me" from a chat opens this tab with the need already chosen.
  useEffect(() => {
    if (isServiceNeed(need ?? null)) setCategory(need as ServiceNeed)
  }, [need])

  const services = category ? NEED_TO_SERVICES[category] : []

  const districts = useMemo(() => [...new Set(facilities.map((f) => f.district).filter(Boolean))].sort(), [facilities])

  const match = (f: Filters) => {
    const q = query.trim().toLowerCase()
    return facilities
      .filter((x) => !q || `${x.name} ${x.sector} ${x.district} ${x.address}`.toLowerCase().includes(q))
      .filter((x) => services.length === 0 || x.services.some((s) => services.includes(s.id)))
      .filter((x) => !f.openNow || isOpen(x))
      .filter((x) => !f.free || bestCost(x, services) === 'free')
      .filter((x) => !f.youth || x.youthFriendly)
      .filter((x) => f.types.length === 0 || f.types.includes(x.type))
      .filter((x) => f.districts.length === 0 || f.districts.includes(x.district))
  }

  const results = useMemo(() => {
    const rows = match(filters).map((facility) => ({ facility, distance: coords ? distanceKm(coords, facility) : undefined }))
    const byName = (a: (typeof rows)[number], b: (typeof rows)[number]) => a.facility.name.localeCompare(b.facility.name)
    const byDistance = (a: (typeof rows)[number], b: (typeof rows)[number]) => (a.distance ?? 0) - (b.distance ?? 0)
    if (sort === 'name') return rows.sort(byName)
    if (sort === 'open') return rows.sort((a, b) => Number(isOpen(b.facility)) - Number(isOpen(a.facility)) || byDistance(a, b))
    return rows.sort(coords ? byDistance : byName)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facilities, query, services, filters, sort, coords])

  const flip = (key: 'openNow' | 'free' | 'youth') => setFilters((x) => ({ ...x, [key]: !x[key] }))
  const activeCount = filters.types.length + filters.districts.length + Number(filters.openNow) + Number(filters.free) + Number(filters.youth)
  const draftCount = sheet ? match(sheet.filters).length : 0

  const header = (
    <View>
      <View style={[styles.pad, { paddingTop: insets.top + 12 }]}>
        <TabHeader eyebrow={t('app.tabFindCare')} title={`${t('app.careTitleA')} ${t('app.careTitleBold')}`} />

        {/* The green card: what this tab is for, and the nearest places first once location is on. */}
        <View style={styles.hero}>
          <Text style={styles.heroEyebrow}>{t('app.careHeroEyebrow')}</Text>
          <Text style={styles.heroTitle}>{t('app.careHeroTitle')}</Text>
          <View style={styles.heroLoc}>
            <Icon name="locate" size={16} color={colors.onPanelMuted} />
            <Text style={styles.heroText}>{coords ? t('app.locOnText') : status === 'denied' ? t('app.locDenied') : t('app.locOffText')}</Text>
          </View>
          {coords ? (
            <View style={styles.heroOn}>
              <Icon name="checkCircle" size={16} color={colors.onPanel} />
              <Text style={styles.heroOnText}>{t('app.nearYou')}</Text>
            </View>
          ) : (
            <Button variant="light" small icon="locate" busy={status === 'locating'} label={t('app.useLocation')} onPress={locate} style={{ marginTop: 16, alignSelf: 'flex-start' }} />
          )}
        </View>

        <View style={styles.search}>
          <Icon name="search" size={18} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder={t('app.search')}
            placeholderTextColor={colors.faint}
            returnKeyType="search"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel={t('common.close')}>
              <Icon name="close" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
          <Pressable onPress={() => setSheet({ filters, sort })} hitSlop={8} style={styles.filterButton} accessibilityLabel={t('app.filterSort')}>
            <Icon name="filter" size={18} color={colors.onNavy} />
            {activeCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{activeCount}</Text>
              </View>
            )}
          </Pressable>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cats}>
        {CATEGORIES.map((c) => {
          const on = category === c.need
          return (
            <Pressable key={c.need} onPress={() => setCategory(on ? null : c.need)} style={styles.cat} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <View style={[styles.catIcon, on && styles.catIconOn]}>
                <Icon name={c.icon} size={24} color={on ? colors.onNavy : colors.navy} />
              </View>
              <Text style={[styles.catLabel, on && styles.catLabelOn]} numberOfLines={2}>
                {t(c.label)}
              </Text>
            </Pressable>
          )
        })}
      </ScrollView>

      <View style={styles.pad}>
        <View style={styles.toggles}>
          <Toggle label={t('app.openNow')} on={filters.openNow} onPress={() => flip('openNow')} />
          <Toggle label={t('app.free')} on={filters.free} onPress={() => flip('free')} />
          <Toggle label={t('app.youthFriendly')} on={filters.youth} onPress={() => flip('youth')} />
        </View>

        <View style={styles.countRow}>
          {!loading && <Text style={styles.count}>{results.length === 1 ? t('app.onePlace') : fill(t('app.places'), { n: results.length })}</Text>}
          <Pressable onPress={() => setSheet({ filters, sort })} style={styles.sortButton} hitSlop={8}>
            <Text style={styles.sortText}>{t(SORTS.find((x) => x.id === sort)!.label)}</Text>
            <Icon name="down" size={16} color={colors.navy} />
          </Pressable>
        </View>
      </View>
    </View>
  )

  return (
    <View style={styles.screen}>
      <Backdrop />
      <FlatList
        data={results}
        keyExtractor={(r) => r.facility.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <View style={styles.pad}>
            <FacilityCard facility={item.facility} distance={item.distance} services={services} />
          </View>
        )}
        ListEmptyComponent={
          loading ? <ActivityIndicator style={{ marginTop: 40 }} color={colors.navy} /> : <Text style={styles.empty}>{t('app.noPlaces')}</Text>
        }
      />

      <Modal visible={sheet !== null} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <Pressable style={styles.scrim} onPress={() => setSheet(null)} />
        {sheet && (
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.handle} />
            <View style={styles.sheetTop}>
              <Text style={styles.sheetTitle}>{t('app.filterSort')}</Text>
              <Pressable onPress={() => setSheet({ filters: NO_FILTERS, sort: 'nearest' })} hitSlop={8}>
                <Text style={styles.reset}>{t('app.reset')}</Text>
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
              <Text style={styles.sheetLabel}>{t('app.sortBy')}</Text>
              {SORTS.map((x) => (
                <Pressable key={x.id} onPress={() => setSheet({ ...sheet, sort: x.id })} style={styles.sortRow}>
                  <Text style={[styles.sortRowText, sheet.sort === x.id && { fontFamily: fonts.bold }]}>{t(x.label)}</Text>
                  <View style={[styles.radio, sheet.sort === x.id && styles.radioOn]}>{sheet.sort === x.id && <View style={styles.radioDot} />}</View>
                </Pressable>
              ))}
              {sheet.sort === 'nearest' && !coords && <Text style={styles.hint}>{t('app.sortNeedsLocation')}</Text>}

              <Text style={styles.sheetLabel}>{t('app.showOnly')}</Text>
              <View style={styles.chips}>
                <Chip label={t('app.openNow')} selected={sheet.filters.openNow} onPress={() => setSheet({ ...sheet, filters: { ...sheet.filters, openNow: !sheet.filters.openNow } })} />
                <Chip label={t('app.free')} selected={sheet.filters.free} onPress={() => setSheet({ ...sheet, filters: { ...sheet.filters, free: !sheet.filters.free } })} />
                <Chip label={t('app.youthFriendly')} selected={sheet.filters.youth} onPress={() => setSheet({ ...sheet, filters: { ...sheet.filters, youth: !sheet.filters.youth } })} />
              </View>

              <Text style={styles.sheetLabel}>{t('app.placeType')}</Text>
              <View style={styles.chips}>
                {TYPES.map((type) => (
                  <Chip key={type} label={t(typeKey(type))} selected={sheet.filters.types.includes(type)} onPress={() => setSheet({ ...sheet, filters: { ...sheet.filters, types: toggle(sheet.filters.types, type) } })} />
                ))}
              </View>

              {districts.length > 1 && (
                <>
                  <Text style={styles.sheetLabel}>{t('app.district')}</Text>
                  <View style={styles.chips}>
                    {districts.map((d) => (
                      <Chip key={d} label={d} selected={sheet.filters.districts.includes(d)} onPress={() => setSheet({ ...sheet, filters: { ...sheet.filters, districts: toggle(sheet.filters.districts, d) } })} />
                    ))}
                  </View>
                </>
              )}
            </ScrollView>
            <Button
              style={{ marginTop: 18 }}
              label={draftCount === 1 ? t('app.showOne') : fill(t('app.showResults'), { n: draftCount })}
              disabled={draftCount === 0}
              onPress={() => {
                setFilters(sheet.filters)
                setSort(sheet.sort)
                if (sheet.sort === 'nearest' && !coords) void locate()
                setSheet(null)
              }}
            />
          </View>
        )}
      </Modal>
    </View>
  )
}

function Toggle({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.toggle, on && styles.toggleOn]} accessibilityRole="switch" accessibilityState={{ checked: on }}>
      {on && <Icon name="check" size={14} color={colors.onNavy} strokeWidth={2.4} />}
      <Text style={[styles.toggleText, on && { color: colors.onNavy }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  content: { paddingBottom: TAB_BAR_SPACE, gap: 12 },
  pad: { paddingHorizontal: 20 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18, backgroundColor: colors.card, borderRadius: radius.pill, paddingHorizontal: 18, borderWidth: 1, borderColor: colors.line },
  searchInput: { flex: 1, height: 50, fontSize: 15, fontFamily: fonts.regular, color: colors.ink },
  cats: { paddingHorizontal: 16, gap: 4, paddingTop: 20, paddingBottom: 4 },
  cat: { width: 78, alignItems: 'center', gap: 8 },
  catIcon: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  catIconOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  catLabel: { fontFamily: fonts.medium, fontSize: 11.5, lineHeight: 15, color: colors.ink, textAlign: 'center' },
  catLabelOn: { fontFamily: fonts.bold, color: colors.navy },
  hero: { backgroundColor: colors.panel, borderRadius: radius.lg, padding: 20, marginTop: 20, ...shadow },
  heroEyebrow: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6, textTransform: 'uppercase', color: colors.onPanelMuted },
  heroTitle: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.4, color: colors.onPanel, marginTop: 10 },
  heroLoc: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  heroText: { flex: 1, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.onPanelMuted },
  heroOn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 },
  heroOnText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.onPanel },
  toggles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  toggleOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  toggleText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  count: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.muted },
  sortButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sortText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.navy },
  filterButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  badge: { position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.onNavy, borderWidth: 1.5, borderColor: colors.navy, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  badgeText: { fontFamily: fonts.bold, fontSize: 10.5, color: colors.navy },
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingHorizontal: 22, paddingTop: 10 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 12 },
  sheetTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 20, color: colors.ink },
  reset: { fontFamily: fonts.semibold, fontSize: 14, color: colors.navy },
  sheetLabel: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6, textTransform: 'uppercase', color: colors.muted, marginTop: 22, marginBottom: 10 },
  sortRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  sortRowText: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.navy },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.navy },
  hint: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  empty: { fontFamily: fonts.regular, fontSize: 14, color: colors.muted, textAlign: 'center', marginTop: 30 },
})
