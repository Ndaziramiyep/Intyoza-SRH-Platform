import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { Brand } from '../../components/Brand'
import { Icon } from '../../components/Icon'
import { useLanguage } from '../../i18n/context'
import { ThemeToggle } from '../../theme/ThemeToggle'
import { Divider, GoogleButton, LoginForm, RegisterForm } from './AuthForms'
import { useAuthNext } from './authNext'
import { useAccount } from './context'

export type AuthMode = 'login' | 'register'

/**
 * /login and /register: a focused auth card with a switch between the two
 * (each has its own address, so either can be linked to), and the form slides in.
 */
export function AuthPage({ mode }: { mode: AuthMode }) {
  const { t } = useLanguage()
  const { account } = useAccount()
  const { next, query } = useAuthNext()
  const [params] = useSearchParams()
  const registering = mode === 'register'

  if (account?.mode === 'account') return <Navigate to={next} replace />
  // Older links opened sign up with /login?mode=register.
  if (!registering && params.get('mode') === 'register') return <Navigate to={`/register${query}`} replace />

  return (
    <main className="auth-page flex min-h-svh flex-col px-[clamp(16px,4vw,56px)] py-5">
        <header className="flex items-center justify-between gap-3">
          <Brand monochrome />
          <div className="flex items-center gap-2">
            <ThemeToggle />
          </div>
        </header>

        <div className="my-auto grid w-full flex-1 place-items-center py-8">
          <section
            className={`auth-card w-full rounded-[28px] border border-line bg-surface px-[clamp(22px,4vw,42px)] py-[clamp(26px,3vw,38px)] ${registering ? 'max-w-[480px]' : 'max-w-[460px]'}`}
            aria-labelledby="auth-title"
          >
            {/* Log in | Sign up, with a highlight that slides between them. */}
            <nav aria-label={t('account.loginOrRegister')} className="relative mb-6 grid grid-cols-2 rounded-full bg-surface-2 p-1">
              <span
                className={`absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full bg-surface shadow-[0_2px_8px_-2px_color-mix(in_srgb,var(--ink)_25%,transparent)] transition-transform duration-300 ease-out ${registering ? 'translate-x-full' : ''}`}
                aria-hidden="true"
              />
              {(['login', 'register'] as const).map((m) => (
                <Link
                  key={m}
                  to={`/${m}${query}`}
                  replace
                  aria-current={mode === m ? 'page' : undefined}
                  className="relative z-10 rounded-full py-2.5 text-center text-[0.95rem] font-semibold text-muted no-underline transition-colors aria-[current=page]:text-fg"
                >
                  {m === 'login' ? t('account.loginSubmit') : t('auth.signUp')}
                </Link>
              ))}
            </nav>

            <div key={mode} className={registering ? 'slide-from-right' : 'slide-from-left'}>
              <h1 id="auth-title" className="m-0 font-display text-[clamp(1.6rem,3vw,2rem)] leading-tight font-bold tracking-tight">
                {registering ? t('auth.registerHeading') : t('auth.welcomeBack')}
              </h1>
              <p className="mt-1.5 mb-6 text-[1rem] text-muted">{registering ? t('auth.registerSub') : t('auth.loginSub')}</p>

              <GoogleButton />
              <div className="my-4">
                <Divider />
              </div>

              {registering ? <RegisterForm /> : <LoginForm />}
            </div>
          </section>

          <p className="mt-5 mb-0 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-center text-[0.88rem] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Icon name="shield" size={15} className="text-brand" /> {t('auth.footNote')}
            </span>
            <Link to="/" className="inline-flex items-center gap-1.5 font-semibold text-muted no-underline hover:text-brand">
              <Icon name="eyeOff" size={15} /> {t('account.anonInstead')}
            </Link>
          </p>
      </div>
    </main>
  )
}
