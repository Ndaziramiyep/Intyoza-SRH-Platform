import { useCallback, useEffect, useRef, useState } from 'react'
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio'
import type { ExpoSpeechRecognitionModule as SpeechModule } from 'expo-speech-recognition'
import { ApiError } from '@intyoza/shared/api/client'
import type { TKey } from '@intyoza/shared/i18n/translations'
import { useLanguage } from '../../i18n/context'
import { api } from '../../lib/api'

const MAX_SECONDS = 60

// The phone's own speech recognizer, for guests (like the browser's on the web). Its native module
// is not in Expo Go, so it is loaded here and left out when missing; it works in an APK build.
const phoneSpeech: typeof SpeechModule | null = (() => {
  try {
    const { ExpoSpeechRecognitionModule } = require('expo-speech-recognition') as { ExpoSpeechRecognitionModule: typeof SpeechModule }
    return ExpoSpeechRecognitionModule.isRecognitionAvailable() ? ExpoSpeechRecognitionModule : null
  } catch {
    return null
  }
})()

/**
 * Speak a question. Logged in: recorded on the phone and turned into text by Intyoza's own speech
 * model through the backend (Kinyarwanda or English, from the app's language). Guests: the phone's
 * speech recognizer, when it has one. `available` is false when neither can be used.
 */
export function useVoiceInput(loggedIn: boolean, onText: (text: string) => void) {
  const { lang } = useLanguage()
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY)
  const recording = useAudioRecorderState(recorder, 500)
  const [phase, setPhase] = useState<'idle' | 'recording' | 'transcribing'>('idle')
  const [error, setError] = useState<TKey | null>(null)
  const [phoneSeconds, setPhoneSeconds] = useState(0)
  const usePhone = !loggedIn && phoneSpeech !== null
  const seconds = usePhone ? phoneSeconds : Math.floor((recording.durationMillis ?? 0) / 1000)
  const onTextRef = useRef(onText)
  onTextRef.current = onText

  // Results from the phone's recognizer arrive as events.
  useEffect(() => {
    if (!phoneSpeech) return
    const subs = [
      phoneSpeech.addListener('result', (e) => {
        const text = e.results[0]?.transcript?.trim()
        if (e.isFinal && text) onTextRef.current(text)
      }),
      phoneSpeech.addListener('error', (e) => {
        setError(e.error === 'not-allowed' ? 'app.micDenied' : 'app.voiceError')
      }),
      phoneSpeech.addListener('end', () => setPhase('idle')),
    ]
    return () => subs.forEach((s) => s.remove())
  }, [])

  // A clock for the phone's recognizer, which has no recording time of its own.
  useEffect(() => {
    if (!usePhone || phase !== 'recording') return setPhoneSeconds(0)
    const timer = setInterval(() => setPhoneSeconds((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [usePhone, phase])

  const start = useCallback(async () => {
    setError(null)
    try {
      if (usePhone && phoneSpeech) {
        const { granted } = await phoneSpeech.requestPermissionsAsync()
        if (!granted) return setError('app.micDenied')
        phoneSpeech.start({ lang: lang === 'rw' ? 'rw-RW' : 'en-US', interimResults: false, continuous: true })
        setPhase('recording')
        return
      }
      const { granted } = await requestRecordingPermissionsAsync()
      if (!granted) return setError('app.micDenied')
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })
      await recorder.prepareToRecordAsync()
      recorder.record()
      setPhase('recording')
    } catch {
      setError('app.voiceError')
    }
  }, [usePhone, lang, recorder])

  const stop = useCallback(async () => {
    setPhase('transcribing')
    if (usePhone && phoneSpeech) {
      // The final text comes in the 'result' event, then 'end' sets the phase back.
      phoneSpeech.stop()
      return
    }
    try {
      await recorder.stop()
      await setAudioModeAsync({ allowsRecording: false })
      if (!recorder.uri) throw new Error('no recording')
      const audio = await (await fetch(recorder.uri)).blob()
      const { text } = await api.transcribe(audio, lang === 'rw' ? 'rw' : 'en')
      if (text) onTextRef.current(text)
      else setError('app.voiceError')
    } catch (err) {
      setError(err instanceof ApiError && err.status === 503 ? 'app.voiceUnavailable' : 'app.voiceError')
    } finally {
      setPhase('idle')
    }
  }, [usePhone, recorder, lang])

  const cancel = useCallback(async () => {
    setPhase('idle')
    try {
      if (usePhone && phoneSpeech) return phoneSpeech.abort()
      await recorder.stop()
      await setAudioModeAsync({ allowsRecording: false })
    } catch {
      /* already stopped */
    }
  }, [usePhone, recorder])

  // Recordings stop after a minute and are sent.
  useEffect(() => {
    if (phase === 'recording' && seconds >= MAX_SECONDS) void stop()
  }, [phase, seconds, stop])

  return { available: loggedIn || phoneSpeech !== null, phase, seconds, error, clearError: () => setError(null), start, stop, cancel }
}
