import { useMemo, useSyncExternalStore } from 'react'
import { createCommunityStore } from '@intyoza/shared/community/store'
import type { MemberState } from '@intyoza/shared/community/types'
import { storage } from '../storage'

const CHANGED = 'intyoza:community-member'
const base = createCommunityStore(storage)

/**
 * Community posts and membership, kept on this browser. Saving the member state tells the rest of
 * the page, so lists of joined groups (the dashboard sidebar) update as soon as someone joins.
 */
export const communityStore = {
  ...base,
  saveMember(member: MemberState) {
    base.saveMember(member)
    window.dispatchEvent(new Event(CHANGED))
  },
}

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGED, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(CHANGED, onChange)
    window.removeEventListener('storage', onChange)
  }
}
const snapshot = () => JSON.stringify(base.loadMember().joined)

/** Ids of the groups joined on this browser (the backend does not keep memberships yet). */
export function useJoinedGroups(): string[] {
  const json = useSyncExternalStore(subscribe, snapshot, () => '[]')
  return useMemo(() => JSON.parse(json) as string[], [json])
}
