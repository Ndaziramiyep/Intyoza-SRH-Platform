import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiLanguage, type ApiUser, type ProfileUpdate } from '@intyoza/shared/api/client'
import { useLanguage } from '../../i18n/context'
import { api, onSignedOut } from '../../lib/api'
import { AccountContext, type RegisterInput } from './context'

/** Everyone can chat as a guest; logging in keeps chats on the account and tailors answers. */
export function AccountProvider({ children }: { children: ReactNode }) {
  const { lang } = useLanguage()
  const [loggedIn, setLoggedIn] = useState(api.hasSession)
  const [user, setUser] = useState<ApiUser | null>(null)

  const signedIn = useCallback((next: ApiUser) => {
    setUser(next)
    setLoggedIn(true)
  }, [])

  const signedOut = useCallback(() => {
    setUser(null)
    setLoggedIn(false)
  }, [])

  // Loads the profile once, which also checks that the saved login is still valid.
  useEffect(() => {
    if (api.hasSession()) api.me().then(signedIn, () => undefined)
  }, [signedIn])

  useEffect(() => onSignedOut(signedOut), [signedOut])

  const login = useCallback(async (email: string, password: string) => signedIn(await api.login(email, password)), [signedIn])

  const register = useCallback(
    async (input: RegisterInput) => {
      signedIn(
        await api.register({
          email: input.email,
          password: input.password,
          language: apiLanguage(lang),
          ...(input.ageBand && input.ageBand !== 'UNKNOWN' ? { ageBand: input.ageBand } : {}),
          ...(input.gender ? { gender: input.gender } : {}),
          ...(input.district ? { district: input.district } : {}),
        }),
      )
    },
    [lang, signedIn],
  )

  const updateProfile = useCallback(async (input: ProfileUpdate) => signedIn(await api.updateProfile(input)), [signedIn])

  const logout = useCallback(() => {
    api.signOut()
    signedOut()
  }, [signedOut])

  const value = useMemo(() => ({ user, loggedIn, login, register, updateProfile, logout }), [user, loggedIn, login, register, updateProfile, logout])

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>
}
