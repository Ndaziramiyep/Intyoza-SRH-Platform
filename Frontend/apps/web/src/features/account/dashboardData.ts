import { useEffect, useRef, useState } from 'react'
import { apiLanguage } from '@intyoza/shared/api/client'
import type { Lang } from '@intyoza/shared/i18n/translations'
import { api } from '../../lib/api'

/** One thing loaded from the backend: null while loading, `failed` when the call did not work. */
export type Remote<T> = {
  data: T | null
  failed: boolean
  /** Loads it again (after a failure, or after something changed it on the server). */
  reload: () => void
  /** Changes the loaded copy in place, e.g. to add a request that was just sent. */
  set: (update: (current: T | null) => T) => void
}

/** Loads `load()` once per `key` (and again on reload). */
export function useRemote<T>(key: string, load: () => Promise<T>): Remote<T> {
  const [state, setState] = useState<{ key: string; data: T | null; failed: boolean }>({ key, data: null, failed: false })
  const [version, setVersion] = useState(0)
  const loadRef = useRef(load)

  useEffect(() => {
    loadRef.current = load
  })

  useEffect(() => {
    let active = true
    loadRef.current().then(
      (data) => active && setState({ key, data, failed: false }),
      () => active && setState({ key, data: null, failed: true }),
    )
    return () => {
      active = false
    }
  }, [key, version])

  // Until the new key has loaded, show it as loading rather than the old key's data.
  const current = state.key === key ? state : { data: null, failed: false }
  return {
    data: current.data,
    failed: current.failed,
    reload: () => {
      setState((s) => ({ ...s, failed: false }))
      setVersion((v) => v + 1)
    },
    set: (update) => setState((s) => ({ ...s, data: update(s.key === key ? s.data : null) })),
  }
}

/**
 * Everything the dashboard shows that belongs to the person or comes from the Intyoza team, all from
 * the backend: call-back requests, learning progress, myths they sent, and the published lessons and
 * myths in their language. Community groups load in useMyGroups; chats are kept on the device.
 */
export function useDashboardData(lang: Lang) {
  const language = apiLanguage(lang)
  return {
    referrals: useRemote('referrals', () => api.referrals()),
    progress: useRemote('progress', () => api.learningProgress()),
    submissions: useRemote('submissions', () => api.mythSubmissions()),
    categories: useRemote('categories', () => api.learningCategories()),
    articles: useRemote(`articles-${language}`, () => api.articles({ language })),
    myths: useRemote(`myths-${language}`, () => api.myths(language)),
  }
}

export type DashboardData = ReturnType<typeof useDashboardData>
