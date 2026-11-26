import { useLanguage } from '../i18n/context'
import { LANGS } from '@intyoza/shared/i18n/translations'

/** RW / EN / FR segmented switch. */
export function LanguageSwitch({ className = '' }: { className?: string }) {
  const { t, lang, setLang } = useLanguage()

  return (
    <div className={`lang-switch inline-flex items-center gap-0.5 ${className}`} role="group" aria-label={t('nav.language')}>
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          lang={l.code}
          aria-pressed={lang === l.code}
          aria-label={l.label}
          onClick={() => setLang(l.code)}
          className="h-9 min-w-9 rounded-md px-2 text-[0.8rem] font-semibold text-fg transition-colors hover:bg-brand-soft hover:text-brand aria-pressed:text-brand"
        >
          {l.short}
        </button>
      ))}
    </div>
  )
}
