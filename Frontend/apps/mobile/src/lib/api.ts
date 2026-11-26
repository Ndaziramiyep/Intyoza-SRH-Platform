import { createApi } from '@intyoza/shared/api/client'
import { setFacilitiesBaseUrl } from '@intyoza/shared/services/api'
import { createChatStore } from '@intyoza/shared/chat/chatStore'
import { createCommunityStore } from '@intyoza/shared/community/store'
import { storage } from './storage'

// The hosted backend unless EXPO_PUBLIC_API_URL says otherwise (e.g. a backend running on this computer).
export const API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://intyoza-backend.onrender.com'

const signedOutListeners = new Set<() => void>()

/** Called when the server stops accepting the login token. Returns the unsubscribe function. */
export function onSignedOut(listener: () => void) {
  signedOutListeners.add(listener)
  return () => {
    signedOutListeners.delete(listener)
  }
}

export const api = createApi({
  baseUrl: API_URL,
  storage,
  onSignedOut: () => signedOutListeners.forEach((listener) => listener()),
})

setFacilitiesBaseUrl(API_URL)

/** Ask Intyoza chats, kept on this phone only. */
export const chatStore = createChatStore(storage)

/** Safe Space membership and rules choice, kept on this phone (the backend has no membership yet). */
export const communityStore = createCommunityStore(storage)
