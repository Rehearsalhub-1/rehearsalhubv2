import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export interface PlayerControlsRowProps {
  isShuffle: boolean;
  onToggleShuffle: () => void;
  onSkipPrevious: () => void;
  isLoading: boolean;
  isPlaying: boolean;
  hasAudio: boolean;
  playbackError?: string | null;
  onRetry?: () => void;
  onPlayPause: () => void;
  onSkipNext: () => void;
  repeatMode: 'off' | 'track' | 'playlist';
  onToggleRepeat: () => void;
  theme: any;
  styles: any;
}

export const PlayerControlsRow: React.FC<PlayerControlsRowProps> = ({
  isShuffle,
  onToggleShuffle,
  onSkipPrevious,
  isLoading,
  isPlaying,
  hasAudio,
  playbackError,
  onRetry,
  onPlayPause,
  onSkipNext,
  repeatMode,
  onToggleRepeat,
  theme,
  styles,
}) => {
  const [isSlowLoading, setIsSlowLoading] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setIsSlowLoading(false);
      return;
    }
    const timer = setTimeout(() => setIsSlowLoading(true), 6000);
    return () => clearTimeout(timer);
  }, [isLoading]);

  const showStatusLine = !hasAudio || Boolean(playbackError) || isLoading;

  return (
    <View>
      {showStatusLine && (
        <TouchableOpacity
          activeOpacity={playbackError || isSlowLoading ? 0.7 : 1}
          disabled={!playbackError && !isSlowLoading}
          onPress={() => {
            if ((playbackError || isSlowLoading) && onRetry) onRetry();
          }}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            marginBottom: 8,
            paddingHorizontal: 12,
          }}
        >
          {!hasAudio ? (
            <>
              <Ionicons name="volume-mute-outline" size={13} color={theme.colors.textMuted} />
              <Text style={{ fontSize: 11.5, fontWeight: '600', color: theme.colors.textMuted }}>
                No audio uploaded for this song yet
              </Text>
            </>
          ) : playbackError ? (
            <>
              <Ionicons name="alert-circle" size={14} color="#f43f5e" />
              <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#f43f5e' }}>
                {playbackError}
              </Text>
            </>
          ) : (
            <>
              <ActivityIndicator size="small" color={theme.colors.accent} style={{ transform: [{ scale: 0.75 }] }} />
              <Text style={{ fontSize: 11.5, fontWeight: '600', color: theme.colors.textSecondary }}>
                {isSlowLoading ? 'Still loading audio (slow connection) • Tap to retry' : 'Loading audio...'}
              </Text>
            </>
          )}
        </TouchableOpacity>
      )}

      <View style={styles.controlsRow}>
        {/* Shuffle */}
        <TouchableOpacity onPress={onToggleShuffle} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Ionicons name="shuffle" size={24} color={isShuffle ? theme.colors.accent : theme.colors.textPrimary} />
        </TouchableOpacity>

        {/* Previous */}
        <TouchableOpacity onPress={onSkipPrevious} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Ionicons name="play-skip-back" size={28} color={theme.colors.textPrimary} />
        </TouchableOpacity>

        {/* Play / Pause / Retry */}
        <TouchableOpacity
          style={[
            styles.playPauseBtn,
            playbackError ? { backgroundColor: '#f43f5e' } : null,
            !hasAudio ? { opacity: 0.45 } : null,
          ]}
          onPress={playbackError && onRetry ? onRetry : onPlayPause}
          activeOpacity={0.8}
        >
          {isLoading ? (
            <ActivityIndicator size="small" color={theme.colors.backgroundDark} />
          ) : playbackError ? (
            <Ionicons name="refresh" size={26} color="#ffffff" />
          ) : (
            <Ionicons
              name={!hasAudio ? 'volume-mute' : isPlaying ? 'pause' : 'play'}
              size={28}
              color={theme.colors.backgroundDark}
              style={{ marginLeft: isPlaying || !hasAudio ? 0 : 3 }}
            />
          )}
        </TouchableOpacity>

        {/* Next */}
        <TouchableOpacity onPress={onSkipNext} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Ionicons name="play-skip-forward" size={28} color={theme.colors.textPrimary} />
        </TouchableOpacity>

        {/* Repeat */}
        <TouchableOpacity onPress={onToggleRepeat} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons
              name="repeat"
              size={24}
              color={repeatMode !== 'off' ? theme.colors.accent : theme.colors.textSecondary}
            />
            {repeatMode === 'track' && (
              <View
                style={{
                  position: 'absolute',
                  backgroundColor: theme.colors.accent,
                  borderRadius: 6,
                  width: 12,
                  height: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  top: -4,
                  right: -6,
                }}
              >
                <Text style={{ color: theme.colors.backgroundDark, fontSize: 8, fontWeight: '900' }}>1</Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
};
