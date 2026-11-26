import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native'
import { colors, fonts, radius } from '../lib/theme'
import { Icon, type IconName, Text } from './ui'

type Props = {
  label: string
  onPress: () => void
  /** primary: navy · ghost: white with a line · light: white, on navy · outlineLight: outline, on navy */
  variant?: 'primary' | 'ghost' | 'light' | 'outlineLight'
  icon?: IconName
  busy?: boolean
  disabled?: boolean
  small?: boolean
  style?: StyleProp<ViewStyle>
}

export function Button({ label, onPress, variant = 'primary', icon, busy, disabled, small, style }: Props) {
  const fg = { primary: colors.onButton, ghost: colors.navy, light: colors.paperInk, outlineLight: colors.onPanel }[variant]
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [styles.button, small && styles.small, styles[variant], (pressed || disabled) && { opacity: disabled ? 0.4 : 0.85 }, style]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon && <Icon name={icon} size={small ? 16 : 18} color={fg} strokeWidth={2} />}
      <Text style={[styles.label, small && styles.smallLabel, { color: fg }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 54, paddingHorizontal: 22, borderRadius: radius.pill },
  small: { minHeight: 42, paddingHorizontal: 16 },
  primary: { backgroundColor: colors.button },
  ghost: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  light: { backgroundColor: colors.paper },
  outlineLight: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)' },
  label: { fontSize: 15.5, fontFamily: fonts.bold },
  smallLabel: { fontSize: 13.5 },
})
