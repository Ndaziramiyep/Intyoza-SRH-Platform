# Intyoza mobile app

The Intyoza app for young people, for Android, built with React Native and Expo. It uses the same backend as the web app (https://intyoza-backend.onrender.com) and the same shared code in `Frontend/packages/shared`: translations, the chat client, the offline guide and its safety rules, and the facilities list.

Screens:

- **Welcome**: shown on the first open, with the language choice.
- **Home**: ask a question, and shortcuts to services, lessons, Myth Buster and Safe Space.
- **Ask Intyoza**: private chat with the trained model, with past chats in a side drawer. When the AI service can't be reached, the offline guide answers, and urgent replies always show numbers to call.
- **Find services**: health facilities and their SRH services, with Near me, filters, hours, call and directions.
- **Learning Hub**: topics and lessons published by admins in the backend. Progress is kept on the phone.
- **Safe Space**: moderated groups with anonymous posts and replies.
- **Myth Buster**: myth, fact or partly true, with the truth after each answer.
- **Profile**: opened from the avatar. Log in or create an account, language, about you, chats on this phone.

Chats, the login, the language and lesson progress are kept on the phone only (expo-sqlite key-value store).

## Run it on your computer

Needed once: Node 20+ and Android Studio with an Android emulator.

```
cd Frontend
npm install
```

Then, with the Android emulator open, run it in Expo Go:

```
cd apps/mobile
npx expo start --go
```

Press `a` to open it in the emulator. Saving a file updates the app in a few seconds.

To use a backend running on this computer instead of the hosted one, create `apps/mobile/.env.local` with:

```
EXPO_PUBLIC_API_URL=http://10.0.2.2:4000
```

(`10.0.2.2` is the computer as seen from the Android emulator. 4000 is the backend's PORT in backend/.env.example.)

## Build an APK

With a free Expo account (`npm install -g eas-cli`, then `eas login`):

```
eas build --profile development --platform android   # for testing, connects to `npx expo start`
eas build --profile preview --platform android       # a normal APK to share with the team
```

## Check the code

```
npm run typecheck
```
