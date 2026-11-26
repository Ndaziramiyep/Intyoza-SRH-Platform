import { Pressable, StyleSheet } from 'react-native'
import { colors, fonts, radius } from '../lib/theme'
import { Text } from './ui'

/** A tappable choice. Selected chips turn navy. */
export function Chip({ label, onPress, selected, disabled }: { label: string; onPress: () => void; selected?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.chip, selected && styles.selected, (pressed || disabled) && { opacity: 0.7 }]}
    >
      <Text style={[styles.label, selected && styles.selectedLabel]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  chip: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  selected: { backgroundColor: colors.navy, borderColor: colors.navy },
  label: { fontSize: 13.5, color: colors.ink, fontFamily: fonts.semibold },
  selectedLabel: { color: colors.onNavy },
})
