# RehearsalHub Mobile (`rehearsalhubv2`)

Expo / React Native singer application for Loveworld Singers Rehearsal Hub.

## Stack
- **Framework**: Expo (~57) + React Native + TypeScript
- **Audio / Media**: `react-native-track-player`, `expo-audio`, `expo-video`, `expo-web-browser`, LiveKit WebRTC
- **State & Storage**: Zustand, AsyncStorage, `expo-secure-store`
- **Monitoring & Updates**: Sentry (`@sentry/react-native`), `expo-updates`

## Project Structure
```text
src/
  components/    # Player UI, modals, audio stem controls, rehearsal cards
  config/        # Zone helpers and environment config
  context/       # Authentication, audio playback, and user scope contexts
  hooks/         # Data fetching and realtime subscription hooks
  navigation/    # Root stack and bottom-tab navigation
  screens/       # Rehearsals, Player, Conductor, Karaoke, AudioLab, Chat, Settings
  services/      # REST and WebSocket clients for rehearsalhub-api
  utils/         # Document preview normalization, formatting, and caching helpers
patches/         # patch-package fixes applied on postinstall
```

## Getting Started

1. Install dependencies (applies `patches/` automatically via `postinstall`):
   ```bash
   npm install
   ```
2. Configure `.env` with `EXPO_PUBLIC_API_URL`.
3. Start Expo:
   ```bash
   npm start
   ```

## Type-Checking
```bash
npx tsc --noEmit
```

