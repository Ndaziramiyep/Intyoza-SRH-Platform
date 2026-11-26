import { useCallback, useEffect, useState } from 'react'
import * as Location from 'expo-location'
import { fetchFacilities, type FacilitiesResult } from '@intyoza/shared/services/api'

/** Facilities from the backend (sample listings when it can't be reached). */
export function useFacilities() {
  const [result, setResult] = useState<FacilitiesResult | null>(null)

  const load = useCallback(() => {
    let active = true
    fetchFacilities().then((r) => {
      if (active) setResult(r)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(load, [load])

  return { facilities: result?.facilities ?? [], isSample: result?.isSample ?? false, loading: result === null, reload: load }
}

export type Coords = { lat: number; lng: number }

// The location is asked for once per app session and never leaves the phone: distances are worked
// out here, as on the web.
let lastCoords: Coords | null = null

/** The phone's approximate location, after the person taps "Use my location". */
export function useLocation() {
  const [coords, setCoords] = useState<Coords | null>(lastCoords)
  const [status, setStatus] = useState<'idle' | 'locating' | 'denied'>('idle')

  const locate = useCallback(async () => {
    setStatus('locating')
    try {
      const { granted } = await Location.requestForegroundPermissionsAsync()
      if (!granted) return setStatus('denied')
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
      lastCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude }
      setCoords(lastCoords)
      setStatus('idle')
    } catch {
      setStatus('denied')
    }
  }, [])

  return { coords, status, locate }
}
