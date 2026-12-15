import { useEffect, useState, useCallback } from 'react';
import {
  SafeTrackPlayer as TrackPlayer,
  SafeCapability as Capability,
  SafeEvent as Event,
  SafeState as State,
  safeUsePlaybackState as usePlaybackState,
  safeUseProgress as useProgress,
  safeUseTrackPlayerEvents as useTrackPlayerEvents,
  SafeRepeatMode as RepeatMode,
  isExpoGo,
} from '../lib/safeNativeModules';
import type { Track } from 'react-native-track-player';
import { Image, Platform, Alert } from 'react-native';
import { setWasPlayingIntentionally } from '../../service';


let isPlayerSetup = (global as any).isPlayerSetup || false;
let setupPromise: Promise<void> | null = (global as any).setupPromise || null;
let globalIsPlaying = false;
let globalCurrentTrack: any = null;
let globalIsSimulating = false;
let globalSimulationPosition = 0;
let globalQueue: any[] = [];
let globalOriginalQueue: any[] = [];
let globalQueueIndex: number = -1;
let globalIsShuffle = false;
let globalSimulationInterval: any = null;
let globalPollingInterval: any = null;

// startPollingInterval intentionally removed — native RNTP events drive state;
// polling is handled inside useTrackPlayerProgress only while playing.

const stopPollingInterval = () => {
  if (globalPollingInterval) {
    clearInterval(globalPollingInterval);
    globalPollingInterval = null;
  }
};

const startSimulationInterval = () => {
  if (globalSimulationInterval) return;
  globalSimulationInterval = setInterval(() => {
    if (globalIsPlaying) {
      globalSimulationPosition += 1000;
      if (
        globalABLoop.active &&
        globalABLoop.start !== null &&
        globalABLoop.end !== null &&
        globalABLoop.end > globalABLoop.start
      ) {
        if (globalSimulationPosition >= globalABLoop.end) {
          globalSimulationPosition = globalABLoop.start;
          notifySubscribers();
          return;
        }
      }
      if (globalSimulationPosition >= 240000) {
        globalIsPlaying = false;
        globalSimulationPosition = 0;
        notifySubscribers();
        const nextIndex = globalQueueIndex + 1;
        if (nextIndex < globalQueue.length) {
          globalQueueIndex = nextIndex;
        }
      } else {
        notifySubscribers();
      }
    }
  }, 1000);
};

const stopSimulationInterval = () => {
  if (globalSimulationInterval) {
    clearInterval(globalSimulationInterval);
    globalSimulationInterval = null;
  }
};

const shuffleArray = (array: any[]) => {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

const syncNativeQueue = async () => {
  if (isExpoGo) return;
  try {
    const currentTrack = globalCurrentTrack;
    if (!currentTrack) return;

    const rntpTracks = globalQueue
      .filter(t => isPlayableUrl(t.audioUrl) || (String(t.id) === String(currentTrack.id) && isPlayableUrl(currentTrack.audioUrl)))
      .map(t => {
        if (String(t.id) === String(currentTrack.id)) {
          return formatTrackForRNTP({ ...t, audioUrl: currentTrack.audioUrl });
        }
        return formatTrackForRNTP(t);
      });

    const nativeQueue = await TrackPlayer.getQueue();
    let currentIdx = -1;
    const currentTrackIdx = await TrackPlayer.getCurrentTrack();
    if (currentTrackIdx !== null && currentTrackIdx !== undefined) {
      currentIdx = currentTrackIdx;
    }

    if (currentIdx === -1) return;




    const indicesToRemove = nativeQueue
      .map((_: any, i: any) => i)
      .filter((i: any) => i !== currentIdx)
      .sort((a: any, b: any) => b - a);

    if (indicesToRemove.length > 0) {
      try {
        await TrackPlayer.remove(indicesToRemove);
      } catch (e) {
        console.warn('Failed to remove tracks', e);
      }
    }

    const newIdx = rntpTracks.findIndex(t => String(t.id) === String(currentTrack.id));
    if (newIdx === -1) return;

    const beforeTracks = rntpTracks.slice(0, newIdx);
    const afterTracks = rntpTracks.slice(newIdx + 1);

    if (afterTracks.length > 0) {
      await TrackPlayer.add(afterTracks);
    }

    if (beforeTracks.length > 0) {
      await TrackPlayer.add(beforeTracks, 0);
    }
  } catch (error) {
    console.error('Failed to sync native queue:', error);
  }
};
let globalRepeatMode: 'off' | 'track' | 'playlist' = 'off';
let globalPlaybackRate = 1.0;
let globalIsLoading = false;
let globalIsFetching = false;
let globalPlaybackError: string | null = null;
let lastQueueEndedHandledTime = 0;

const isPlayableUrl = (url: unknown): url is string => {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('file://') ||
    trimmed.startsWith('/')
  );
};
let globalABLoop: { start: number | null; end: number | null; active: boolean } = {
  start: null,
  end: null,
  active: false,
};
const subscribers = new Set<() => void>();

const notifySubscribers = () => {
  subscribers.forEach(callback => callback());
};

const formatTrackForRNTP = (track: any): Track => {
  let imageUri = '';

  if (track.imageUrl && typeof track.imageUrl === 'string') {
    imageUri = track.imageUrl;
  }

  else if (track.image) {
    try {
      if (typeof track.image === 'number') {
        const resolved = Image.resolveAssetSource(track.image);
        imageUri = resolved ? resolved.uri : '';
      } else if (typeof track.image === 'string') {
        imageUri = track.image;
      } else if (track.image.uri) {
        imageUri = track.image.uri;
      }
    } catch (e) {
      console.warn('Failed to resolve track image source:', e);
    }
  }

  return {
    id: track.id || Math.random().toString(),
    url: track.audioUrl || '',
    title: track.title || 'Unknown Title',
    artist: track.leadSinger || track.artist || 'Loveworld Singers',
    artwork: imageUri || undefined,
    album: track.program || 'Loveworld Singers',
    duration: track.duration,

    originalTrack: track
  } as any;
};

/**
 * Sets up the native player once. A FAILED setup is never cached: previously a single
 * failure (e.g. Android refusing to start the player while the app was in the background,
 * such as when opened from a notification) was stored forever, so audio on that phone
 * could never load again until the app was force-closed.
 */
const runPlayerSetup = async (): Promise<void> => {
  if (isExpoGo || isPlayerSetup) return;
  if (!setupPromise) {
    setupPromise = (async () => {
      let isAlreadyInitialized = false;
      try {
        // If this succeeds, the native player is already initialized.
        await TrackPlayer.getState();
        isAlreadyInitialized = true;
      } catch {
        isAlreadyInitialized = false;
      }

      try {
        if (!isAlreadyInitialized) {
          await TrackPlayer.setupPlayer();
        }
      } catch (e: any) {
        const msg: string = e?.message ?? '';
        const code: string = e?.code ?? '';
        if (
          !(
            code === 'player_already_initialized' ||
            msg.includes('already been initialized') ||
            msg.includes('already initialized') ||
            msg.includes('SimpleCache')
          )
        ) {
          throw e;
        }
      }

      // Native player is ready. Mark setup complete BEFORE updateOptions so a failure in
      // lock-screen controls can never block progress polling (the "stuck at 0:00" timer).
      isPlayerSetup = true;
      (global as any).isPlayerSetup = true;

      try {
        await TrackPlayer.updateOptions({
          icon: require('../../assets/icon.png'),
          capabilities: [
            Capability.Play,
            Capability.Pause,
            Capability.SkipToNext,
            Capability.SkipToPrevious,
            Capability.SeekTo,
            Capability.Stop,
          ],
          notificationCapabilities: [
            Capability.Play,
            Capability.Pause,
            Capability.SkipToNext,
            Capability.SkipToPrevious,
            Capability.Stop,
          ],
          compactCapabilities: [
            Capability.SkipToPrevious,
            Capability.Play,
            Capability.Pause,
            Capability.SkipToNext,
          ],
          progressUpdateEventInterval: 0.5, // update every 500ms for smooth slider
        });
      } catch (e) {
        console.warn('Failed to update player options:', e);
      }
    })();
    (global as any).setupPromise = setupPromise;
  }

  try {
    await setupPromise;
  } catch (error) {
    // Allow the next play/retry to attempt setup again instead of failing forever
    setupPromise = null;
    (global as any).setupPromise = null;
    throw error;
  }
};

export const waitForPlayerSetup = async () => {
  try {
    await runPlayerSetup();
  } catch (e) {
    console.warn('[TrackPlayer] setup not ready:', e);
  }
};

// ---------------------------------------------------------------------------
// Slow-network protection
// ---------------------------------------------------------------------------
const LOAD_STALL_TIMEOUT_MS = 20000;
const QUEUE_FILL_DELAY_MS = 1500;
let globalLoadWatchdog: any = null;
let globalAutoRetriedTrackId: string | null = null;
let globalQueueFillToken = 0;

const clearLoadWatchdog = () => {
  if (globalLoadWatchdog) {
    clearTimeout(globalLoadWatchdog);
    globalLoadWatchdog = null;
  }
};

const applyNativePlaybackPrefs = async () => {
  if (isExpoGo) return;
  try {
    let nativeMode = RepeatMode.Off;
    if (globalRepeatMode === 'playlist') nativeMode = RepeatMode.Queue;
    else if (globalRepeatMode === 'track') nativeMode = RepeatMode.Track;
    await TrackPlayer.setRepeatMode(nativeMode);
  } catch { }
  if (globalPlaybackRate !== 1.0) {
    try { await TrackPlayer.setRate(globalPlaybackRate); } catch { }
  }
};

/** Attach the rest of the queue in the background once the selected song has started loading. */
const scheduleNativeQueueFill = () => {
  const token = ++globalQueueFillToken;
  if (globalQueue.length <= 1) return;
  setTimeout(() => {
    if (token !== globalQueueFillToken) return; // a newer song was selected
    syncNativeQueue();
  }, QUEUE_FILL_DELAY_MS);
};

/**
 * If audio is still buffering after 20s, silently rebuild the native player and try once more.
 * If it stalls again, stop the endless spinner and show a clear "slow connection" retry message.
 */
const armLoadWatchdog = () => {
  clearLoadWatchdog();
  const target = globalCurrentTrack;
  if (!target || !isPlayableUrl(target.audioUrl)) return;
  const targetId = String(target.id);

  globalLoadWatchdog = setTimeout(async () => {
    globalLoadWatchdog = null;
    if (globalIsPlaying || !globalIsLoading || globalPlaybackError) return;
    if (!globalCurrentTrack || String(globalCurrentTrack.id) !== targetId) return;

    if (globalAutoRetriedTrackId !== targetId) {
      globalAutoRetriedTrackId = targetId;
      try {
        ++globalQueueFillToken; // cancel any pending queue fill
        await TrackPlayer.reset();
        await TrackPlayer.add([formatTrackForRNTP(target)]);
        await applyNativePlaybackPrefs();
        await TrackPlayer.play();
        armLoadWatchdog();
        scheduleNativeQueueFill();
      } catch {
        globalIsLoading = false;
        globalPlaybackError = 'Audio failed to load. Tap to retry.';
        notifySubscribers();
      }
      return;
    }

    globalIsLoading = false;
    globalPlaybackError = 'Connection too slow to load this audio. Tap to retry.';
    notifySubscribers();
  }, LOAD_STALL_TIMEOUT_MS);
};

export const useTrackPlayer = () => {
  const playbackState = usePlaybackState();
  const [, forceUpdate] = useState({});

  useEffect(() => {
    const update = () => forceUpdate({});
    subscribers.add(update);
    return () => { subscribers.delete(update); };
  }, []);

  useEffect(() => {
    let unmounted = false;
    runPlayerSetup()
      .then(() => {
        if (!unmounted) notifySubscribers();
      })
      .catch((error) => {
        console.error('Failed to setup TrackPlayer:', error);
      });
    return () => {
      unmounted = true;
    };
  }, []);

  useTrackPlayerEvents([
    Event.PlaybackState,
    Event.PlaybackError,
    Event.PlaybackTrackChanged,
    Event.PlaybackQueueEnded
  ].filter(Boolean), async (event: any) => {
    if ((global as any).isChatAudio) return;

    if (event.type === Event.PlaybackError) {
      clearLoadWatchdog();
      globalIsPlaying = false;
      globalIsLoading = false;
      globalIsFetching = false;
      globalPlaybackError = 'Audio failed to load. Tap to retry.';
      notifySubscribers();
      return;
    }

    if (event.type === Event.PlaybackState) {
      try {
        const state = event?.state;
        const parsedState = (state !== null && typeof state === 'object') ? (state as any).state : state;

        if (parsedState === State.Playing || parsedState === 'playing') {
          clearLoadWatchdog();
          globalAutoRetriedTrackId = null;
          globalIsPlaying = true;
          globalIsLoading = false;
          globalPlaybackError = null;
        } else if (
          parsedState === State.Buffering ||
          parsedState === State.Connecting ||
          parsedState === 'loading' ||
          parsedState === 'buffering' ||
          parsedState === 'connecting'
        ) {
          globalIsLoading = true;
        } else {
          if (!globalIsFetching || parsedState === State.Ready || parsedState === 'ready' || parsedState === State.Paused || parsedState === 'paused') {
            globalIsLoading = false;
          }
          if (
            parsedState === State.Paused ||
            parsedState === State.Stopped ||
            parsedState === State.None
          ) {
            globalIsPlaying = false;
          }
        }
        if (parsedState === State.Ready || parsedState === 'ready' || parsedState === State.Playing || parsedState === 'playing') {
          try {
            let idx: any = null;
            idx = await TrackPlayer.getCurrentTrack();

            if (idx !== undefined && idx !== null && globalQueue.length > 0) {
              let t: any = null;
              if (typeof idx === 'string') {
                t = globalQueue.find(x => String(x.id) === String(idx));
              } else {
                t = await TrackPlayer.getTrack(idx);
              }
              if (t) {
                const ft = globalQueue.find(x => String(x.id) === String(t.id)) || t.originalTrack || t;
                if (ft) {
                  globalCurrentTrack = ft;
                  const globalIdx = globalQueue.findIndex(x => String(x.id) === String(ft.id));
                  if (globalIdx !== -1) globalQueueIndex = globalIdx;
                }
              }
            }
          } catch (e) {
            console.error('[PlaybackState Ready Handler] Failed to sync track:', e);
          }
        }

        notifySubscribers();
      } catch (err) {
        console.error('[PlaybackState Error Handler]:', err);
      }
    }

    if (event.type === Event.PlaybackTrackChanged) {
      if ((global as any).isChatAudio) return;
      try {
        let newTrackObj: any = null;
        if ('nextTrack' in event && event.nextTrack !== undefined && event.nextTrack !== null) {
          newTrackObj = await TrackPlayer.getTrack(event.nextTrack as number);
        }

        if (!newTrackObj) {
          const currentIdx = await TrackPlayer.getCurrentTrack();
          if (currentIdx !== null && currentIdx !== undefined) {
            newTrackObj = await TrackPlayer.getTrack(currentIdx);
          }
        }

        if (newTrackObj) {

          const fullTrack = globalQueue.find(t => String(t.id) === String(newTrackObj.id)) || newTrackObj.originalTrack || newTrackObj;

          if (fullTrack) {
            globalCurrentTrack = fullTrack;
            const idx = globalQueue.findIndex(t => String(t.id) === String(fullTrack.id));
            if (idx !== -1) globalQueueIndex = idx;
            notifySubscribers();
          }
        }
      } catch (e) {
        console.error('Failed to update active track from RNTP event:', e);
      }
    }
    if (event.type === Event.PlaybackQueueEnded) {
      if ((global as any).isChatAudio) return;
      const now = Date.now();
      if (now - lastQueueEndedHandledTime < 800) return;
      lastQueueEndedHandledTime = now;

      if (globalRepeatMode === 'track' && globalCurrentTrack) {
        setTimeout(async () => {
          try {
            await TrackPlayer.seekTo(0);
            await TrackPlayer.play();
            globalIsPlaying = true;
            notifySubscribers();
          } catch { }
        }, 200);
      } else if (globalRepeatMode === 'playlist') {
        const nextIndex = globalQueueIndex + 1;
        const targetTrack = nextIndex < globalQueue.length ? globalQueue[nextIndex] : globalQueue[0];
        if (targetTrack) {
          setTimeout(() => {
            (async () => { await play(targetTrack); })();
          }, 300);
        } else {
          globalIsPlaying = false;
          notifySubscribers();
        }
      } else {
        // Repeat mode is 'off' — do NOT automatically advance songs!
        globalIsPlaying = false;
        notifySubscribers();
      }
    }
  });

  const play = useCallback(async (track?: any, queue?: any[], autoplay: boolean = true) => {
    if (queue && queue.length > 0) {
      globalOriginalQueue = queue;
      if (globalIsShuffle) {

        const rest = queue.filter(t => String(t.id) !== String(track?.id));
        globalQueue = track ? [track, ...shuffleArray(rest)] : shuffleArray(queue);
        globalQueueIndex = track ? 0 : -1;
      } else {
        globalQueue = queue;
        if (track) {
          const idx = queue.findIndex(t => String(t.id) === String(track.id));
          if (idx !== -1) globalQueueIndex = idx;
        }
      }
    } else {

      if (track && globalQueue.length > 0) {
        const idx = globalQueue.findIndex(t => String(t.id) === String(track.id));
        if (idx !== -1) globalQueueIndex = idx;
      }
    }

    if (isExpoGo) {
      if (track) {
        globalCurrentTrack = track;
        const hasAudio = !!track.audioUrl;
        if (!hasAudio) {
          globalIsSimulating = false;
          globalSimulationPosition = 0;
          globalIsPlaying = false;
          setWasPlayingIntentionally(false);
          notifySubscribers();
          if (autoplay) Alert.alert('No Audio', 'There is no audio file uploaded for this song.');
          return;
        }
        globalIsSimulating = autoplay;
        globalSimulationPosition = 0;
      }
      globalIsPlaying = autoplay;
      setWasPlayingIntentionally(autoplay);
      notifySubscribers();
      return;
    }

    try {
      const previousTrack = globalCurrentTrack;
      if (track) {
        const prevId = previousTrack?.id ? String(previousTrack.id) : null;
        const nextId = track?.id ? String(track.id) : null;
        if (prevId && nextId && prevId === nextId) {
          globalCurrentTrack = { ...previousTrack, ...track };
        } else {
          // Switching to a different song: replace immediately so UI/lyrics never stay on the old song
          globalCurrentTrack = track;
          globalAutoRetriedTrackId = null;
        }
        globalIsFetching = true;
        globalIsLoading = autoplay;
        globalPlaybackError = null;
        notifySubscribers();
      }

      // Retry setup if a previous background wake failed — never stay stuck on a rejected promise
      await runPlayerSetup();

      if (track) {
        const hasAudio = isPlayableUrl(track.audioUrl);

        if (!hasAudio) {
          clearLoadWatchdog();
          ++globalQueueFillToken;
          await TrackPlayer.reset();
          globalCurrentTrack = track;
          globalIsSimulating = false;
          globalSimulationPosition = 0;
          globalIsPlaying = false;
          globalIsLoading = false;
          globalIsFetching = false;
          globalPlaybackError = null;
          notifySubscribers();
          if (autoplay) Alert.alert('No Audio', 'There is no audio file uploaded for this song.');
          return;
        }

        globalIsSimulating = false;

        const currentAudio = previousTrack?.audioUrl || previousTrack?.url || previousTrack?.audioFile;
        const incomingAudio = track.audioUrl || track.url || track.audioFile;
        const isSameAudio = Boolean(currentAudio && incomingAudio && currentAudio === incomingAudio);
        const isSameId = Boolean(previousTrack?.id && track?.id && String(previousTrack.id) === String(track.id));
        const isSameSong = isSameAudio || (!incomingAudio && isSameId);
        const nativeCurrentIdx = isSameSong
          ? await TrackPlayer.getCurrentTrack().catch(() => null)
          : null;

        if (isSameSong && nativeCurrentIdx !== null && nativeCurrentIdx !== undefined) {
          globalIsFetching = false;
          if (autoplay) {
            setWasPlayingIntentionally(true);
            globalIsLoading = true;
            globalPlaybackError = null;
            notifySubscribers();
            await TrackPlayer.play();
            const pState = await TrackPlayer.getState().catch(() => null);
            if (pState === State.Playing || pState === 'playing') {
              clearLoadWatchdog();
              globalIsPlaying = true;
              globalIsLoading = false;
            } else {
              armLoadWatchdog();
            }
            notifySubscribers();
          } else {
            clearLoadWatchdog();
            setWasPlayingIntentionally(false);
            await TrackPlayer.pause();
            globalIsPlaying = false;
            globalIsLoading = false;
            notifySubscribers();
          }
          return; // Skip reset and adding!
        }

        clearLoadWatchdog();
        ++globalQueueFillToken; // cancel any pending background queue fill from an earlier song
        await TrackPlayer.reset();

        // Always load ONLY the selected song first so playback begins immediately
        // instead of preloading 30+ 10MB MP3s and skipping across them on slow mobile data.
        const rntpTrack = formatTrackForRNTP(track);
        await TrackPlayer.add([rntpTrack]);
        await applyNativePlaybackPrefs();
        scheduleNativeQueueFill();
      }

      if (autoplay) {
        setWasPlayingIntentionally(true);
        globalIsLoading = true;
        globalPlaybackError = null;
        notifySubscribers();
        await TrackPlayer.play();
        armLoadWatchdog();
      } else {
        clearLoadWatchdog();
        setWasPlayingIntentionally(false);
        await TrackPlayer.pause();
        globalIsPlaying = false;
        globalIsLoading = false;
      }
      globalIsFetching = false;
      try {
        const pState = await TrackPlayer.getState();
        if (pState === State.Playing || pState === 'playing') {
          clearLoadWatchdog();
          globalAutoRetriedTrackId = null;
          globalIsPlaying = true;
          globalIsLoading = false;
        } else if (pState === State.Ready || pState === State.Paused || pState === 'ready' || pState === 'paused') {
          if (!autoplay) globalIsLoading = false;
        }
      } catch (e) { }

      notifySubscribers();
    } catch (error) {
      clearLoadWatchdog();
      globalIsPlaying = false;
      globalIsLoading = false;
      globalIsFetching = false;
      globalPlaybackError = 'Audio failed to load. Tap to retry.';
      notifySubscribers();
      console.error('Failed to play track:', error);
    }
  }, []);

  useEffect(() => {
    if (globalIsPlaying) {
      if (globalIsSimulating) {
        startSimulationInterval();
        stopPollingInterval();
      } else {
        stopSimulationInterval();
        // Polling is handled by useTrackPlayerProgress's own interval;
        // no manual polling loop is needed here.
      }
    } else {
      stopSimulationInterval();
      stopPollingInterval();
    }
  }, [globalIsPlaying, globalIsSimulating]);

  const pause = useCallback(async () => {
    clearLoadWatchdog();
    globalIsPlaying = false;
    globalIsLoading = false;
    setWasPlayingIntentionally(false);
    notifySubscribers();

    if (isExpoGo || globalIsSimulating) {
      return;
    }

    try {
      await runPlayerSetup();
      await TrackPlayer.pause();
    } catch (error) {
      console.error('Failed to pause track:', error);
    }
  }, []);

  const retryTrack = useCallback(async (overrideTrack?: any) => {
    const target = overrideTrack || globalCurrentTrack;
    if (!target || !isPlayableUrl(target.audioUrl)) return;
    globalPlaybackError = null;
    // Clear cached current track so play() performs a fresh reset + reload
    globalCurrentTrack = null;
    await play(target, undefined, true);
  }, [play]);

  const togglePlayback = useCallback(async () => {
    if (globalPlaybackError && globalCurrentTrack) {
      await retryTrack(globalCurrentTrack);
      return;
    }
    if (globalIsPlaying || globalIsLoading) {
      await pause();
    } else {
      globalIsLoading = true;
      globalPlaybackError = null;
      notifySubscribers();
      await play();
    }
  }, [play, pause, retryTrack]);

  const seekTo = useCallback(async (value: number) => {
    if (isExpoGo || globalIsSimulating) {
      globalSimulationPosition = value;
      notifySubscribers();
      return;
    }

    try {
      if (setupPromise) {
        await setupPromise;
      }
      await TrackPlayer.seekTo(value / 1000);
    } catch (error) {
      console.error('Failed to seek:', error);
    }
  }, []);

  const skipToNext = useCallback(async () => {
    if (globalQueue.length > 0) {
      let nextIndex = globalQueueIndex + 1;
      if (nextIndex >= globalQueue.length) {
        nextIndex = globalRepeatMode === 'playlist' ? 0 : globalQueueIndex;
      }
      if (nextIndex >= 0 && nextIndex < globalQueue.length && nextIndex !== globalQueueIndex) {
        const nextTrack = globalQueue[nextIndex];
        if (nextTrack) {
          await play(nextTrack, undefined, true);
          return;
        }
      }
      if (!isExpoGo) {
        try {
          await TrackPlayer.skipToNext();
        } catch (e) {
          if (globalRepeatMode === 'playlist') {
            try { await TrackPlayer.skip(0); } catch { }
          } else {
            try {
              await TrackPlayer.seekTo(0);
              await TrackPlayer.pause();
            } catch { }
          }
        }
      } else {
        globalSimulationPosition = 0;
        globalQueueIndex = nextIndex;
        globalCurrentTrack = globalQueue[nextIndex];
        notifySubscribers();
      }
    }
  }, [play]);

  const skipToPrevious = useCallback(async () => {
    if (globalQueue.length > 0) {
      let prevIndex = globalQueueIndex - 1;
      if (prevIndex < 0) {
        prevIndex = globalRepeatMode === 'playlist' ? globalQueue.length - 1 : 0;
      }
      if (prevIndex >= 0 && prevIndex < globalQueue.length && prevIndex !== globalQueueIndex) {
        const prevTrack = globalQueue[prevIndex];
        if (prevTrack) {
          await play(prevTrack, undefined, true);
          return;
        }
      }
      if (!isExpoGo) {
        try {
          await TrackPlayer.skipToPrevious();
        } catch (e) {
          if (globalRepeatMode === 'playlist') {
            try { await TrackPlayer.skip((await TrackPlayer.getQueue()).length - 1); } catch { }
          } else {
            try { await TrackPlayer.seekTo(0); } catch { }
          }
        }
      } else {
        globalSimulationPosition = 0;
        globalQueueIndex = prevIndex;
        globalCurrentTrack = globalQueue[prevIndex];
        notifySubscribers();
      }
    }
  }, [play]);

  const skipToTrack = useCallback(async (track: any) => {
    if (!track) return;
    await play(track, undefined, true);
  }, [play]);

  const setPlaybackRate = useCallback(async (rate: number) => {
    globalPlaybackRate = rate;
    if (!isExpoGo) {
      try {
        await TrackPlayer.setRate(rate);
      } catch (e) {
        console.warn('Failed to set rate:', e);
      }
    }
    notifySubscribers();
  }, []);

  const toggleShuffle = useCallback(() => {
    globalIsShuffle = !globalIsShuffle;
    if (globalIsShuffle) {
      if (globalQueue.length > 0) {
        if (globalOriginalQueue.length === 0) {
          globalOriginalQueue = [...globalQueue];
        }
        const currentTrack = globalCurrentTrack;
        const rest = globalOriginalQueue.filter(t => String(t.id) !== String(currentTrack?.id));
        globalQueue = currentTrack ? [currentTrack, ...shuffleArray(rest)] : shuffleArray(globalOriginalQueue);
        globalQueueIndex = currentTrack ? 0 : -1;
      }
    } else {
      if (globalOriginalQueue.length > 0) {
        globalQueue = [...globalOriginalQueue];
        const currentTrack = globalCurrentTrack;
        if (currentTrack) {
          const idx = globalQueue.findIndex(t => String(t.id) === String(currentTrack.id));
          if (idx !== -1) globalQueueIndex = idx;
        }
      }
    }
    notifySubscribers();
    (async () => {
      await syncNativeQueue();
    })();
  }, []);

  const toggleRepeat = useCallback(() => {
    globalRepeatMode = globalRepeatMode === 'off' ? 'playlist' : globalRepeatMode === 'playlist' ? 'track' : 'off';

    if (!isExpoGo) {
      (async () => {
        try {
          let nativeMode = RepeatMode.Off;
          if (globalRepeatMode === 'playlist') nativeMode = RepeatMode.Queue;
          else if (globalRepeatMode === 'track') nativeMode = RepeatMode.Track;
          await TrackPlayer.setRepeatMode(nativeMode);
        } catch (e) {
          console.error('Failed to set native repeat mode', e);
        }
      })();
    }

    notifySubscribers();
  }, []);

  const setLoopPointA = useCallback(async (timeMs?: number) => {
    let point = timeMs;
    if (point === undefined) {
      const posSec = await TrackPlayer.getPosition().catch(() => 0);
      point = Math.floor(posSec * 1000);
    }
    const newEnd = globalABLoop.end !== null && globalABLoop.end > point ? globalABLoop.end : null;
    globalABLoop = {
      ...globalABLoop,
      start: point,
      end: newEnd,
      active: point !== null && newEnd !== null && newEnd > point,
    };
    notifySubscribers();
    return point;
  }, []);

  const setLoopPointB = useCallback(async (timeMs?: number) => {
    let point = timeMs;
    if (point === undefined) {
      const posSec = await TrackPlayer.getPosition().catch(() => 0);
      point = Math.floor(posSec * 1000);
    }
    const newStart = globalABLoop.start !== null && globalABLoop.start < point ? globalABLoop.start : 0;
    globalABLoop = {
      ...globalABLoop,
      start: newStart,
      end: point,
      active: newStart !== null && point !== null && point > newStart,
    };
    notifySubscribers();
    return point;
  }, []);

  const toggleABLoop = useCallback(() => {
    if (globalABLoop.start !== null && globalABLoop.end !== null && globalABLoop.end > globalABLoop.start) {
      globalABLoop.active = !globalABLoop.active;
      notifySubscribers();
    }
  }, []);

  const clearABLoop = useCallback(() => {
    globalABLoop = {
      start: null,
      end: null,
      active: false,
    };
    notifySubscribers();
  }, []);

  const adjustLoopPointA = useCallback((deltaMs: number) => {
    if (globalABLoop.start === null) return;
    const newStart = Math.max(0, globalABLoop.start + deltaMs);
    if (globalABLoop.end !== null && newStart >= globalABLoop.end) return;
    globalABLoop = {
      ...globalABLoop,
      start: newStart,
    };
    notifySubscribers();
  }, []);

  const adjustLoopPointB = useCallback((deltaMs: number) => {
    if (globalABLoop.end === null) return;
    const newEnd = Math.max(0, globalABLoop.end + deltaMs);
    if (globalABLoop.start !== null && newEnd <= globalABLoop.start) return;
    globalABLoop = {
      ...globalABLoop,
      end: newEnd,
    };
    notifySubscribers();
  }, []);

  const isActuallyPlaying = globalIsPlaying;

  const isLoading = globalIsLoading;

  return {
    isSetupComplete: isPlayerSetup,
    isPlaying: isActuallyPlaying,
    isLoading: isLoading,
    playbackError: globalPlaybackError,
    retryTrack,
    currentTrack: globalCurrentTrack,
    queue: globalQueue,
    queueIndex: globalQueueIndex,
    isShuffle: globalIsShuffle,
    repeatMode: globalRepeatMode,
    playbackRate: globalPlaybackRate,
    abLoop: globalABLoop,
    setLoopPointA,
    setLoopPointB,
    toggleABLoop,
    clearABLoop,
    adjustLoopPointA,
    adjustLoopPointB,
    setPlaybackRate,
    play,
    pause,
    togglePlayback,
    seekTo,
    skipToNext,
    skipToPrevious,
    skipToTrack,
    toggleShuffle,
    toggleRepeat
  };
};

// All positions/durations returned by this hook are in MILLISECONDS.
// TrackPlayer native API uses seconds; we always convert on read (* 1000) and on write (/ 1000).
export const useTrackPlayerProgress = (interval = 200) => {
  const [progress, setProgress] = useState({ position: 0, duration: 0 });
  const [, forceUpdate] = useState({});

  useEffect(() => {
    const update = () => forceUpdate({});
    subscribers.add(update);
    return () => { subscribers.delete(update); };
  }, []);

  useEffect(() => {
    let mounted = true;
    let isSeekingLoop = false;
    const poll = async () => {
      try {
        // Skip polling entirely when paused — saves battery and avoids re-renders
        if (!globalIsPlaying && !globalABLoop.active && !(global as any).isReviewPlaying) return;
        if (!isPlayerSetup) return;
        const posSec = await TrackPlayer.getPosition().catch(() => 0);
        const durSec = await TrackPlayer.getDuration().catch(() => 0);
        // posMs is in milliseconds for A-B comparisons (globalABLoop uses ms)
        const posMs = posSec * 1000;

        // Auto-loop back to Point A when Point B is reached
        if (
          globalABLoop.active &&
          globalABLoop.start !== null &&
          globalABLoop.end !== null &&
          globalABLoop.end > globalABLoop.start
        ) {
          if (posMs >= globalABLoop.end && !isSeekingLoop) {
            isSeekingLoop = true;
            // globalABLoop.start is in ms; seekTo expects seconds
            await TrackPlayer.seekTo(globalABLoop.start / 1000).catch(() => { });
            await TrackPlayer.play().catch(() => { });
            setTimeout(() => { isSeekingLoop = false; }, 250);
            if (mounted) {
              // Store in seconds so the return below can multiply back to ms
              setProgress({ position: globalABLoop.start / 1000, duration: durSec });
            }
            return;
          }
        }

        if (mounted) {
          setProgress({ position: posSec, duration: durSec });
        }
      } catch (e) { }
    };
    const timer = setInterval(poll, interval);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [interval]);

  return {
    position: globalIsSimulating ? globalSimulationPosition : progress.position * 1000,
    duration: globalIsSimulating ? 240000 : progress.duration * 1000,
  };
};
