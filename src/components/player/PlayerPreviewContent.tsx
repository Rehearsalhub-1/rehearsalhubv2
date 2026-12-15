import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, ScrollView, useWindowDimensions, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import RenderHtml from 'react-native-render-html';
import { ExpandableText } from './ExpandableText';
import { getConductorDocUrl, openConductorDocPreview } from '../../utils/conductorDocPreview';


export interface PlayerPreviewContentProps {
  activePreviewTab: string;
  activeTrack: any;
  songHistorySummary?: string;
  fromAllSongs?: boolean;
  isHQ?: boolean;
  contentWidth: number;
  parseMarkdown: (text: any) => string;
  isConductorGuideText: (text: string | null | undefined) => boolean;
  navigation: any;
  theme: any;
  isTablet?: boolean;
  isFetching?: boolean;
}

export const PlayerPreviewContent: React.FC<PlayerPreviewContentProps> = ({
  activePreviewTab,
  activeTrack,
  songHistorySummary,
  fromAllSongs,
  isHQ,
  contentWidth,
  parseMarkdown,
  isConductorGuideText,
  navigation,
  theme,
  isTablet: propIsTablet,
  isFetching = false,
}) => {
  if (!activeTrack) return null;

  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isTablet = (propIsTablet === true) || (windowWidth >= 768) || (windowWidth >= 600 && windowHeight >= 750) || (windowHeight >= 950);

  // Well-balanced: comfortable reading height on phone (~235px), expansive on tablet (min 380px, up to 55% screen height / 700px)
  const previewMaxHeight = isTablet ? Math.min(Math.max(Math.round(windowHeight * 0.55), 450), 700) : 235;
  const previewMinHeight = isTablet ? 380 : 110;
  const emptyMinHeight = isTablet ? 160 : 80;
  const detailsMaxHeight = isTablet ? 360 : 110;

  const resolvedConductorGuide =
    activeTrack.conductorGuide ||
    (isConductorGuideText(activeTrack.solfa) ? activeTrack.solfa : '');
  const conductorDocUrl = getConductorDocUrl(activeTrack);
  const resolvedSolfa = isConductorGuideText(activeTrack.solfa)
    ? ''
    : activeTrack.solfa || '';
  const resolvedHistory =
    songHistorySummary ||
    activeTrack.history ||
    (activeTrack.program
      ? `**Ministered at ${activeTrack.program}**\n\n- **Lead Singer:** ${
          activeTrack.leadSinger || 'Loveworld Singers'
        }\n- **Conductor:** ${activeTrack.conductor || '—'}\n- **Key:** ${
          activeTrack.key || '—'
        } · **Tempo:** ${activeTrack.tempo || '—'}\n- **Rehearsal Count:** x${
          activeTrack.rehearsalCount ?? 0
        }`
      : '');

  const tagsStyles = useMemo(() => ({
    p: { margin: 0, padding: 0 },
    strong: { color: theme.colors.accent, fontWeight: '800' as const },
    b: { color: theme.colors.accent, fontWeight: '800' as const },
  }), [theme.colors.accent]);

  const lyricsHtmlSource = useMemo(() => (
    activeTrack?.lyrics ? { html: parseMarkdown(activeTrack.lyrics) } : null
  ), [activeTrack?.lyrics, parseMarkdown]);

  const conductorHtmlSource = useMemo(() => (
    resolvedConductorGuide ? { html: parseMarkdown(resolvedConductorGuide) } : null
  ), [resolvedConductorGuide, parseMarkdown]);

  const solfaHtmlSource = useMemo(() => (
    resolvedSolfa ? { html: parseMarkdown(resolvedSolfa) } : null
  ), [resolvedSolfa, parseMarkdown]);

  const historyHtmlSource = useMemo(() => (
    resolvedHistory ? { html: parseMarkdown(resolvedHistory) } : null
  ), [resolvedHistory, parseMarkdown]);

  return (
    <>
      {activePreviewTab === 'Lyrics' && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            marginTop: 10,
            marginBottom: 20,
            paddingHorizontal: 4,
          }}
        >
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Text
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 11,
                  fontWeight: '800',
                  textTransform: 'uppercase',
                  letterSpacing: 1,
                }}
              >
                Lyrics preview
              </Text>
              {isFetching && lyricsHtmlSource && (
                <View style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  backgroundColor: 'rgba(139, 92, 246, 0.14)',
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: 'rgba(139, 92, 246, 0.25)',
                }}>
                  <ActivityIndicator size={10} color={theme.colors.accent} />
                  <Text style={{ color: theme.colors.accent, fontSize: 10, fontWeight: '700', letterSpacing: 0.3 }}>
                    Connecting...
                  </Text>
                </View>
              )}
            </View>
            {lyricsHtmlSource ? (
              <ScrollView
                key={`lyrics-${activeTrack.id}`}
                nestedScrollEnabled
                style={{ maxHeight: previewMaxHeight, minHeight: previewMinHeight }}
                contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
              >
                <RenderHtml
                  key={`lyrics-html-${activeTrack.id}-${lyricsHtmlSource.html.length}`}
                  contentWidth={contentWidth}
                  source={lyricsHtmlSource}
                  baseStyle={{ ...theme.typography.htmlBase }}
                  tagsStyles={tagsStyles}
                />
              </ScrollView>
            ) : isFetching ? (
              <View style={{ minHeight: previewMinHeight, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <ActivityIndicator size="small" color={theme.colors.accent} />
                <Text style={{ color: theme.colors.textSecondary, fontSize: 13, fontWeight: '600', letterSpacing: 0.3 }}>
                  Connecting...
                </Text>
              </View>
            ) : (
              <View style={{ minHeight: emptyMinHeight, justifyContent: 'center' }}>
                <Text style={{ color: theme.colors.textMuted, fontStyle: 'italic', fontSize: 13 }}>
                  No lyrics available.
                </Text>
              </View>
            )}
          </View>
          <TouchableOpacity
            style={{
              padding: 14,
              backgroundColor: theme.colors.cardBackgroundLight,
              borderRadius: 24,
              marginLeft: 16,
            }}
            activeOpacity={0.8}
            onPress={() => {
              navigation.navigate('Lyrics', { activeTrack, backgroundColor: '#8b5cf6' });
            }}
          >
            <Ionicons name="expand" size={22} color={theme.colors.accent} />
          </TouchableOpacity>
        </View>
      )}

      {activePreviewTab === 'Conductor' && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            marginTop: 10,
            marginBottom: 20,
            paddingHorizontal: 4,
          }}
        >
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text
                  style={{
                    color: theme.colors.textSecondary,
                    fontSize: 11,
                    fontWeight: '800',
                    textTransform: 'uppercase',
                    letterSpacing: 1,
                  }}
                >
                  Conductor preview
                </Text>
                {isFetching && conductorHtmlSource && (
                  <View style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    backgroundColor: 'rgba(139, 92, 246, 0.14)',
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: 'rgba(139, 92, 246, 0.25)',
                  }}>
                    <ActivityIndicator size={10} color={theme.colors.accent} />
                    <Text style={{ color: theme.colors.accent, fontSize: 10, fontWeight: '700', letterSpacing: 0.3 }}>
                      Connecting...
                    </Text>
                  </View>
                )}
              </View>
              {conductorDocUrl && (
                <TouchableOpacity
                  onPress={() => openConductorDocPreview(conductorDocUrl)}
                  activeOpacity={0.85}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    backgroundColor: theme.colors.accent,
                    paddingHorizontal: 11,
                    paddingVertical: 5,
                    borderRadius: 14,
                  }}
                >
                  <Ionicons name="document-text-outline" size={13} color="#FFFFFF" />
                  <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>
                    Preview Doc
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            {conductorHtmlSource ? (
              <ScrollView
                key={`conductor-${activeTrack.id}`}
                nestedScrollEnabled
                style={{ maxHeight: previewMaxHeight, minHeight: previewMinHeight }}
                contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
              >
                <RenderHtml
                  key={`conductor-html-${activeTrack.id}-${conductorHtmlSource.html.length}`}
                  contentWidth={contentWidth}
                  source={conductorHtmlSource}
                  baseStyle={{ ...theme.typography.htmlBase }}
                  tagsStyles={tagsStyles}
                />
              </ScrollView>
            ) : conductorDocUrl ? (
              <View style={{ minHeight: emptyMinHeight, justifyContent: 'center' }}>
                <TouchableOpacity
                  onPress={() => openConductorDocPreview(conductorDocUrl)}
                  activeOpacity={0.85}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    backgroundColor: 'rgba(139, 92, 246, 0.16)',
                    borderWidth: 1,
                    borderColor: 'rgba(139, 92, 246, 0.35)',
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    borderRadius: 14,
                  }}
                >
                  <Ionicons name="document-text" size={20} color={theme.colors.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
                      Open Conductor's Guide Document
                    </Text>
                    <Text style={{ color: theme.colors.textMuted, fontSize: 11, marginTop: 2 }}>
                      Tap to view web document preview
                    </Text>
                  </View>
                  <Ionicons name="open-outline" size={18} color={theme.colors.accent} />
                </TouchableOpacity>
              </View>
            ) : isFetching ? (
              <View style={{ minHeight: previewMinHeight, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <ActivityIndicator size="small" color={theme.colors.accent} />
                <Text style={{ color: theme.colors.textSecondary, fontSize: 13, fontWeight: '600', letterSpacing: 0.3 }}>
                  Connecting...
                </Text>
              </View>
            ) : (
              <View style={{ minHeight: emptyMinHeight, justifyContent: 'center' }}>
                <Text style={{ color: theme.colors.textMuted, fontStyle: 'italic', fontSize: 13 }}>
                  No conductor guide provided.
                </Text>
              </View>
            )}
          </View>
          <TouchableOpacity
            style={{
              padding: 14,
              backgroundColor: theme.colors.cardBackgroundLight,
              borderRadius: 24,
              marginLeft: 16,
            }}
            activeOpacity={0.8}
            onPress={() => {
              navigation.navigate('Conductor', { activeTrack, backgroundColor: '#8b5cf6' });
            }}
          >
            <Ionicons name="expand" size={22} color={theme.colors.accent} />
          </TouchableOpacity>
        </View>
      )}

      {activePreviewTab === 'Solfa' && (!fromAllSongs || isHQ) && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            marginTop: 10,
            marginBottom: 20,
            paddingHorizontal: 4,
          }}
        >
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Text
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 11,
                  fontWeight: '800',
                  textTransform: 'uppercase',
                  letterSpacing: 1,
                }}
              >
                Solfa preview
              </Text>
              {isFetching && solfaHtmlSource && (
                <View style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  backgroundColor: 'rgba(139, 92, 246, 0.14)',
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: 'rgba(139, 92, 246, 0.25)',
                }}>
                  <ActivityIndicator size={10} color={theme.colors.accent} />
                  <Text style={{ color: theme.colors.accent, fontSize: 10, fontWeight: '700', letterSpacing: 0.3 }}>
                    Connecting...
                  </Text>
                </View>
              )}
            </View>
            {solfaHtmlSource ? (
              <ScrollView
                key={`solfa-${activeTrack.id}`}
                nestedScrollEnabled
                style={{ maxHeight: previewMaxHeight, minHeight: previewMinHeight }}
                contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
              >
                <RenderHtml
                  key={`solfa-html-${activeTrack.id}-${solfaHtmlSource.html.length}`}
                  contentWidth={contentWidth}
                  source={solfaHtmlSource}
                  baseStyle={{ ...theme.typography.htmlBase }}
                  tagsStyles={tagsStyles}
                />
              </ScrollView>
            ) : isFetching ? (
              <View style={{ minHeight: previewMinHeight, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <ActivityIndicator size="small" color={theme.colors.accent} />
                <Text style={{ color: theme.colors.textSecondary, fontSize: 13, fontWeight: '600', letterSpacing: 0.3 }}>
                  Connecting...
                </Text>
              </View>
            ) : (
              <View style={{ minHeight: emptyMinHeight, justifyContent: 'center' }}>
                <Text style={{ color: theme.colors.textMuted, fontStyle: 'italic', fontSize: 13 }}>
                  No solfa notation available.
                </Text>
              </View>
            )}
          </View>
          <TouchableOpacity
            style={{
              padding: 14,
              backgroundColor: theme.colors.cardBackgroundLight,
              borderRadius: 24,
              marginLeft: 16,
            }}
            activeOpacity={0.8}
            onPress={() => {
              navigation.navigate('Solfa', { activeTrack, backgroundColor: '#8b5cf6' });
            }}
          >
            <Ionicons name="expand" size={22} color={theme.colors.accent} />
          </TouchableOpacity>
        </View>
      )}

      {activePreviewTab === 'History' && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            marginTop: 10,
            marginBottom: 20,
            paddingHorizontal: 4,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontSize: 11,
                fontWeight: '800',
                marginBottom: 8,
                textTransform: 'uppercase',
                letterSpacing: 1,
              }}
            >
              History preview
            </Text>
            {historyHtmlSource ? (
              <ScrollView
                nestedScrollEnabled
                style={{ maxHeight: previewMaxHeight, minHeight: previewMinHeight }}
                contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
              >
                <RenderHtml
                  contentWidth={contentWidth}
                  source={historyHtmlSource}
                  baseStyle={{ ...theme.typography.htmlBase }}
                  tagsStyles={tagsStyles}
                />
              </ScrollView>
            ) : (
              <View style={{ minHeight: emptyMinHeight, justifyContent: 'center' }}>
                <Text style={{ color: theme.colors.textMuted, fontStyle: 'italic', fontSize: 13 }}>
                  No history available.
                </Text>
              </View>
            )}
          </View>
          <TouchableOpacity
            style={{
              padding: 14,
              backgroundColor: theme.colors.cardBackgroundLight,
              borderRadius: 24,
              marginLeft: 16,
            }}
            activeOpacity={0.8}
            onPress={() => {
              navigation.navigate('History', { activeTrack, backgroundColor: '#8b5cf6' });
            }}
          >
            <Ionicons name="expand" size={22} color={theme.colors.accent} />
          </TouchableOpacity>
        </View>
      )}

      {activePreviewTab === 'Comments' && !fromAllSongs && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            marginTop: 10,
            marginBottom: 20,
            paddingHorizontal: 4,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontSize: 11,
                fontWeight: '800',
                marginBottom: 8,
                textTransform: 'uppercase',
                letterSpacing: 1,
              }}
            >
              Comments preview
            </Text>
            {(() => {
              let raw = activeTrack.comments || activeTrack.notes || (activeTrack as any).coordinatorComment;
              if (!raw) return (
                <View style={{ minHeight: emptyMinHeight, justifyContent: 'center' }}>
                  <Text style={{ color: theme.colors.textMuted, fontStyle: 'italic', fontSize: 13 }}>
                    No comments available.
                  </Text>
                </View>
              );

              if (typeof raw === 'string') {
                const trimmed = raw.trim();
                if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                  try {
                    raw = JSON.parse(trimmed);
                  } catch {}
                }
              }

              let htmlContent = '';
              if (Array.isArray(raw)) {
                if (raw.length === 0) {
                  return (
                    <View style={{ minHeight: emptyMinHeight, justifyContent: 'center' }}>
                      <Text style={{ color: theme.colors.textMuted, fontStyle: 'italic', fontSize: 13 }}>
                        No comments available.
                      </Text>
                    </View>
                  );
                }
                htmlContent = raw.map((c: any) => {
                  const author = typeof c === 'object' && c?.author ? `<strong>${c.author}:</strong> ` : '';
                  const text = typeof c === 'string' ? c : (c?.text || c?.comment || c?.content || '');
                  return `${author}${parseMarkdown(text)}`;
                }).join('<br><br>');
              } else if (typeof raw === 'object' && raw !== null) {
                const author = raw.author ? `<strong>${raw.author}:</strong> ` : '';
                const text = raw.text || raw.comment || raw.content || '';
                htmlContent = `${author}${parseMarkdown(text)}`;
              } else {
                htmlContent = parseMarkdown(String(raw));
              }

              if (!htmlContent.trim()) {
                return (
                  <View style={{ minHeight: emptyMinHeight, justifyContent: 'center' }}>
                    <Text style={{ color: theme.colors.textMuted, fontStyle: 'italic', fontSize: 13 }}>
                      No comments available.
                    </Text>
                  </View>
                );
              }

              return (
                <ScrollView
                  nestedScrollEnabled
                  style={{ maxHeight: previewMaxHeight, minHeight: previewMinHeight }}
                  contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
                >
                  <RenderHtml
                    contentWidth={contentWidth}
                    source={{ html: htmlContent }}
                    baseStyle={{ ...theme.typography.htmlBase }}
                    tagsStyles={tagsStyles}
                  />
                </ScrollView>
              );
            })()}
          </View>
          <TouchableOpacity
            style={{
              padding: 14,
              backgroundColor: theme.colors.cardBackgroundLight,
              borderRadius: 24,
              marginLeft: 16,
            }}
            activeOpacity={0.8}
            onPress={() => {
              navigation.navigate('Comments', { activeTrack, backgroundColor: '#8b5cf6' });
            }}
          >
            <Ionicons name="expand" size={22} color={theme.colors.accent} />
          </TouchableOpacity>
        </View>
      )}

      {activePreviewTab === 'Details' && !fromAllSongs && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            marginBottom: 20,
            paddingHorizontal: 4,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text
              style={{
                color: theme.colors.textSecondary,
                fontSize: 11,
                fontWeight: '800',
                marginBottom: 6,
                textTransform: 'uppercase',
                letterSpacing: 1,
              }}
            >
              Song Details
            </Text>
            <View style={{ maxHeight: detailsMaxHeight, overflow: 'hidden' }}>
              <ExpandableText
                style={{ fontSize: 13, color: theme.colors.textPrimary, fontWeight: '500' }}
              >
                <Text style={{ fontWeight: '700', color: theme.colors.accent }}>Lead: </Text>
                {activeTrack.leadSinger || 'Unknown'}
              </ExpandableText>
              <ExpandableText
                style={{ fontSize: 13, color: theme.colors.textPrimary, fontWeight: '500' }}
              >
                <Text style={{ fontWeight: '700', color: theme.colors.accent }}>Album: </Text>
                {activeTrack.program || 'Unknown'}
              </ExpandableText>
            </View>
          </View>
          <TouchableOpacity
            style={{
              padding: 14,
              backgroundColor: theme.colors.cardBackgroundLight,
              borderRadius: 24,
              marginLeft: 16,
            }}
            activeOpacity={0.8}
            onPress={() => {
              navigation.navigate('Details', { activeTrack, backgroundColor: '#8b5cf6' });
            }}
          >
            <Ionicons name="expand" size={22} color={theme.colors.accent} />
          </TouchableOpacity>
        </View>
      )}
    </>
  );
};
