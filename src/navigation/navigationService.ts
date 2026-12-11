import { createNavigationContainerRef, StackActions } from '@react-navigation/native';

export const navigationRef = createNavigationContainerRef<any>();

export function navigate(screen: string, params?: any, retries = 60) {
  if (navigationRef.isReady()) {
    (navigationRef as any).navigate(screen, params);
  } else if (retries > 0) {
    setTimeout(() => navigate(screen, params, retries - 1), 200);
  }
}

/**
 * Navigate to the Player screen without stacking.
 * If Player is already on top of the stack, replace it with the new song.
 * This prevents the "close each player screen" problem when tapping multiple songs.
 */
export function navigateToPlayer(params: any, retries = 60) {
  if (navigationRef.isReady()) {
    const state = navigationRef.getState();
    const currentRoute = navigationRef.getCurrentRoute();
    const routes = state?.routes || [];
    const isPlayerInStack = routes.some((r: any) => r?.name === 'Player');
    const isPlayerCurrent = currentRoute?.name === 'Player';

    if (isPlayerCurrent || isPlayerInStack) {
      // Replace the current Player screen instead of pushing a new one
      navigationRef.dispatch(StackActions.replace('Player', params));
    } else {
      (navigationRef as any).navigate('Player', params);
    }
  } else if (retries > 0) {
    setTimeout(() => navigateToPlayer(params, retries - 1), 200);
  }
}

/**
 * Navigate directly to a ChatRoom (e.g. from a WhatsApp-style push notification).
 * If the user is already inside a *different* ChatRoom, replaces it cleanly so state
 * resets to the target conversation; if already in that exact chat, no-op.
 */
export function navigateToChatRoom(params: any, retries = 60) {
  if (navigationRef.isReady()) {
    const currentRoute = navigationRef.getCurrentRoute();
    const targetChatId = String(params?.chatId || params?.roomId || params?.room?.id || '');
    if (currentRoute?.name === 'ChatRoom') {
      const currentParams = (currentRoute.params || {}) as any;
      const currentChatId = String(currentParams?.room?.id || currentParams?.roomId || currentParams?.chatId || '');
      if (targetChatId && currentChatId && currentChatId === targetChatId) {
        return;
      }
      navigationRef.dispatch(StackActions.replace('ChatRoom', params));
    } else {
      (navigationRef as any).navigate('ChatRoom', params);
    }
  } else if (retries > 0) {
    setTimeout(() => navigateToChatRoom(params, retries - 1), 200);
  }
}

export function reset(state: any) {
  if (navigationRef.isReady()) {
    navigationRef.reset(state);
  }
}

export function getCurrentRoute() {
  return navigationRef.getCurrentRoute();
}

type RouteListener = (name: string | null) => void;
const routeListeners = new Set<RouteListener>();

export function subscribeToRoute(listener: RouteListener) {
  routeListeners.add(listener);
  if (navigationRef.isReady()) {
    listener(navigationRef.getCurrentRoute()?.name || null);
  }
  return () => {
    routeListeners.delete(listener);
  };
}

export function notifyRouteChanged() {
  if (navigationRef.isReady()) {
    const current = navigationRef.getCurrentRoute()?.name || null;
    routeListeners.forEach((fn) => {
      try {
        fn(current);
      } catch {}
    });
  }
}
