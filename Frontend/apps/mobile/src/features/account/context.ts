import { createContext, useContext } from 'react'
import type { ApiUser, ProfileUpdate } from '@intyoza/shared/api/client'
import type { AgeBand, Gender } from '@intyoza/shared/chat/types'

/** The fields of POST /auth/register: email and password required, the rest optional. */
export type RegisterInput = { email: string; password: string; ageBand?: AgeBand; gender?: Gender; district?: string }

type AccountContextValue = {
  /** null for a guest, or while the saved login is being checked. */
  user: ApiUser | null
  loggedIn: boolean
  login: (email: string, password: string) => Promise<void>
  register: (input: RegisterInput) => Promise<void>
  /** Saves nickname, age, sex or district to the account. */
  updateProfile: (input: ProfileUpdate) => Promise<void>
  /** Forgets the login on this phone; the person continues as a guest. */
  logout: () => void
}

export const AccountContext = createContext<AccountContextValue | null>(null)

export function useAccount() {
  const ctx = useContext(AccountContext)
  if (!ctx) throw new Error('useAccount must be used inside <AccountProvider>')
  return ctx
}
