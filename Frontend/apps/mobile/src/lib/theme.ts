import { Appearance, DevSettings } from 'react-native'
import { reloadAppAsync } from 'expo'
import { storage } from './storage'

// Intyoza mobile design: two brand colours, Deep Forest Green #174F46 (primary) and white (secondary).
// Every other colour is a lighter or darker shade of that green, or a neutral grey; red is kept only
// for errors and crisis. The token names (navy, coral…) are kept from the first design so no screen
// changes: `navy` is the brand green, `coral` the green accent.

export type ThemeChoice = 'system' | 'light' | 'dark'
const THEME_KEY = 'intyoza.theme'

/** Light, dark or the same as the phone (the default). */
export const themeChoice = (): ThemeChoice => storage.get<ThemeChoice>(THEME_KEY) ?? 'system'

/**
 * Styles are created once when the app starts, so a new choice reloads the app to apply it.
 * The phone's own setting is read at start too.
 */
export function setThemeChoice(choice: ThemeChoice) {
  storage.set(THEME_KEY, choice)
  // reloadAppAsync does nothing in Expo Go, so while developing the dev reload is used instead.
  if (__DEV__) DevSettings.reload()
  else void reloadAppAsync()
}

export const isDark = themeChoice() === 'dark' || (themeChoice() === 'system' && Appearance.getColorScheme() === 'dark')

const BRAND = '#174F46'

const light = {
  bg: '#f5f8f7',
  card: '#ffffff',
  ink: '#10241f',
  navy: BRAND,
  muted: '#5f6f6b',
  faint: '#93a19d',
  line: '#e2ebe8',
  tint: '#e6f0ed',
  plain: '#eef3f1',
  coral: BRAND,
  ok: BRAND,
  okSoft: '#e6f0ed',
  okInk: BRAND,
  danger: '#b3364a',
  dangerSoft: '#fbeaed',
  onNavy: '#ffffff',
  onNavyMuted: 'rgba(255,255,255,0.72)',
  onNavyLine: 'rgba(255,255,255,0.16)',
  onNavySoft: 'rgba(255,255,255,0.12)',
  scrim: 'rgba(7,30,26,0.38)',
  panel: BRAND,
  // Text and soft fills on a panel (white on the green panel; on the glass panel in dark mode too).
  onPanel: '#ffffff',
  onPanelMuted: 'rgba(255,255,255,0.72)',
  onPanelSoft: 'rgba(255,255,255,0.12)',
  paper: '#ffffff',
  paperInk: BRAND,
  // Main buttons: green with white text in light mode, white with green text in dark mode.
  button: BRAND,
  onButton: '#ffffff',
  // The page behind every screen, behind headers and the tab bar.
  screen: '#f5f8f7',
  chrome: '#f5f8f7',
  bar: '#ffffff',
}

const dark: typeof light = {
  // Dark mode: near black (no green), dark grey cards with a thin light border, white titles,
  // the light mint accent for labels and links, and white main buttons.
  bg: '#0a0a0a',
  screen: '#0a0a0a',
  chrome: 'transparent',
  card: '#161616',
  ink: '#ffffff',
  // The accent: active tabs, chips, links and green text. Dark green text sits on it (onNavy).
  navy: '#a9e0d2',
  // Secondary text and the faint text for hints; both stay readable on the cards (4.5:1 or more).
  muted: '#b8bdbb',
  faint: '#8c9290',
  line: 'rgba(255,255,255,0.12)',
  tint: '#222222',
  plain: '#1c1c1c',
  coral: '#a9e0d2',
  ok: '#a9e0d2',
  okSoft: '#222222',
  okInk: '#a9e0d2',
  danger: '#ff8a8a',
  dangerSoft: 'rgba(255,138,138,0.12)',
  onNavy: '#0a0a0a',
  onNavyMuted: 'rgba(10,10,10,0.72)',
  onNavyLine: 'rgba(10,10,10,0.16)',
  onNavySoft: 'rgba(10,10,10,0.12)',
  scrim: 'rgba(0,0,0,0.6)',
  // Panels are dark grey cards; white text and white buttons with green text on them.
  panel: '#161616',
  onPanel: '#ffffff',
  onPanelMuted: '#b8bdbb',
  onPanelSoft: 'rgba(255,255,255,0.10)',
  paper: '#ffffff',
  paperInk: BRAND,
  button: '#ffffff',
  onButton: BRAND,
  bar: '#121212',
}

export const colors = isDark ? dark : light

/** The Home shortcuts: all in the brand green on a light green tint (no extra colours). */
export const pastels = Array.from({ length: 4 }, () => ({ bg: isDark ? '#222222' : '#e6f0ed', ink: isDark ? '#a9e0d2' : BRAND }))

export const radius = { sm: 14, md: 20, lg: 24, xl: 30, pill: 999 }

// Plus Jakarta Sans, loaded in the root layout. Android picks a font file by name, not by
// fontWeight, so each weight is its own family.
export const fonts = {
  light: 'PlusJakartaSans_300Light',
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
}

/**
 * Soft card shadow (iOS) and elevation (Android). In dark mode a card is glass: a thin light border
 * instead, and no elevation (Android draws an elevation shadow through a see-through card).
 */
export const shadow = isDark
  ? { borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', elevation: 0 }
  : { shadowColor: '#0c2a24', shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 2 }

/** Height of the floating tab bar itself (without the space under it). */
export const TAB_BAR_HEIGHT = 68

/** Space to leave at the bottom of tab screens so content clears the floating tab bar. */
export const TAB_BAR_SPACE = 116
