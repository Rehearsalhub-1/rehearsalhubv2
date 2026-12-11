import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform, AppState } from 'react-native';
import { navigate, navigateToPlayer, navigateToChatRoom, getCurrentRoute } from '../navigation/navigationService';
import { apiClient } from './apiClient';
import { useUserStore } from '../hooks/useUser';
import { useLiveSongStore } from '../stores/liveSongStore';

const handledResponseIds = new Set<string>();
let checkedColdStartResponse = false;

let Notifications: any = null;
try {
  Notifications = require('expo-notifications');
} catch (error) {
  console.warn('[notifications] expo-notifications unavailable in this runtime:', error);
}

const isExpoGo = Constants.appOwnership === 'expo' || !!Constants.expoGoConfig;
const isPushNotificationsSupported = !!Notifications && !isExpoGo;

if (Notifications) {
  Notifications.setNotificationHandler({
    handleNotification: async (notification: any) => {
      const data = (notification?.request?.content?.data || {}) as any;
      const incomingChatId = String(data?.chatId || data?.roomId || data?.params?.room?.id || '');
      if ((data?.type === 'chat' || data?.screen === 'ChatRoom') && incomingChatId) {
        const currentRoute = getCurrentRoute();
        if (currentRoute?.name === 'ChatRoom') {
          const currentParams = (currentRoute.params || {}) as any;
          const activeChatId = String(
            currentParams?.room?.id || currentParams?.roomId || currentParams?.chatId || ''
          );
          if (activeChatId && activeChatId === incomingChatId) {
            // WhatsApp-style suppression: user is already reading this exact conversation
            return {
              shouldShowAlert: false,
              shouldPlaySound: false,
              shouldSetBadge: false,
              shouldShowBanner: false,
              shouldShowList: false,
            };
          }
        }
      }
      return {
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      };
    },
  });
}

async function registerForPushNotificationsAsync() {
  if (!Notifications || !isPushNotificationsSupported) {
    return null;
  }

  let token;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#8b5cf6',
    });

    await Notifications.setNotificationChannelAsync('live_songs', {
      name: 'Live Songs',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 150, 200],
      lightColor: '#22c55e',
    });

    await Notifications.setNotificationChannelAsync('chat_messages', {
      name: 'Chat Messages',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 150, 100, 150],
      lightColor: '#8b5cf6',
      sound: 'default',
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') {
    return null;
  }

  if (Device.isDevice) {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) {
      console.warn('EAS Project ID is missing');
    }

    token = (await Notifications.getExpoPushTokenAsync({
      projectId,
    })).data;
  }

  return token;
}

async function savePushToken(token: string) {
  const user = useUserStore.getState().user;
  if (!user || !token) return;

  try {
    await apiClient.patch(`/profiles/${user.uid}`, {
      expoPushToken: token,
    });
  } catch (error) {
    // Silently ignore transient network errors on push token registration
  }
}

function handleNotificationResponse(response: any, options?: { isColdStart?: boolean }) {
  if (!response?.notification?.request) return;

  const identifier = response.notification.request.identifier;
  if (identifier) {
    if (handledResponseIds.has(identifier)) return;
    handledResponseIds.add(identifier);
    if (handledResponseIds.size > 100) {
      const oldest = handledResponseIds.values().next().value;
      if (oldest) handledResponseIds.delete(oldest);
    }
  }

  const data = (response.notification.request.content?.data || {}) as any;
  const user = useUserStore.getState().user;
  if (data?.zoneCode && user) {
    apiClient.patch(`/profiles/${user.uid}`, { zone_code: data.zoneCode }).catch(console.error);
  }

  if (data?.type === 'live_song' && data?.songId) {
    const songId = String(data.songId);
    const liveStore = useLiveSongStore.getState();
    const existingLive = liveStore.activeSongs.find((s) => String(s.id) === songId);
    const userState = useUserStore.getState();
    const targetZoneId =
      data.zoneId ||
      existingLive?.zoneId ||
      existingLive?.organizationId ||
      userState.currentZone?.id ||
      userState.profile?.zoneId ||
      null;

    const activeTrack = existingLive || {
      id: songId,
      title: data.songTitle || 'Live Song',
      programId: data.programId || null,
      praiseNightId: data.programId || null,
      program: data.programName || '',
      programName: data.programName || '',
      status: 'live',
      isActive: true,
      isLive: true,
      zoneId: targetZoneId,
      organizationId: targetZoneId,
      groupId: data.churchId || null,
    };

    const queue = liveStore.activeSongs.length > 0 ? liveStore.activeSongs : [activeTrack];

    // Keep the live widget & queue synced without blocking navigation
    liveStore.fetchActiveSongs(targetZoneId || undefined).catch(() => {});

    navigateToPlayer({
      activeTrack,
      zoneId: targetZoneId,
      queue,
      autoplay: false,
      fromLive: true,
      isLive: true,
    });
    return;
  }

  if (data?.screen === 'IncomingCall' || data?.type === 'call' || data?.callId) {
    if (options?.isColdStart) return;
    navigate('IncomingCall', {
      callId: data.callId,
      callType: data.callType || data.type || 'voice',
      callerName: data.callerName || data.senderName || 'Incoming Call',
      callerAvatar: data.callerAvatar || data.senderAvatar || '',
      roomId: data.roomId || data.chatId || data.callId,
      notificationId: identifier,
    });
  } else if (data?.type === 'chat' || data?.screen === 'ChatRoom') {
    const targetChatId = String(
      data?.chatId || data?.roomId || data?.params?.chatId || data?.params?.roomId || data?.params?.room?.id || ''
    );
    if (targetChatId) {
      const isGroup = Boolean(
        data?.chatType === 'group' || data?.params?.room?.isGroup || data?.params?.room?.type === 'group'
      );
      const roomTitle =
        data?.params?.room?.title ||
        data?.chatTitle ||
        data?.senderName ||
        (isGroup ? 'Group Chat' : 'Chat');
      navigateToChatRoom({
        chatId: targetChatId,
        roomId: targetChatId,
        room: {
          ...(data?.params?.room || {}),
          id: targetChatId,
          title: roomTitle,
          name: roomTitle,
          type: isGroup ? 'group' : 'direct',
          isGroup,
          avatar: data?.params?.room?.avatar || (!isGroup ? data?.senderAvatar || null : null),
        },
      });
    } else {
      navigate('Chats', {});
    }
  } else if (data?.screen) {
    navigate(data.screen, data.params || {});
  } else if (!options?.isColdStart) {
    navigate('Notifications', {});
  }
}

export function setupNotifications() {
  if (isPushNotificationsSupported) {
    registerForPushNotificationsAsync().then(token => {
      if (token) {
        savePushToken(token);
      }
    });

    const notificationListener = Notifications.addNotificationReceivedListener((notification: any) => {
      const data = (notification.request.content.data || {}) as any;
      if (data?.screen === 'IncomingCall' || data?.type === 'call' || data?.callId) {
        if (AppState.currentState === 'active') {
          navigate('IncomingCall', {
            callId: data.callId,
            callType: data.callType || data.type || 'voice',
            callerName: data.callerName || data.senderName || 'Incoming Call',
            callerAvatar: data.callerAvatar || data.senderAvatar || '',
            roomId: data.roomId || data.chatId || data.callId,
          });
        }
      }
    });

    const responseListener = Notifications.addNotificationResponseReceivedListener((response: any) => {
      handleNotificationResponse(response);
    });

    // Handle cold-start notification taps when the app was previously closed
    if (!checkedColdStartResponse && typeof Notifications.getLastNotificationResponseAsync === 'function') {
      checkedColdStartResponse = true;
      Notifications.getLastNotificationResponseAsync()
        .then((lastResponse: any) => {
          if (lastResponse) {
            handleNotificationResponse(lastResponse, { isColdStart: true });
            if (typeof Notifications.clearLastNotificationResponseAsync === 'function') {
              Notifications.clearLastNotificationResponseAsync().catch(() => {});
            }
          }
        })
        .catch(() => {});
    }

    return () => {
      notificationListener.remove();
      responseListener.remove();
    };
  }

  return () => undefined;
}

export async function dismissChatNotifications(chatId?: string | null) {
  if (!Notifications || !isPushNotificationsSupported || !chatId) return;
  try {
    if (typeof Notifications.getPresentedNotificationsAsync !== 'function') return;
    const presented = await Notifications.getPresentedNotificationsAsync();
    const target = String(chatId);
    for (const item of presented || []) {
      const data = (item?.request?.content?.data || {}) as any;
      const itemChatId = String(data?.chatId || data?.roomId || data?.params?.room?.id || '');
      if (itemChatId === target && item?.request?.identifier) {
        await Notifications.dismissNotificationAsync(item.request.identifier).catch(() => {});
      }
    }
  } catch {
    // Non-blocking cleanup
  }
}

export async function sendLocalNotification(title: string, message: string, data?: any) {
  if (!Notifications) {
    return;
  }

  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body: message,
        data,
        sound: 'default',
      },
      trigger: null,
    });
  } catch (error) {
    console.error('Failed to send local notification:', error);
  }
}

export async function sendPushNotification(
  recipientUserIds: string | string[],
  title: string,
  body: string,
  data?: any
) {
  const userIds = Array.isArray(recipientUserIds)
    ? recipientUserIds
    : [recipientUserIds];

  // We no longer process 'ExponentPushToken' directly on the client.
  // The backend handles resolving User IDs to tokens.
  const validUserIds = userIds.filter(id => id && !id.startsWith('ExponentPushToken'));

  if (validUserIds.length > 0) {
    try {
      await apiClient.post('/notifications/send', {
        recipientIds: validUserIds,
        title,
        body,
        data: {
          ...data,
          type: data?.screen === 'Call' || data?.callId ? 'call' : 'chat',
          senderName: data?.senderName || data?.contactName || '',
          senderAvatar: data?.senderAvatar || data?.contactAvatar || '',
        }
      });
    } catch (backendErr) {
      console.warn('[sendPushNotification] Backend request failed:', backendErr);
    }
  }
}
