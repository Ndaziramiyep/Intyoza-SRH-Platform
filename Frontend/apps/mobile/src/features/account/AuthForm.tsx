import { useState, type ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ApiError } from '@intyoza/shared/api/client'
import { AGE_OPTIONS, GENDER_OPTIONS } from '@intyoza/shared/chat/about'
import type { AgeBand, Gender } from '@intyoza/shared/chat/types'
import type { TKey } from '@intyoza/shared/i18n/translations'
import { Button } from '../../components/Button'
import { Chip } from '../../components/Chip'
import { Backdrop, Icon, Title, Txt, Wordmark, Text, TextInput } from '../../components/ui'
import { useLanguage } from '../../i18n/context'
import { colors, fonts, radius, shadow } from '../../lib/theme'
import { useAccount } from './context'

const errorKey = (err: unknown): TKey => {
  if (!(err instanceof ApiError)) return 'account.errorGeneric'
  if (err.status === 0) return 'account.errorNetwork'
  if (err.status === 401) return 'account.errorCredentials'
  if (err.status === 409) return 'account.errorEmailInUse'
  return 'account.errorGeneric'
}

/** The log-in and create-account screens. */
export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const { t } = useLanguage()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { login, register } = useAccount()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [ageBand, setAgeBand] = useState<AgeBand>('UNKNOWN')
  const [gender, setGender] = useState<Gender | undefined>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<TKey | null>(null)
  const registering = mode === 'register'
  // Opened with nothing behind it (e.g. after logging out), so leave to Home instead.
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'))

  const submit = async () => {
    setError(null)
    if (registering && password.length < 8) return setError('auth.strengthWeak')
    if (registering && password !== confirm) return setError('auth.passwordMismatch')
    setBusy(true)
    try {
      if (registering) await register({ email: email.trim(), password, ageBand, gender })
      else await login(email.trim(), password)
      leave()
    } catch (err) {
      setError(errorKey(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Backdrop />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 30 }]} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => leave()} hitSlop={12} style={styles.close} accessibilityLabel={t('common.close')}>
          <Icon name="close" size={20} />
        </Pressable>
        <View style={{ marginTop: 34 }}>
          <Wordmark size={22} />
        </View>
        <View style={{ marginTop: 22 }}>
          <Title bold={registering ? t('app.createAccount') : t('app.welcomeBack')} />
        </View>
        <Txt variant="small" style={{ marginTop: 8, fontSize: 14 }}>
          {registering ? t('app.registerSub') : t('app.loginSub')}
        </Txt>

        <View style={styles.fields}>
          <Field label={t('app.email')}>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={colors.faint}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
            />
          </Field>
          <Field label={t('app.password')}>
            <View style={styles.passwordRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={colors.faint}
                secureTextEntry={!show}
                autoComplete={registering ? 'new-password' : 'current-password'}
              />
              <Pressable onPress={() => setShow((s) => !s)} hitSlop={10}>
                <Icon name={show ? 'eyeOff' : 'eye'} size={19} color={colors.muted} />
              </Pressable>
            </View>
          </Field>
          {registering && (
            <Field label={t('app.confirmPassword')}>
              <TextInput style={styles.input} value={confirm} onChangeText={setConfirm} placeholder="••••••••" placeholderTextColor={colors.faint} secureTextEntry={!show} />
            </Field>
          )}
        </View>

        {registering && (
          <>
            <Txt variant="label" style={styles.label}>
              {t('app.age')}
            </Txt>
            <View style={styles.chips}>
              {AGE_OPTIONS.filter((o) => o.label).map((o) => (
                <Chip key={o.value} label={o.label!} selected={ageBand === o.value} onPress={() => setAgeBand(ageBand === o.value ? 'UNKNOWN' : o.value)} />
              ))}
            </View>
            <Txt variant="label" style={styles.label}>
              {t('app.sex')}
            </Txt>
            <View style={styles.chips}>
              {GENDER_OPTIONS.map((o) => (
                <Chip key={o.value} label={t(o.label)} selected={gender === o.value} onPress={() => setGender(o.value)} />
              ))}
            </View>
          </>
        )}

        {error && <Text style={styles.error}>{t(error)}</Text>}

        <Button style={{ marginTop: 24 }} label={registering ? t('app.createAccount') : t('app.logIn')} onPress={submit} busy={busy} disabled={!email.trim() || !password} />
        <Pressable onPress={() => router.replace(registering ? '/login' : '/register')} style={styles.switch}>
          <Text style={styles.switchText}>
            {registering ? t('app.alreadyMember') : t('app.newHere')} <Text style={styles.link}>{registering ? t('app.logIn') : t('app.createAccount')}</Text>
          </Text>
        </Pressable>
        <Text style={styles.foot}>{t('app.noName')}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.screen },
  content: { paddingHorizontal: 24 },
  close: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', ...shadow },
  fields: { gap: 12, marginTop: 28 },
  field: { backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 4, ...shadow },
  fieldLabel: { fontFamily: fonts.bold, fontSize: 10.5, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.muted },
  input: { height: 40, fontSize: 15.5, fontFamily: fonts.regular, color: colors.ink },
  passwordRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { marginTop: 22, marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  error: { fontSize: 13.5, fontFamily: fonts.medium, color: colors.danger, marginTop: 16 },
  switch: { alignItems: 'center', paddingVertical: 16 },
  switchText: { fontSize: 14, fontFamily: fonts.regular, color: colors.muted },
  link: { fontFamily: fonts.bold, color: colors.navy },
  foot: { fontSize: 12, fontFamily: fonts.regular, color: colors.faint, textAlign: 'center' },
})
