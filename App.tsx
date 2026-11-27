import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, StyleSheet, LogBox, Alert, AppState } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Sentry from '@sentry/react-native';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { enableScreens, enableFreeze } from 'react-native-screens';
import { apiClient, clearTokens } from './src/lib/apiClient';
import { disconnect as wsDisconnect } from './src/hooks/useWebSocket';

// Initialize Sentry — captures all unhandled JS + native crashes
Sentry.init({
  dsn: process.env.EXPO_PUBLIC_SENTRY_DSN || '',
  // Set to 0.1 (10%) in production for performance monitoring without exhausting quotas.
  tracesSampleRate: 0.1,
  // Disable in dev to avoid noise
  enabled: !__DEV__,
  // Send user feedback prompts on crashes
  enableAutoSessionTracking: true,
  // Attach screenshots on crash (Android only)
  attachScreenshot: true,
});

// Global Error Handler to catch async errors and promise rejections
if (typeof (global as any).ErrorUtils !== 'undefined') {
  const defaultErrorHandler = (global as any).ErrorUtils.getGlobalHandler();
  (global as any).ErrorUtils.setGlobalHandler((error: any, isFatal: boolean) => {
    console.error('Global Error caught:', error);
    Sentry.captureException(error);
    if (defaultErrorHandler) {
      defaultErrorHandler(error, isFatal);
    }
  });
}

// Enable native screens and screen freezing for off-screen components
enableScreens(true);
enableFreeze(true);

LogBox.ignoreLogs(['Method moveAsync']);
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image as ExpoImage, ImageBackground as ExpoImageBackground } from 'expo-image';
import { subscribe as wsSubscribe } from './src/hooks/useWebSocket';
import { sendLocalNotification, sendPushNotification } from './src/lib/notifications';

import AnimatedSplashScreen from './src/components/AnimatedSplashScreen';
import AppNavigator from './src/navigation/AppNavigator';
import { navigationRef, navigate, reset, notifyRouteChanged } from './src/navigation/navigationService';
import { OfflineBanner } from './src/components/OfflineBanner';
import { AppUpdateChecker } from './src/components/AppUpdateChecker';
import { useUserStore } from './src/hooks/useUser';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { ensureCacheSchema } from './src/lib/ensureCacheSchema';
import { debugSessionLog, flushDebugSessionLogs } from './src/lib/debugSessionLog';
import { IncomingCallManager } from './src/lib/IncomingCallManager';
import { useOTAUpdates } from './src/hooks/useOTAUpdates';
import GlobalLiveSongWidget from './src/components/GlobalLiveSongWidget';

const BACKEND_URL = (process.env.EXPO_PUBLIC_BACKEND_URL || '').replace(/\/+$/, '');



SplashScreen.preventAutoHideAsync().catch(() => {});
const incomingCallsCache: Record<string, any> = {};

function AppContent({ initialRoute, splashFinished }: { initialRoute: 'Login' | 'Home'; splashFinished: boolean }) {
  const { theme, themeName } = useTheme();

  // ── OTA (Over-the-Air) JS bundle update check (deferred until splash finishes) ──
  useOTAUpdates(splashFinished);

  const currentUser = useUserStore(s => s.user);

  useEffect(() => {
    const STALE_CALL_THRESHOLD_MS = 2 * 60 * 1000;
    let callUnsub: (() => void) | null = null;

    const userId = currentUser?.uid;
    if (!userId) return;

    const handleCallEvent = async (data: any) => {
      const call = data?.call || data;
      if (!call) return;
      const isRinging = call.status === 'ringing' || data?.type === 'incoming_call';
      if (!isRinging) return;
      const callId = call.id || call.callId;
      if (!callId) return;

      const createdAt = call.createdAt ? new Date(call.createdAt) : null;
      const callAgeMs = createdAt ? (Date.now() - createdAt.getTime()) : 0;

      if (callAgeMs > STALE_CALL_THRESHOLD_MS) {
        apiClient.patch(`/calls/${callId}`, { status: 'missed' }).catch(() => {});
        return;
      }

      const callerDisplayName = call.callerName || 'Unknown Caller';
      const callerAvatarUrl = call.callerAvatar || '';
      const callType = call.type || 'voice';
      const roomId = call.chatId || call.roomId || callId;

      if (AppState.currentState === 'background' || AppState.currentState === 'inactive') {
        IncomingCallManager.displayIncomingCall({
          id: callId,
          type: callType,
          callerName: callerDisplayName,
          callerAvatar: callerAvatarUrl,
          chatId: roomId,
        }).catch(() => {});
      } else if (navigationRef.isReady()) {
        (navigationRef as any).navigate('IncomingCall', {
          callId,
          callType,
          callerName: callerDisplayName,
          callerAvatar: callerAvatarUrl,
          roomId,
        });
      }
    };

    callUnsub = wsSubscribe('calls', userId, handleCallEvent);

    return () => {
      if (callUnsub) callUnsub();
    };
  }, [currentUser?.uid]);

  // ── Concurrent session login check ─────────────────────────────────────────
  useEffect(() => {
    let profileUnsub: (() => void) | null = null;
    let lastActiveTime = Date.now();

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') lastActiveTime = Date.now();
    });

    // Also watch auth state changes via store subscription
    let lastUserId: string | null = useUserStore.getState().user?.uid ?? null;
    const unsubAuth = useUserStore.subscribe((state) => {
      const newUserId = state.user?.uid ?? null;
      if (newUserId === lastUserId) return;
      lastUserId = newUserId;
      if (!newUserId) {
        if (navigationRef.isReady()) {
          const currentRouteName = navigationRef.getCurrentRoute()?.name;
          if (currentRouteName && currentRouteName !== 'Login' && currentRouteName !== 'Signup') {
            navigationRef.reset({ index: 0, routes: [{ name: 'Login' }] });
          }
        }
      }
    });

    return () => {
      appStateSub.remove();
      unsubAuth();
    };
  }, []);

  const NavTheme = {
    dark: themeName === 'dark',
    colors: {
      primary: theme.colors.accent,
      background: theme.colors.background,
      card: theme.colors.background,
      text: theme.colors.textPrimary,
      border: 'rgba(150,150,150,0.1)',
      notification: theme.colors.accent,
    },
    fonts: {
      regular: { fontFamily: 'sans-serif', fontWeight: 'normal' as const },
      medium: { fontFamily: 'sans-serif', fontWeight: '500' as const },
      bold: { fontFamily: 'sans-serif', fontWeight: 'bold' as const },
      heavy: { fontFamily: 'sans-serif', fontWeight: '900' as const },
    }
  };

  const linking = {
    prefixes: ['rehearsalhub://', 'https://rehearsalhub.net', 'https://www.loveworldsingersrehearsalhubportal.org'],
    config: {
      screens: {
        Rehearsal: 'songs/:songId',
        Player: 'play/:songId',
        ChatRoom: 'join/:roomId',
        ChatInfo: 'profile/:userId'
      }
    }
  };

  return (
    <SafeAreaProvider style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <StatusBar 
        style={themeName === 'dark' ? 'light' : 'dark'} 
      />
      <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
        <NavigationContainer
          theme={NavTheme}
          ref={navigationRef}
          linking={linking}
          onReady={notifyRouteChanged}
          onStateChange={notifyRouteChanged}
        >
          <AppNavigator initialRoute={initialRoute} />
        </NavigationContainer>
        <GlobalLiveSongWidget />
        <OfflineBanner />
        <AppUpdateChecker enabled={splashFinished} />
      </View>
    </SafeAreaProvider>
  );
}

// Persist splash finish state across remounts within the same session (e.g. window resize, orientation change)
let globalSplashFinished = false;

if (typeof window !== 'undefined' && window.sessionStorage) {
  try {
    if (window.sessionStorage.getItem('rehearsalhub_splash_finished') === 'true') {
      globalSplashFinished = true;
    }
  } catch {}
}

function App() {
  const [appIsReady, setAppIsReady] = useState(false);
  const [animationFinished, setAnimationFinished] = useState(() => globalSplashFinished);
  const [initialRoute, setInitialRoute] = useState<'Login' | 'Home' | null>(null);
  const hasHiddenNativeSplash = useRef(false);

  const hideNativeSplash = useCallback(() => {
    if (hasHiddenNativeSplash.current) return;
    hasHiddenNativeSplash.current = true;
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  const handleAnimationFinish = useCallback(() => {
    globalSplashFinished = true;
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        window.sessionStorage.setItem('rehearsalhub_splash_finished', 'true');
      } catch {}
    }
    hideNativeSplash();
    setAnimationFinished(true);
  }, [hideNativeSplash]);

  // Safety fallback: if firstFrameRender doesn't fire within 2.5s (e.g. slow device), hide native splash
  useEffect(() => {
    const fallbackTimer = setTimeout(() => {
      hideNativeSplash();
    }, 2500);
    return () => clearTimeout(fallbackTimer);
  }, [hideNativeSplash]);

  // ── Blank screen fix: detect app returning from background ─────────────────
  const appState = useRef(AppState.currentState);

  useEffect(() => {
    const sub = AppState.addEventListener('change', nextState => {
      if (
        appState.current?.match(/inactive|background/) &&
        nextState === 'active'
      ) {
        // App came from background — restore state if needed without aborting splash prematurely
        if (!initialRoute) setInitialRoute(useUserStore.getState().user ? 'Home' : 'Login');
        if (!appIsReady) setAppIsReady(true);
      }
      appState.current = nextState;
    });
    return () => sub.remove();
  }, [appIsReady, initialRoute]);

  useEffect(() => {
    async function prepare() {
      try {
        // Preload vector icon fonts with safe catch so dev server hiccups never throw unhandled rejections
        Promise.all([
          Ionicons.loadFont().catch(() => {}),
          MaterialCommunityIcons.loadFont().catch(() => {}),
          Feather.loadFont().catch(() => {}),
        ]).catch(() => {});

        // Fast bootstrap: hydrates user session and decides route without blocking CPU
        const isLoggedIn = await useUserStore.getState().bootstrap();
        setInitialRoute(isLoggedIn ? 'Home' : 'Login');
      } catch (e) {
        console.warn(e);
        setInitialRoute('Login');
      } finally {
        setAppIsReady(true);
      }
    }
    prepare();
  }, []);

  // Run non-critical background maintenance ONLY after splash animation has fully finished
  useEffect(() => {
    if (!animationFinished && !globalSplashFinished) return;
    flushDebugSessionLogs().catch(() => {});
    ensureCacheSchema().catch(() => {});
  }, [animationFinished]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        {/* Render AppContent only when ready; show branded backdrop while bootstrapping */}
        {appIsReady && initialRoute ? (
          <AppContent initialRoute={initialRoute} splashFinished={animationFinished || globalSplashFinished} />
        ) : (
          <View style={{ flex: 1, backgroundColor: '#070a12' }} />
        )}

        {/* Overlay the Splash Screen on top until it finishes (plays only once per session) */}
        {!animationFinished && !globalSplashFinished && (
          <View style={[StyleSheet.absoluteFill, { zIndex: 9999, width: '100%', height: '100%' }]}>
            <AnimatedSplashScreen 
              isAppReady={appIsReady && Boolean(initialRoute)}
              onFirstFrame={hideNativeSplash}
              onAnimationFinish={handleAnimationFinish} 
            />
          </View>
        )}
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#070a12',
  },
});

export default Sentry.wrap(App);
