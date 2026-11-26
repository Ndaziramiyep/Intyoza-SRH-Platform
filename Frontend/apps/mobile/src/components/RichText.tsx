import { StyleSheet, View } from 'react-native'
import { parseRichText } from '@intyoza/shared/richText'
import { colors, fonts } from '../lib/theme'
import { Text } from './ui'

/** Paragraphs, "## " headings and "•"/"1." lists from plain text, with **bold** spans. */
export function RichText({ text, color = colors.ink }: { text: string; color?: string }) {
  return (
    <View style={styles.wrap}>
      {parseRichText(text).map((block, i) => {
        if (block.type === 'heading') return <Text key={i} style={[styles.heading, { color }]}>{block.text}</Text>
        if (block.type === 'paragraph') return <Inline key={i} text={block.text} color={color} />
        return (
          <View key={i} style={styles.list}>
            {block.items.map((item, j) => (
              <View key={j} style={styles.item}>
                {block.ordered ? <Text style={[styles.text, styles.number]}>{j + 1}.</Text> : <View style={styles.bullet} />}
                <View style={styles.itemText}>
                  <Inline text={item} color={color} />
                </View>
              </View>
            ))}
          </View>
        )
      })}
    </View>
  )
}

function Inline({ text, color }: { text: string; color: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return (
    <Text style={[styles.text, { color }]}>
      {parts.map((part, i) =>
        part.startsWith('**') && part.endsWith('**') ? (
          <Text key={i} style={styles.bold}>{part.slice(2, -2)}</Text>
        ) : (
          part
        ),
      )}
    </Text>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  heading: { fontSize: 16, fontFamily: fonts.bold },
  text: { fontSize: 15, lineHeight: 23, fontFamily: fonts.regular },
  bold: { fontFamily: fonts.bold },
  list: { gap: 4 },
  item: { flexDirection: 'row', gap: 10 },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.coral, marginTop: 9 },
  number: { fontFamily: fonts.bold, color: colors.coral },
  itemText: { flex: 1 },
})
