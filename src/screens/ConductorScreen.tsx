import { theme } from '../constants/Colors';
import { useTheme } from '../context/ThemeContext';
import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import RenderHtml from 'react-native-render-html';
import { formatLyricsHtml } from '../utils/lyricsFormatter';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { useWebSocket } from '../hooks/useWebSocket';
import { useAnnotationsAndNotes } from '../hooks/useAnnotationsAndNotes';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DoodleBackground } from '../components/DoodleBackground';
import { getConductorDocUrl, openConductorDocPreview } from '../utils/conductorDocPreview';

export default function ConductorScreen({ route, navigation }: any) {
  const { theme } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const styles = getStyles(theme);

  const { activeTrack: initialTrack, bgColor = '#825a1e' } = route.params || {};
  const paramTrack = route.params?.activeTrack;
  const [activeTrack, setActiveTrack] = useState(paramTrack || initialTrack);

  useEffect(() => {
    if (paramTrack && paramTrack.id && String(paramTrack.id) !== String(activeTrack?.id)) {
      setActiveTrack(paramTrack);
    }
  }, [paramTrack]);
  const [fontSizeModifier, setFontSizeModifier] = useState(0);
  const [isTitleExpanded, setIsTitleExpanded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('document_zoom_level').then(val => {
      if (val) setFontSizeModifier(Number(val));
    });
  }, []);

  const handleZoomOut = () => {
    setFontSizeModifier(p => {
      const n = Math.max(p - 2, -8);
      AsyncStorage.setItem('document_zoom_level', String(n));
      return n;
    });
  };

  const handleZoomIn = () => {
    setFontSizeModifier(p => {
      const n = Math.min(p + 2, 12);
      AsyncStorage.setItem('document_zoom_level', String(n));
      return n;
    });
  };

  const {
    isPrivileged,
    isAnnotationMode,
    setIsAnnotationMode,
    setShowNotesModal,
    AnnotationLayer,
    NotesModal,
    strokes,
    handleClearMyAnnotations,
    annotationTool,
    setAnnotationTool,
    selectedColor,
    setSelectedColor,
    getMyColor,
    showColorPalette,
    setShowColorPalette,
  } = useAnnotationsAndNotes(activeTrack?.id, activeTrack?.title, { isPlayer: false });

  useWebSocket(
    'songs',
    activeTrack?.id || '',
    (data: unknown) => {
      const d = (data as any)?.data || (data as any);
      if (!d) return;
      if (d.id && activeTrack?.id && String(d.id) !== String(activeTrack.id)) return;
      setActiveTrack((prev: any) => {
        if (!prev) return prev;
        if (d.id && prev.id && String(d.id) !== String(prev.id)) return prev;
        return {
          ...prev,
          conductorGuide: (d.solfas || d.conductorGuide || d.guide) !== undefined ? (d.solfas || d.conductorGuide || d.guide) : prev.conductorGuide,
          conductorDocUrl: d.conductorDocUrl !== undefined ? d.conductorDocUrl : (d.audioUrls?._conductorDocUrl ?? prev.conductorDocUrl),
          audioUrls: d.audioUrls !== undefined ? d.audioUrls : prev.audioUrls,
          key: d.key !== undefined ? d.key : prev.key,
          tempo: d.tempo !== undefined ? d.tempo : prev.tempo,
          conductor: d.conductor !== undefined ? d.conductor : prev.conductor,
          title: d.title !== undefined ? d.title : prev.title,
        };
      });
    },
    !!activeTrack?.id
  );

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={theme.gradients.bgBase}
        locations={theme.gradients.bgBaseLocations}
        style={StyleSheet.absoluteFill}
      />
      <DoodleBackground />
      <LinearGradient
        colors={theme.gradients.bgGlow}
        locations={theme.gradients.bgGlowLocations}
        start={{ x: 0, y: 0.3 }}
        end={{ x: 1, y: 0.7 }}
        style={StyleSheet.absoluteFill}
      />

      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => {
              navigation.goBack();
            }}
            style={styles.headerBtn}
          >
            <Ionicons name="chevron-down" size={28} color={theme.colors.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={{ flex: 1, marginHorizontal: 12, justifyContent: 'center', alignItems: 'center' }}
            onPress={() => setIsTitleExpanded(!isTitleExpanded)}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.headerText,
                {
                  textAlign: 'center',
                  color: '#FFFFFF',
                  fontWeight: '700',
                  textShadowColor: theme.colors.accent,
                  textShadowRadius: 6,
                  textShadowOffset: { width: 0, height: 0 },
                },
              ]}
              numberOfLines={isTitleExpanded ? undefined : 1}
              ellipsizeMode="tail"
            >
              {activeTrack?.title || "Conductor's Guide"}
            </Text>
          </TouchableOpacity>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TouchableOpacity onPress={handleZoomOut} style={{ padding: 4 }}>
              <Ionicons name="remove-circle-outline" size={22} color={theme.colors.textPrimary} />
            </TouchableOpacity>
            <Text style={{ color: theme.colors.textMuted, fontSize: 11, fontWeight: '600' }}>Zoom</Text>
            <TouchableOpacity onPress={handleZoomIn} style={{ padding: 4 }}>
              <Ionicons name="add-circle-outline" size={22} color={theme.colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.contentScroll}
          showsVerticalScrollIndicator={false}
          scrollEnabled={!isAnnotationMode}
        >
          {(() => {
            const docUrl = getConductorDocUrl(activeTrack);
            const hasGuideText = Boolean(
              activeTrack?.conductorGuide && String(activeTrack.conductorGuide).trim()
            );

            return (
              <>
                {docUrl && (
                  <View
                    style={{
                      backgroundColor: 'rgba(139, 92, 246, 0.14)',
                      borderRadius: 18,
                      padding: 16,
                      marginBottom: 22,
                      borderWidth: 1,
                      borderColor: 'rgba(139, 92, 246, 0.35)',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 12 }}>
                      <View
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 12,
                          backgroundColor: 'rgba(139, 92, 246, 0.25)',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Ionicons name="document-text" size={22} color={theme.colors.accent} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>
                          Conductor's Guide Document
                        </Text>
                        <Text style={{ color: 'rgba(255,255,255,0.65)', fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                          Tap to open in-app web preview
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      onPress={() => openConductorDocPreview(docUrl)}
                      activeOpacity={0.85}
                      style={{
                        backgroundColor: theme.colors.accent,
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        borderRadius: 12,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Ionicons name="eye-outline" size={16} color="#FFFFFF" />
                      <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' }}>
                        Preview Doc
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {hasGuideText ? (
                  <RenderHtml
                    contentWidth={windowWidth - 48}
                    source={{ html: formatLyricsHtml(activeTrack.conductorGuide) }}
                    baseStyle={{
                      ...theme.typography.htmlBase,
                      fontSize: (theme.typography.htmlBase.fontSize || 15) + fontSizeModifier,
                    }}
                    tagsStyles={{
                      p: { marginBottom: 20 },
                      div: { marginBottom: 14 },
                      strong: { color: theme.colors.accent, fontWeight: '800' },
                      b: { color: theme.colors.accent, fontWeight: '800' },
                      h1: { fontSize: 26, marginBottom: 16, fontWeight: '800' },
                      h2: { fontSize: 22, marginBottom: 16, fontWeight: '700' },
                    }}
                  />
                ) : !docUrl ? (
                  <View style={{ alignItems: 'center', justifyContent: 'center', paddingTop: 60 }}>
                    <Ionicons
                      name="musical-notes-outline"
                      size={64}
                      color="rgba(255,255,255,0.2)"
                      style={{ marginBottom: 16 }}
                    />
                    <Text style={[styles.fullTextLine, { textAlign: 'center', color: 'rgba(255,255,255,0.5)' }]}>
                      No conductor guide has been added for this song yet.
                    </Text>
                  </View>
                ) : null}
              </>
            );
          })()}
        </ScrollView>

        {AnnotationLayer}

        {isPrivileged && (
          <View
            style={{
              position: 'absolute',
              bottom: 40,
              right: 24,
              flexDirection: 'row',
              alignItems: 'flex-end',
              zIndex: 101,
              gap: 12,
            }}
            pointerEvents="box-none"
          >
            {isAnnotationMode && showColorPalette && (
              <View
                style={{
                  flexDirection: 'row',
                  gap: 10,
                  backgroundColor: 'rgba(0,0,0,0.85)',
                  padding: 8,
                  borderRadius: 24,
                  alignItems: 'center',
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.15)',
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.3,
                  shadowRadius: 4,
                  elevation: 5,
                  marginBottom: 6,
                }}
              >
                {['#ff3b30', '#34c759', '#007aff', '#ffcc00', '#af52de', '#ffffff'].map(c => {
                  const isCurrent = (selectedColor || getMyColor()) === c;
                  return (
                    <TouchableOpacity
                      key={c}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 12,
                        backgroundColor: c,
                        borderWidth: isCurrent ? 2.5 : 0,
                        borderColor: '#fff',
                        transform: [{ scale: isCurrent ? 1.15 : 1 }],
                      }}
                      onPress={() => setSelectedColor(c)}
                    />
                  );
                })}
              </View>
            )}
            <View style={{ alignItems: 'center', gap: 10 }} pointerEvents="box-none">
              {isAnnotationMode && (
                <>
                  <TouchableOpacity
                    style={{
                      backgroundColor: 'rgba(255,59,48,0.95)',
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      justifyContent: 'center',
                      alignItems: 'center',
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 2 },
                      shadowOpacity: 0.3,
                      shadowRadius: 4,
                      elevation: 5,
                    }}
                    onPress={handleClearMyAnnotations}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="trash-outline" size={20} color="#ffffff" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{
                      backgroundColor: showColorPalette ? theme.colors.accent : 'rgba(0,0,0,0.7)',
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      justifyContent: 'center',
                      alignItems: 'center',
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 2 },
                      shadowOpacity: 0.3,
                      shadowRadius: 4,
                      elevation: 5,
                      borderWidth: 1,
                      borderColor: showColorPalette ? theme.colors.accent : 'rgba(255,255,255,0.1)',
                    }}
                    onPress={() => setShowColorPalette(!showColorPalette)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="color-palette-outline" size={20} color="#ffffff" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{
                      backgroundColor: annotationTool === 'eraser' ? theme.colors.accent : 'rgba(0,0,0,0.7)',
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      justifyContent: 'center',
                      alignItems: 'center',
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 2 },
                      shadowOpacity: 0.3,
                      shadowRadius: 4,
                      elevation: 5,
                      borderWidth: 1,
                      borderColor: annotationTool === 'eraser' ? theme.colors.accent : 'rgba(255,255,255,0.1)',
                    }}
                    onPress={() => setAnnotationTool('eraser')}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons name="eraser" size={20} color="#ffffff" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{
                      backgroundColor: annotationTool === 'pen' ? theme.colors.accent : 'rgba(0,0,0,0.7)',
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      justifyContent: 'center',
                      alignItems: 'center',
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 2 },
                      shadowOpacity: 0.3,
                      shadowRadius: 4,
                      elevation: 5,
                      borderWidth: 1,
                      borderColor: annotationTool === 'pen' ? theme.colors.accent : 'rgba(255,255,255,0.1)',
                    }}
                    onPress={() => setAnnotationTool('pen')}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="create-outline" size={20} color="#ffffff" />
                  </TouchableOpacity>
                </>
              )}
              <TouchableOpacity
                style={{
                  backgroundColor: isAnnotationMode ? theme.colors.accent : 'rgba(0,0,0,0.6)',
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  justifyContent: 'center',
                  alignItems: 'center',
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.3,
                  shadowRadius: 6,
                  elevation: 8,
                  borderWidth: 1,
                  borderColor: isAnnotationMode ? theme.colors.accent : 'rgba(255,255,255,0.1)',
                }}
                onPress={() => setIsAnnotationMode(!isAnnotationMode)}
                activeOpacity={0.8}
              >
                <Ionicons name="brush" size={24} color="#ffffff" />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </SafeAreaView>
    </View>
  );
}

const getStyles = (theme: any) => {
  const T = theme.colors;
  return StyleSheet.create({
    container: {
      flex: 1,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 16,
      zIndex: 100,
    },
    headerBtn: {
      padding: 4,
    },
    headerText: {
      color: theme.colors.textPrimary,
      fontSize: 16,
      fontWeight: '700',
      letterSpacing: -0.3,
    },
    contentScroll: {
      paddingHorizontal: 24,
      paddingTop: 32,
      paddingBottom: 220,
    },
    fullTextLine: {
      ...theme.typography.bodyText,
    },
    dockedControlsContainer: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      paddingHorizontal: 24,
      paddingTop: 16,
      paddingBottom: 36,
      backgroundColor: 'rgba(0,0,0,0.4)',
      borderTopWidth: 1,
      borderTopColor: theme.colors.cardBackgroundLight,
    },
    progressContainer: {
      marginBottom: 20,
    },
    progressBar: {
      width: '100%',
      height: 4,
      backgroundColor: theme.colors.cardBackgroundLight,
      borderRadius: 2,
      marginBottom: 8,
      flexDirection: 'row',
      alignItems: 'center',
    },
    progressFill: {
      height: '100%',
      backgroundColor: theme.colors.textPrimary,
      borderRadius: 2,
    },
    progressThumb: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: theme.colors.textPrimary,
      marginLeft: -6,
    },
    timeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    timeText: {
      color: theme.colors.textMuted,
      fontSize: 12,
      fontWeight: '600',
    },
    dockedControlsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
    },
    dockedPlayPauseBtn: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: theme.colors.textPrimary,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: theme.colors.background,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.3,
      shadowRadius: 10,
      elevation: 10,
    },
  });
};
