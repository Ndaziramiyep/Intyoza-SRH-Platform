import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Text as RNText, TextInput as RNTextInput, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  ArrowRight,
  Baby,
  Building2,
  CalendarHeart,
  Hospital,
  LocateFixed,
  MessagesSquare,
  Mic,
  Moon,
  Square,
  Sun,
  Share2,
  ShieldPlus,
  Stethoscope,
  TestTube,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock,
  Ellipsis,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Globe,
  GraduationCap,
  Headphones,
  ListChecks,
  Menu,
  Play,
  Trash2,
  House,
  Lightbulb,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Plus,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  SquarePen,
  Trophy,
  User,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react-native'
import Svg, { Circle, G, Path, Rect } from 'react-native-svg'
import { LANGS } from '@intyoza/shared/i18n/translations'
import { useAccount } from '../features/account/context'
import { useLanguage } from '../i18n/context'
import { LinearGradient } from 'expo-linear-gradient'
import { colors, fonts, isDark, radius, setThemeChoice, shadow } from '../lib/theme'

/**
 * Text follows the phone's font-size setting, but at most 1.1 times, so a large phone setting
 * does not make the app's text too big or break the layout. Use these instead of the react-native ones.
 */
export const MAX_FONT_SCALE = 1.1
export function Text(props: TextProps) {
  return <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} />
}
export function TextInput(props: TextInputProps) {
  return <RNTextInput maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} />
}

/** One thin-line icon set (Lucide) for the whole app. */
const ICONS = {
  home: House,
  chat: MessageCircle,
  pin: MapPin,
  book: BookOpen,
  myth: Lightbulb,
  users: Users,
  arrowUp: ArrowUp,
  arrowRight: ArrowRight,
  back: ChevronLeft,
  next: ChevronRight,
  down: ChevronDown,
  close: X,
  search: Search,
  filter: SlidersHorizontal,
  navigate: Navigation,
  phone: Phone,
  clock: Clock,
  plus: Plus,
  compose: SquarePen,
  check: Check,
  checkCircle: CircleCheck,
  shield: ShieldCheck,
  lock: Lock,
  eye: Eye,
  eyeOff: EyeOff,
  flag: Flag,
  send: Send,
  logout: LogOut,
  globe: Globe,
  user: User,
  trophy: Trophy,
  article: FileText,
  learn: GraduationCap,
  more: Ellipsis,
  baby: Baby,
  building: Building2,
  calendarHeart: CalendarHeart,
  hospital: Hospital,
  locate: LocateFixed,
  messages: MessagesSquare,
  mic: Mic,
  moon: Moon,
  stop: Square,
  sun: Sun,
  share: Share2,
  shieldPlus: ShieldPlus,
  stethoscope: Stethoscope,
  testTube: TestTube,
  menu: Menu,
  play: Play,
  audio: Headphones,
  quiz: ListChecks,
  trash: Trash2,
} satisfies Record<string, LucideIcon>

export type IconName = keyof typeof ICONS

export function Icon({ name, size = 20, color = colors.ink, strokeWidth = 1.8 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  const Glyph = ICONS[name]
  return <Glyph size={size} color={color} strokeWidth={strokeWidth} />
}

type Variant = 'display' | 'title' | 'h2' | 'body' | 'small' | 'eyebrow' | 'label'

const variants: Record<Variant, TextStyle> = {
  display: { fontFamily: fonts.light, fontSize: 36, lineHeight: 42, letterSpacing: -0.9, color: colors.ink },
  title: { fontFamily: fonts.light, fontSize: 30, lineHeight: 36, letterSpacing: -0.7, color: colors.ink },
  h2: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, letterSpacing: -0.2, color: colors.ink },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 23, color: colors.ink },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.muted },
  eyebrow: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.8, textTransform: 'uppercase', color: colors.coral },
  label: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6, textTransform: 'uppercase', color: colors.muted },
}

/** Text in one of the app's type styles. A bold word inside a light title: <Txt bold>…</Txt>. */
export function Txt({ variant = 'body', bold, style, ...props }: TextProps & { variant?: Variant; bold?: boolean }) {
  return <Text {...props} style={[variants[variant], bold && { fontFamily: fonts.bold }, style]} />
}

/** "Care near you": a light title with one bold word or phrase. */
export function Title({ a, bold, b, light, size = 'title' }: { a?: string; bold: string; b?: string; light?: boolean; size?: 'title' | 'display' }) {
  const color = light ? colors.onPanel : colors.ink
  return (
    <Txt variant={size} style={{ color }}>
      {a ? `${a} ` : ''}
      <Txt variant={size} bold style={{ color }}>
        {bold}
      </Txt>
      {b ? ` ${b}` : ''}
    </Txt>
  )
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, style, pressed && { opacity: 0.85 }]}>
      {children}
    </Pressable>
  )
}

/** A flat navy panel. */
export function NavyPanel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.navy, style]}>{children}</View>
}

/** A rounded square with an icon. */
export function IconBadge({ name, bg = colors.tint, color = colors.navy, size = 40 }: { name: IconName; bg?: string; color?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={size * 0.48} color={color} />
    </View>
  )
}

/** A small rounded label. */
export function Tag({ label, tone = 'tint' }: { label: string; tone?: 'tint' | 'ok' | 'plain' | 'onNavy' }) {
  const t = {
    tint: { bg: colors.tint, fg: colors.navy },
    ok: { bg: colors.okSoft, fg: colors.okInk },
    plain: { bg: colors.plain, fg: colors.muted },
    onNavy: { bg: colors.onPanelSoft, fg: colors.onPanel },
  }[tone]
  return (
    <View style={[styles.tag, { backgroundColor: t.bg }]}>
      <Text style={[styles.tagText, { color: t.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

/** Green dot and text, e.g. "Private chat" or "Open now". */
export function Status({ label, on = true, light }: { label: string; on?: boolean; light?: boolean }) {
  return (
    <View style={styles.status}>
      <View style={[styles.dot, { backgroundColor: on ? colors.ok : colors.faint }]} />
      <Text style={[styles.statusText, { color: light ? colors.onPanelMuted : on ? colors.okInk : colors.muted }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${Math.max(0, Math.min(100, value))}%` }]} />
    </View>
  )
}

/**
 * The IntyozaSRH mark: two people in a speech bubble with two leaves. In light mode a green tile with
 * the mark in white; in dark mode (or `inverted`) a white tile with the mark in green.
 */
export function LogoMark({ size = 36, inverted = isDark }: { size?: number; inverted?: boolean }) {
  const tile = inverted ? '#ffffff' : '#174F46'
  const mark = inverted ? '#174F46' : '#ffffff'
  const leaf = inverted ? '#7FCDB8' : '#A9E0D2'
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect width={100} height={100} rx={22} fill={tile} />
      <G transform="translate(50 50) scale(0.86) translate(-50 -56)">
        <Path d="M28.8 33.3 A27 27 0 0 0 39 72.9 L29 86 L49.5 77 A27 27 0 0 0 71.2 33.3 A24 24 0 1 1 28.8 33.3 Z" fill={mark} />
        <Circle cx={38} cy={27} r={7} fill={mark} />
        <Circle cx={62} cy={27} r={7} fill={mark} />
        <Path d="M48.6 66 C39 64.5 32 56.5 31 44 C42.5 44.5 49.5 52 48.6 66 Z" fill={leaf} />
        <Path d="M51.4 66 C61 64.5 68 56.5 69 44 C57.5 44.5 50.5 52 51.4 66 Z" fill={leaf} />
      </G>
    </Svg>
  )
}

/** The logo: the mark, "IntyozaSRH" and a small "PLATFORM" under it. */
export function Wordmark({ light, size = 19 }: { light?: boolean; size?: number }) {
  const ink = light ? colors.onPanel : colors.ink
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.5 }}>
      <LogoMark size={size * 2} inverted={light ? true : undefined} />
      <View>
        <Text style={{ fontFamily: fonts.extrabold, fontSize: size, letterSpacing: -0.4, color: ink }}>
          Intyoza<Text style={{ color: light ? colors.onPanelMuted : isDark ? colors.navy : '#2E8B76' }}>SRH</Text>
        </Text>
        <Text style={{ fontFamily: fonts.bold, fontSize: size * 0.47, letterSpacing: 2, color: light ? colors.onPanelMuted : colors.muted, marginTop: 1 }}>PLATFORM</Text>
      </View>
    </View>
  )
}

/**
 * RW / EN / FR in one small pill; the chosen language is filled. `compact`: one round button with the
 * current language that moves to the next one on each tap, for crowded headers (the chat).
 */
export function LanguageSwitch({ compact }: { compact?: boolean }) {
  const { lang, setLang, t } = useLanguage()
  if (compact) {
    const i = LANGS.findIndex((l) => l.code === lang)
    const next = LANGS[(i + 1) % LANGS.length]
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('app.language')}: ${LANGS[i]?.label ?? ''}`}
        onPress={() => setLang(next.code)}
        hitSlop={6}
        style={styles.iconRound}
      >
        <Text style={[styles.langText, styles.langTextOn]}>{LANGS[i]?.short ?? 'RW'}</Text>
      </Pressable>
    )
  }
  return (
    <View style={styles.langWrap} accessibilityRole="radiogroup" accessibilityLabel={t('app.language')}>
      {LANGS.map((l) => {
        const on = l.code === lang
        return (
          <Pressable
            key={l.code}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={l.label}
            onPress={() => setLang(l.code)}
            hitSlop={4}
            style={[styles.langItem, on && styles.langItemOn]}
          >
            <Text style={[styles.langText, on && styles.langTextOn]}>{l.short}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Moon in light mode, sun in dark mode. The app restarts to apply the colours. */
export function ThemeToggle() {
  const { t } = useLanguage()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isDark ? t('app.themeLight') : t('app.themeDark')}
      onPress={() => setThemeChoice(isDark ? 'light' : 'dark')}
      hitSlop={6}
      style={styles.iconRound}
    >
      <Icon name={isDark ? 'sun' : 'moon'} size={18} />
    </Pressable>
  )
}

/** The header's right side on every main screen: language, light/dark and the profile circle. */
export function HeaderActions({ avatar = true, compact }: { avatar?: boolean; compact?: boolean }) {
  return (
    <View style={styles.actions}>
      <LanguageSwitch compact={compact} />
      <ThemeToggle />
      {avatar && <Avatar size={38} />}
    </View>
  )
}

/** The person's initial in a green circle; opens the Profile tab. */
export function Avatar({ size = 38 }: { size?: number }) {
  const router = useRouter()
  const { user } = useAccount()
  const name = user?.alias || user?.email || ''
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Profile" onPress={() => router.navigate('/profile')}>
      {/* A guest gets an outline circle, so the header doesn't look logged in. */}
      <View style={[name ? styles.avatar : styles.avatarGuest, { width: size, height: size, borderRadius: size / 2 }]}>
        {name ? <Text style={{ fontFamily: fonts.bold, fontSize: size * 0.38, color: colors.onNavy }}>{name[0].toUpperCase()}</Text> : <Icon name="user" size={size * 0.45} color={colors.muted} />}
      </View>
    </Pressable>
  )
}

/**
 * Behind a screen's content in dark mode: near black with a faint light glow at the top.
 * Nothing in light mode. Put it first inside the screen's root view.
 */
export function Backdrop() {
  if (!isDark) return null
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.screen }]}>
      <LinearGradient colors={['rgba(255,255,255,0.06)', 'rgba(255,255,255,0)']} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 0.38 }} style={StyleSheet.absoluteFill} />
    </View>
  )
}

/**
 * Top of every tab: a small green eyebrow with language, light/dark and the profile circle on the
 * right (no circle on Profile itself), then a big title.
 */
export function TabHeader({ eyebrow, title, avatar = true }: { eyebrow: string; title: string; avatar?: boolean }) {
  return (
    <View>
      <View style={styles.tabHeader}>
        <Text style={[styles.tabEyebrow, { flex: 1 }]} numberOfLines={1}>
          {eyebrow}
        </Text>
        <HeaderActions avatar={avatar} />
      </View>
      <Text style={styles.tabTitle}>{title}</Text>
    </View>
  )
}

/** Top bar of pushed screens: back, optional title, optional right side. */
export function BackHeader({ title, right, icon = 'back' }: { title?: string; right?: ReactNode; icon?: 'back' | 'close' }) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} hitSlop={12} style={styles.round}>
        <Icon name={icon} size={20} />
      </Pressable>
      {title ? (
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
      ) : (
        <View />
      )}
      <View style={{ minWidth: 38, alignItems: 'flex-end' }}>{right ?? <Avatar size={36} />}</View>
    </View>
  )
}

/** A white list of rows, like iOS settings. */
export function Group({ children }: { children: ReactNode }) {
  return <View style={styles.group}>{children}</View>
}

export function Row({ icon, label, value, onPress, danger, last }: { icon: IconName; label: string; value?: string; onPress?: () => void; danger?: boolean; last?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.row, !last && styles.rowLine, pressed && { opacity: 0.7 }]}>
      <IconBadge name={icon} size={34} bg={danger ? colors.dangerSoft : colors.tint} color={danger ? colors.danger : colors.navy} />
      <Text style={[styles.rowLabel, danger && { color: colors.danger }]}>{label}</Text>
      {value !== undefined && (
        <Text style={styles.rowValue} numberOfLines={1}>
          {value}
        </Text>
      )}
      {onPress && !danger && <Icon name="next" size={17} color={colors.faint} />}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 18, ...shadow },
  navy: { backgroundColor: colors.panel, borderRadius: radius.xl, padding: 20 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, alignSelf: 'flex-start' },
  tagText: { fontFamily: fonts.semibold, fontSize: 11.5 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontFamily: fonts.semibold, fontSize: 12.5, flexShrink: 1 },
  track: { height: 5, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3, backgroundColor: colors.navy },
  avatar: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.navy, borderWidth: 2, borderColor: isDark ? 'rgba(255,255,255,0.25)' : colors.card },
  avatarGuest: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 8, backgroundColor: colors.chrome },
  tabHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  langWrap: { flexDirection: 'row', padding: 3, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  langItem: { paddingHorizontal: 8, height: 30, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  langItemOn: { backgroundColor: colors.tint },
  langText: { fontFamily: fonts.bold, fontSize: 11.5, color: colors.muted },
  langTextOn: { color: colors.navy },
  iconRound: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  tabEyebrow: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.6, textTransform: 'uppercase', color: colors.navy },
  tabTitle: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.6, color: colors.ink, marginTop: 6 },
  headerTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.ink, flex: 1, textAlign: 'center', marginHorizontal: 8 },
  round: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', ...shadow },
  group: { backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden', ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  rowLabel: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
  rowValue: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted, maxWidth: 150 },
})
