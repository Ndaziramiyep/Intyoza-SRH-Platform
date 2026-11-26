import { fill, type Lang, type TKey } from './i18n/translations'

// Browsers have no Kinyarwanda month or weekday names (Intl falls back to English), so they are here.
const RW_MONTHS = ['Mutarama', 'Gashyantare', 'Werurwe', 'Mata', 'Gicurasi', 'Kamena', 'Nyakanga', 'Kanama', 'Nzeri', 'Ukwakira', 'Ugushyingo', 'Ukuboza']
const RW_WEEKDAYS = ['Ku cyumweru', 'Kuwa mbere', 'Kuwa kabiri', 'Kuwa gatatu', 'Kuwa kane', 'Kuwa gatanu', 'Kuwa gatandatu']

/** day: "11 Nov" · date: "11 Nov 2026" · long: "11 November 2026" · month: "November 2026" · dateTime: "11 Nov 2026, 14:05" · time: "14:05" */
export type DateStyle = 'day' | 'date' | 'long' | 'month' | 'dateTime' | 'time'

const INTL: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  day: { day: 'numeric', month: 'short' },
  date: { day: 'numeric', month: 'short', year: 'numeric' },
  long: { day: 'numeric', month: 'long', year: 'numeric' },
  month: { month: 'long', year: 'numeric' },
  dateTime: { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' },
  time: { hour: '2-digit', minute: '2-digit' },
}

/** A date in the reader's language, Kinyarwanda included. */
export function formatDate(value: string | number | Date, lang: Lang, style: DateStyle = 'date'): string {
  const d = new Date(value)
  if (lang !== 'rw') return new Intl.DateTimeFormat(lang, INTL[style]).format(d)
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const month = RW_MONTHS[d.getMonth()]
  switch (style) {
    case 'day':
      return `${d.getDate()} ${month}`
    case 'month':
      return `${month} ${d.getFullYear()}`
    case 'dateTime':
      return `${d.getDate()} ${month} ${d.getFullYear()}, ${time}`
    case 'time':
      return time
    default:
      return `${d.getDate()} ${month} ${d.getFullYear()}`
  }
}

/** Weekday name (0 = Sunday) in the reader's language; short where the language has a short form. */
export function weekdayName(day: number, lang: Lang): string {
  if (lang === 'rw') return RW_WEEKDAYS[day]
  return new Intl.DateTimeFormat(lang, { weekday: 'short' }).format(new Date(2024, 0, 7 + day))
}

/** "5 min ago", "yesterday"… in the chosen language. */
export function timeAgo(iso: string, t: (key: TKey) => string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return t('time.justNow')
  if (mins < 60) return fill(t('time.minAgo'), { n: mins })
  const hours = Math.round(mins / 60)
  if (hours < 24) return fill(t('time.hoursAgo'), { n: hours })
  const days = Math.round(hours / 24)
  return days === 1 ? t('time.yesterday') : fill(t('time.daysAgo'), { n: days })
}
