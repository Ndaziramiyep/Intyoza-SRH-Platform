import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { useChat as useSharedChat } from '@intyoza/shared/chat/useChat'
import { useLanguage } from '../../i18n/context'
import { api, chatStore } from '../../lib/api'
import { storage } from '../../lib/storage'
import { useAccount } from '../account/context'

type Chat = ReturnType<typeof useSharedChat>

const ChatContext = createContext<Chat | null>(null)

/**
 * Ask Intyoza chats on the phone, answered by the trained model (the offline guide when it can't
 * be reached). One chat state for the whole app, so the account screen can clear it too.
 */
export function ChatProvider({ children }: { children: ReactNode }) {
  const { lang } = useLanguage()
  const { user } = useAccount()
  const chat = useSharedChat({ chats: chatStore, preferences: storage, lang, api })
  const { setProfile } = chat

  // Age and sex from the account tailor the answers too.
  useEffect(() => {
    if (user) setProfile((p) => ({ ...p, ageBand: user.ageBand, ...(user.gender ? { gender: user.gender } : {}), aboutAnswered: true }))
  }, [user, setProfile])

  return <ChatContext.Provider value={chat}>{children}</ChatContext.Provider>
}

export function useChat() {
  const ctx = useContext(ChatContext)
  if (!ctx) throw new Error('useChat must be used inside <ChatProvider>')
  return ctx
}
