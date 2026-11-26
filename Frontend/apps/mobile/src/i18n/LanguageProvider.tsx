import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { translate, type Lang, type TKey } from '@intyoza/shared/i18n/translations'
import { storage } from '../lib/storage'
import { LanguageContext } from './context'

const STORAGE_KEY = 'intyoza.lang'

/** Kinyarwanda first, like the web app: a saved choice wins. */
function initialLang(): Lang {
  const saved = storage.get<Lang>(STORAGE_KEY)
  return saved === 'en' || saved === 'rw' || saved === 'fr' ? saved : 'rw'
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang)

  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    storage.set(STORAGE_KEY, next)
  }, [])

  const value = useMemo(() => ({ lang, setLang, t: (key: TKey) => translate(lang, key) }), [lang, setLang])

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}
