import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { PlusJakartaSans_300Light } from '@expo-google-fonts/plus-jakarta-sans/300Light'
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular'
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium'
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold'
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold'
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold'
import { AccountProvider } from '../features/account/AccountProvider'
import { ChatProvider } from '../features/ask/ChatProvider'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { colors, isDark } from '../lib/theme'

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_300Light,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  })
  // The fonts ship inside the app, so this is only a moment; the system font is used if they fail.
  if (!fontsLoaded && !fontError) return null

  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <AccountProvider>
          <ChatProvider>
            <StatusBar style={isDark ? 'light' : 'dark'} />
            {/* Every screen draws its own header, so the native one is hidden. */}
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.screen }, animation: 'slide_from_right' }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="login" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              <Stack.Screen name="register" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            </Stack>
          </ChatProvider>
        </AccountProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  )
}
