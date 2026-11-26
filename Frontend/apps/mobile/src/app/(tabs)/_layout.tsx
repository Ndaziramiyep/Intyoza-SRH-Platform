import { useEffect, useState } from 'react'
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Tabs } from 'expo-router/js-tabs'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { TKey } from '@intyoza/shared/i18n/translations'
import { Icon, type IconName, Text } from '../../components/ui'
import { useLanguage } from '../../i18n/context'
import { colors, fonts, isDark, radius, shadow, TAB_BAR_HEIGHT } from '../../lib/theme'

const TABS: Record<string, { label: TKey; icon: IconName }> = {
  index: { label: 'app.tabHome', icon: 'home' },
  learn: { label: 'app.tabLearn', icon: 'book' },
  services: { label: 'app.tabFindCare', icon: 'pin' },
  ask: { label: 'app.tabAsk', icon: 'chat' },
  profile: { label: 'app.tabProfile', icon: 'user' },
}

type BarProps = {
  state: { index: number; routes: { key: string; name: string }[] }
  navigateToTab: (routeKey: string) => void
}

/** Floating white tab bar with the active tab in navy. */
function TabBar({ state, navigateToTab }: BarProps) {
  const { t } = useLanguage()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  // Hidden while typing, so the bar never covers the chat box.
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setTyping(true))
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setTyping(false))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  if (typing) return null
  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 12) }]} pointerEvents="box-none">
      <View style={styles.bar}>
        {state.routes.map((route, i) => {
          const tab = TABS[route.name]
          if (!tab) return null
          const focused = state.index === i
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              // Ask starts a new chat in its tab; past chats are in the chat's side drawer.
              onPress={() => (route.name === 'ask' ? router.navigate({ pathname: '/ask', params: { fresh: String(Date.now()) } }) : navigateToTab(route.key))}
              style={styles.tab}
            >
              <Icon name={tab.icon} size={21} color={focused ? colors.navy : colors.faint} strokeWidth={focused ? 2.2 : 1.8} />
              <Text style={[styles.label, focused && styles.labelOn]} numberOfLines={1}>
                {t(tab.label)}
              </Text>
              <View style={[styles.dot, focused && styles.dotOn]} />
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...(props as unknown as BarProps)} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.screen } }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="learn" />
      <Tabs.Screen name="services" />
      <Tabs.Screen name="ask" />
      <Tabs.Screen name="profile" />
    </Tabs>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16 },
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.bar,
    borderRadius: radius.xl,
    height: TAB_BAR_HEIGHT,
    alignItems: 'center',
    paddingHorizontal: 6,
    ...shadow,
    ...(isDark ? {} : { shadowOpacity: 0.14, elevation: 10 }),
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, height: '100%' },
  label: { fontFamily: fonts.semibold, fontSize: 10.5, color: colors.faint },
  labelOn: { color: isDark ? colors.ink : colors.navy, fontFamily: fonts.bold },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: 'transparent' },
  dotOn: { backgroundColor: colors.coral },
})
