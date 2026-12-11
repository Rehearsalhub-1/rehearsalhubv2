import { useTheme } from '../context/ThemeContext';
import { api } from '../services/api';
import { DoodleBackground } from '../components/DoodleBackground';
import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  TouchableOpacity,
  View,
  Text,
  useWindowDimensions,
  Pressable,
  Animated,
  ScrollView,
  StatusBar as RNStatusBar,
  AppState,
  Alert,
  Easing } from
'react-native';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { setupNotifications } from '../lib/notifications';
import { useWebSocket } from '../hooks/useWebSocket';
import { SyncAvatar } from '../components/SyncAvatar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUser, useUserStore, useZone, useChurch } from '../hooks/useUser';
import { isHQAdmin, canAccessArchive, getHiddenFeatures, isZoneCoordinator } from '../config/roles';
import { isHQGroup } from '../config/zones';
import { useIsFocused, useNavigation } from '@react-navigation/native';

// Sidebar width follows the LIVE window size (tablet split-screen / floating windows),
// capped so it doesn't take over a full-screen tablet.
const getSidebarWidth = (windowWidth: number) => Math.min(windowWidth * 0.75, 380);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const SLIDE_IMAGES = [
  require('../../assets/image/home1.jpg'),
  require('../../assets/image/home3.png'),
  require('../../assets/image/home4.png'),
  require('../../assets/image/home5.jpg'),
  require('../../assets/image/home8.jpg'),
  require('../../assets/image/home9.jpg'),
  require('../../assets/image/home10.jpg'),
  require('../../assets/image/home1.jpg')
];

const MENU_SECTIONS = [
  {
  header: 'PERSONAL',
  items: [
  { id: 'profile', title: 'Profile', icon: 'person-circle' },
  ]

},
{
  header: 'REHEARSAL',
  items: [
  { id: 'songs', title: 'All Ministered Songs', icon: 'musical-notes' },
  { id: 'ongoing', title: 'Ongoing Rehearsal', icon: 'radio' },
  { id: 'pre-rehearsal', title: 'Pre-Rehearsals', icon: 'calendar-outline' },
  { id: 'archives', title: 'Archives', icon: 'archive' },
  { id: 'subgroups', title: 'Church', icon: 'people' },
  { id: 'submit', title: 'Submit New Song', icon: 'cloud-upload' }]

},
{
  header: 'COMPOSE',
  items:[
    { id: 'studio', title: 'Compose', icon: 'mic' },
  ]
},
{
  header: 'COMMUNITY',
  items: [
  { id: 'media', title: 'Media', icon: 'images' },
  { id: 'chat', title: 'Chat Rooms', icon: 'chatbubbles' },
  { id: 'links', title: 'Links', icon: 'link' }]
},
{
  header: 'LIBRARY',
  items: [
  { id: 'playlists', title: 'Your Playlists', icon: 'albums' }]
},

];

const CLOUD_ASSETS = [
  { uri: 'https://pub-cb7697578fcc48d3b3aeb70a47eb2f65.r2.dev/app-assets/cloud3_min.webp' }, // cloud 3 for first card
  { uri: 'https://pub-cb7697578fcc48d3b3aeb70a47eb2f65.r2.dev/app-assets/cloud2_min.webp' }, // cloud 2 for second card
  { uri: 'https://pub-cb7697578fcc48d3b3aeb70a47eb2f65.r2.dev/app-assets/cloud4_min.webp' }, // cloud 4 for third card (last card)
];

function LoopingOnceImage({ source, style, contentPosition }: { source: any; durationMs?: number; style: any; contentPosition?: any }) {
  return (
    <Image
      source={source}
      style={style}
      contentFit="cover"
      contentPosition={contentPosition || { x: 0.5, y: 0.5 }}
      priority="high"
      cachePolicy="memory-disk"
      autoplay={false}
    />
  );
}

const INITIAL_CARDS = [
  {
  id: '1',
  title: 'Ongoing Rehearsal',
  subtitle: 'Join Live Rehearsal',
  mainValue: 'LIVE',
  route: 'Rehearsal',
  durationMs: 15800,
  contentPosition: { x: 0.5, y: 0.5 },
},
{
  id: '2',
  title: 'All Ministered Songs',
  subtitle: 'Browse Songs & Multi-Parts',
  mainValue: 'SONGS',
  route: 'AllSongs',
  durationMs: 15800,
  contentPosition: { x: 0.5, y: 0.5 },
},
{
  id: '3',
  title: 'Chat Rooms',
  subtitle: 'Subgroups & Bands Chat',
  mainValue: 'CHAT',
  route: 'ChatRooms',
  durationMs: 15800,
  contentPosition: { x: 0.5, y: 0.3 },
},
{
  id: '4',
  title: 'Calendar',
  subtitle: 'Ministry Programs',
  mainValue: 'LWS',
  route: 'Calendar',
  durationMs: 15800,
  contentPosition: { x: 0.5, y: 0.5 },
},

];

export default function HomeScreen({ navigation }: any) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const sidebarWidth = getSidebarWidth(windowWidth);
  const styles = useMemo(() => getStyles(theme, insets, sidebarWidth, windowWidth), [theme, insets, sidebarWidth, windowWidth]);

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [cards, setCards] = useState([
    { ...INITIAL_CARDS[0], source: CLOUD_ASSETS[0] },
    { ...INITIAL_CARDS[1], source: CLOUD_ASSETS[1] },
    { ...INITIAL_CARDS[2], source: CLOUD_ASSETS[2] },
    { ...INITIAL_CARDS[3], source: CLOUD_ASSETS[0] },
  ]);

  const isFocused = useIsFocused();
  const [appState, setAppState] = useState(AppState.currentState);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next: any) => setAppState(next));
    return () => sub.remove();
  }, []);

  const [isSubGroupCoordinator, setIsSubGroupCoordinator] = useState(false);
  const { profile: contextProfile, signOut } = useUser();
  const { currentZone } = useZone();
  const { currentChurch } = useChurch();
  const isCurrentZoneHQ = isHQGroup(currentZone?.id);
  const userProfile = contextProfile?.raw || null;
  const user = useUserStore(s => s.user);
  const [unreadCount, setUnreadCount] = useState(0);

  const [currentSlide, setCurrentSlide] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const sidebarAnim = useRef(new Animated.Value(-sidebarWidth)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const searchPressAnim = useRef(new Animated.Value(1)).current;

  const navigateToSearch = () => {

    Animated.sequence([
    Animated.timing(searchPressAnim, {
      toValue: 0.95,
      duration: 100,
      useNativeDriver: true
    }),
    Animated.timing(searchPressAnim, {
      toValue: 1,
      duration: 100,
      useNativeDriver: true
    })]
    ).start(() => {
      navigation.navigate('Search');
    });
  };

  useEffect(() => {
    if (!isFocused) return;

    const slideTimer = setInterval(() => {
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 1000,
        useNativeDriver: true
      }).start(({ finished }) => {
        if (!finished) return; // Prevent state update if animation was interrupted
        setCurrentSlide((prev) => (prev + 1) % SLIDE_IMAGES.length);
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true
        }).start();
      });
    }, 15000); // Increased from 9000ms to 15000ms to reduce CPU usage

    return () => clearInterval(slideTimer);
  }, [isFocused, fadeAnim]);

  useEffect(() => {
    const cleanupNotifications = setupNotifications();

    const checkCoordinatorStatus = async () => {
      if (!user) return;
      try {
        const isCoordFromRole = Boolean(
          (userProfile as any)?.is_subgroup_coordinator ||
          (userProfile as any)?.role === 'subgroup_admin' ||
          (userProfile as any)?.role === 'zone_admin' ||
          (userProfile as any)?.role === 'hq_admin' ||
          (userProfile as any)?.role === 'admin' ||
          (userProfile as any)?.role === 'boss'
        );
        if (isCoordFromRole) {
          setIsSubGroupCoordinator(true);
          return;
        }
        const res = await api.subgroups.coordinated().catch(() => null);
        const isCoord = Array.isArray(res?.data) && res.data.length > 0;
        setIsSubGroupCoordinator(isCoord);
      } catch (e: any) {
        console.error('Error checking coordinator status:', e);
      }
    };

    checkCoordinatorStatus();

    return () => {
      cleanupNotifications();
    };
  }, []);

  const fetchUnreadNotifications = React.useCallback(() => {
    const uid = user?.uid;
    if (!uid) return;
    api.notifications.getAll().then(res => {
      if (res?.data && Array.isArray(res.data)) {
        const unread = res.data.filter((n: any) => !n.is_read && !n.isRead).length;
        setUnreadCount(unread);
      }
    }).catch(() => {});
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid || !isFocused) return;
    fetchUnreadNotifications();
  }, [user?.uid, isFocused, fetchUnreadNotifications]);

  useWebSocket('notifications', user?.uid || '', () => {
    fetchUnreadNotifications();
  }, Boolean(user?.uid));

  const openSidebar = () => {
    setIsSidebarOpen(true);
    Animated.parallel([
      Animated.timing(sidebarAnim, {
        toValue: 0,
        duration: 260,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
        useNativeDriver: true,
      }),
      Animated.timing(backdropAnim, {
        toValue: 1,
        duration: 260,
        useNativeDriver: true,
      }),
    ]).start();
  };

  // Keep the hidden sidebar fully off-screen when the window is resized
  useEffect(() => {
    if (!isSidebarOpen) sidebarAnim.setValue(-sidebarWidth);
  }, [sidebarWidth]);

  const closeSidebar = () => {
    Animated.parallel([
      Animated.timing(sidebarAnim, {
        toValue: -sidebarWidth,
        duration: 260,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
        useNativeDriver: true,
      }),
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 260,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setIsSidebarOpen(false);
    });
  };

  const toggleSidebar = () => {
    if (isSidebarOpen) {
      closeSidebar();
    } else {
      openSidebar();
    }
  };

  const mainScale = sidebarAnim.interpolate({
    inputRange: [-sidebarWidth, 0],
    outputRange: [1, 0.94]
  });

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <LinearGradient
        colors={theme.gradients.bgBase}
        locations={theme.gradients.bgBaseLocations}
        style={StyleSheet.absoluteFill} />
      <DoodleBackground />
      <LinearGradient
        colors={theme.gradients.bgGlow}
        locations={theme.gradients.bgGlowLocations}
        start={{ x: 0, y: 0.3 }}
        end={{ x: 1, y: 0.7 }}
        style={StyleSheet.absoluteFill} />
      {(theme.colors.background !== '#0b0514') && (
        <>
          <LinearGradient
            colors={['rgba(192, 132, 252, 0.22)', 'transparent']}
            start={{ x: 1, y: 0 }}
            end={{ x: 0.2, y: 0.8 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={['rgba(244, 63, 94, 0.12)', 'transparent']}
            start={{ x: 0, y: 1 }}
            end={{ x: 0.8, y: 0.2 }}
            style={StyleSheet.absoluteFill}
          />
        </>
      )}

      <Animated.View
        style={[
        styles.mainContent,
        {
          transform: [{ scale: mainScale }],
          borderRadius: isSidebarOpen ? 24 : 0,
          overflow: 'hidden'
        }]
        }>
        
        {/* Pinned Top Navigation Bar - Stays fixed and always visible */}
        <View style={styles.fixedHeaderRow} pointerEvents="box-none">
          <TouchableOpacity
            style={styles.menuTextLink}
            activeOpacity={0.7}
            hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
            onPress={toggleSidebar}>
            <Ionicons name="menu-outline" size={26} color={theme.colors.textPrimary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.logoContainer}
            activeOpacity={0.7}
            onPress={toggleSidebar}>
            <Image
              source={require('../../assets/logo/logo.png')}
              style={styles.headerLogo}
              contentFit="contain" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.notificationHeaderIcon}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('Notifications')}>
            <Ionicons name="notifications-outline" size={22} color={theme.colors.textPrimary} />
            {unreadCount > 0 && <View style={styles.notificationDot} />}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.profileHeaderIcon}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('Settings')}>
            <SyncAvatar 
              userId={user?.uid}
              initialAvatar={contextProfile?.avatar}
              fallbackName={contextProfile?.firstName || userProfile?.first_name || "Me"}
              size={28}
              bgColor="rgba(255,255,255,0.08)"
            />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.mainScrollView}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.mainScrollContent}>
          
            <Animated.View style={[styles.searchBarWrapper, { transform: [{ scale: searchPressAnim }] }]}>
              <BlurView intensity={30} tint="light" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
                <Pressable
                onPress={navigateToSearch}
                android_ripple={undefined}
                style={[styles.searchContainer, { backgroundColor: 'transparent', borderWidth: 0 }]}>
                
                  <Ionicons name="search" size={16} color={theme.colors.textMuted} style={styles.searchIcon} />
                  <Text style={[styles.searchPlaceholderText, { fontSize: 13, flex: 1, backgroundColor: 'transparent' }]}>
                    Search for songs, archives or rehearsals
                  </Text>
                  <TouchableOpacity style={[styles.micButton, { backgroundColor: 'transparent', borderWidth: 0 }]} activeOpacity={1}>
                    <Ionicons name="mic" size={16} color={theme.colors.textMuted} />
                  </TouchableOpacity>
                </Pressable>
              </BlurView>
            </Animated.View>

          <View style={styles.heroSection}>
            <View style={styles.floatingVideoWrapper}>
              <View style={StyleSheet.absoluteFill}>
                <Image
                  source={SLIDE_IMAGES[currentSlide]}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover" />
                
                <Animated.View style={[StyleSheet.absoluteFill, { opacity: fadeAnim }]}>
                   <Image
                    source={SLIDE_IMAGES[currentSlide]}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover" />
                </Animated.View>
              </View>
            </View>
          </View>

          <View style={styles.smallCardsContainer}>
            {cards.filter(c => {
              const hf = getHiddenFeatures(contextProfile);
              const isHQ = isHQAdmin(contextProfile) || isHQAdmin(userProfile as any);
              if (c.route === 'Rehearsal' && !isHQ && hf.hideOngoing) return false;
              return true;
            }).map((card) =>
            <TouchableOpacity
              key={card.id}
              style={styles.smallVideoWrapper}
              onPress={() => {
                if (card.route === 'Rehearsal') {
                  navigation.navigate('Rehearsal', { resetState: true, program: undefined, mode: 'zone', scope: 'zone', subgroupId: undefined });
                } else {
                  navigation.navigate(card.route, { card });
                }
              }}
              activeOpacity={0.9}>
              
                {card.source && (
                  <LoopingOnceImage
                    source={card.source}
                    durationMs={(card as any).durationMs || 8000}
                    style={[StyleSheet.absoluteFill, { opacity: 0.85 }]}
                    contentPosition={(card as any).contentPosition}
                  />
                )}
                <LinearGradient
                  colors={['rgba(11, 7, 18, 0.15)', 'rgba(11, 7, 18, 0.65)']}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  style={StyleSheet.absoluteFill}>
                
                  <View style={styles.weatherCardContent}>
                    <View style={styles.weatherCardLeft}>
                      <Text style={styles.weatherCityText} numberOfLines={1} ellipsizeMode="tail">{card.title}</Text>
                      <Text style={styles.weatherSubtext} numberOfLines={1} ellipsizeMode="tail">{card.subtitle}</Text>
                    </View>

                    <View style={styles.weatherCardRight}>
                      <Text style={styles.weatherTempText}>{card.mainValue}</Text>
                    </View>
                  </View>
                </LinearGradient>
              </TouchableOpacity>
            )}
          </View>
          
          <View style={styles.copyrightContainer}>
            <Text style={styles.copyrightText}>
              © {new Date().getFullYear()} Loveworld Singers Rehearsal Hub Portal 2.0
            </Text>
            <Text style={styles.copyrightText}>All Rights Reserved.</Text>
          </View>

          <View style={{ height: 180 }} />
        </ScrollView>

      </Animated.View>

      {/* Darkened Backdrop Overlay */}
      {isSidebarOpen && (
        <AnimatedPressable
          style={[styles.backdrop, { opacity: backdropAnim }]}
          onPress={closeSidebar}
          accessibilityRole="button"
          accessibilityLabel="Close sidebar"
        />
      )}

      {/* Slide-out Sidebar Drawer */}
      <Animated.View
        style={[
          styles.sidebar,
          { transform: [{ translateX: sidebarAnim }] }
        ]}
      >
        
        <View style={styles.sidebarSolidBg}>
          <LinearGradient
            colors={theme.gradients.bgBase}
            locations={theme.gradients.bgBaseLocations}
            style={StyleSheet.absoluteFill} />
          {/* DoodleBackground removed from sidebar - already rendered in main bg */}
          <LinearGradient
            colors={theme.gradients.bgGlow}
            locations={theme.gradients.bgGlowLocations}
            start={{ x: 0, y: 0.3 }}
            end={{ x: 0.5, y: 0.7 }}
            style={StyleSheet.absoluteFill} />
          {}
          <LinearGradient
            colors={['rgba(255,255,255,0.15)', 'transparent']}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 0 }}
            style={styles.sidebarEdgeHighlight} />

          <ScrollView
            style={styles.sidebarContent}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.sidebarScrollContent}>
            
            <View style={styles.sidebarHeader}>
              <Text style={styles.sidebarTitle}>Loveworld Singers</Text>
              <Text style={styles.sidebarSubtitle}>Rehearsal Hub Portal</Text>
            </View>

            {MENU_SECTIONS.map((section, sIndex) => {
              const hf = getHiddenFeatures(contextProfile);
              const filteredItems = section.items.filter(item => {
                if (item.id === 'pre-rehearsal') {
                  if (hf.hidePreRehearsal) return false;
                  const isHQ = isHQAdmin(contextProfile) || isHQAdmin(userProfile as any);
                  if (isHQ) return false;
                  return isZoneCoordinator(contextProfile) || isZoneCoordinator(userProfile as any) || contextProfile?.canAccessPreRehearsal === true || (userProfile as any)?.can_access_pre_rehearsal === true;
                }
                if (item.id === 'archives') {
                  // HQ Admins (President, Director, OFTP, etc.) always see Archives — check role FIRST
                  if (isHQAdmin(contextProfile) || isHQAdmin(userProfile as any)) return true;
                  // Only block non-HQ users if the feature is explicitly hidden for them
                  if (hf.hideArchives) return false;
                  return canAccessArchive(contextProfile);
                }
                const isHQ = isHQAdmin(contextProfile) || isHQAdmin(userProfile as any);
                if (item.id === 'ongoing' && !isHQ && hf.hideOngoing) return false;
                if (item.id === 'submit' && !isHQ && hf.hideSubmissions) return false;
                if (item.id === 'studio' && !isHQ && hf.hideAudioLab) return false;
                if (item.id === 'media' && !isHQ && hf.hideAudioLab) return false;
                if (item.id === 'subgroups') {
                  if (!isHQ && hf.hideSubgroups) return false;
                  return true;
                }
                return true;
              });

              if (filteredItems.length === 0) return null;

              return (
              <View key={sIndex} style={styles.sectionContainer}>
                  <Text style={filteredItems.length > 0 ? styles.sectionHeader : { height: 0 }}>{section.header}</Text>
                  {filteredItems.map((item) =>
              <TouchableOpacity
                key={item.id}
                style={item.id === 'songs' ? styles.activeMenuItem : styles.menuItem}
                activeOpacity={0.6}
                onPress={() => {
                  closeSidebar();
                  if (item.id === 'ongoing') {
                    navigation.navigate('Rehearsal', { resetState: true, program: undefined, categoryFilter: 'ongoing', mode: 'zone', scope: 'zone', subgroupId: undefined });
                  } else if (item.id === 'schedule') {
                    navigation.navigate('SongsSchedule');
                  } else if (item.id === 'pre-rehearsal') {
                    navigation.navigate('Rehearsal', { resetState: true, program: undefined, categoryFilter: 'pre-rehearsal', mode: 'zone', scope: 'zone', subgroupId: undefined });
                  } else if (item.id === 'archives') {
                    navigation.navigate('Archive');
                  } else if (item.id === 'studio') {
                    navigation.navigate('Audiolab');
                  } else if (item.id === 'songs') {
                    navigation.navigate('AllSongs');
                  } else if (item.id === 'chat') {
                    navigation.navigate('ChatRooms', { card: { source: CLOUD_ASSETS[2] } });
                  } else if (item.id === 'subgroups') {
                    navigation.navigate('Rehearsal', { 
                      mode: 'subgroup', 
                      scope: 'subgroup', 
                      subgroupId: currentChurch?.id, 
                      program: undefined,
                      categoryFilter: undefined,
                      resetState: true 
                    });
                  } else if (item.id === 'links') {
                    navigation.navigate('Links');
                  } else if (item.id === 'profile') {
                    navigation.navigate('Settings');
                  } else if (item.id === 'admin') {
                    Alert.alert('System Admin', 'Accessing Loveworld Singers Core Management Console...');
                  } else if (item.id === 'submit') {
                    navigation.navigate('SubmitSong');
                  } else if (item.id === 'lexicon') {
                    navigation.navigate('Lexicon');
                  } else if (item.id === 'media') {
                    navigation.navigate('Media');
                  } else if (item.id === 'playlists') {
                    navigation.navigate('Playlists');
                  }
                }}>
                
                    <Ionicons name={item.icon as any} size={20} color={item.id === 'songs' ? theme.colors.bottomTabIconActive : theme.colors.bottomTabIconInactive} style={styles.menuIcon} />
                    <Text style={item.id === 'songs' ? styles.activeMenuText : styles.menuText}>{item.title}</Text>
                  </TouchableOpacity>
              )}
              </View>
              );
            })}
            
            <View style={{ height: 100 }} />
          </ScrollView>

          <View style={[styles.sidebarFooter, { paddingBottom: 24 + insets.bottom }]}>
            <TouchableOpacity
              style={styles.userProfile}
              activeOpacity={0.8}
              onPress={() => {
                Alert.alert(
                  'Sign Out',
                  'Are you sure you want to sign out and return to the Login screen?',
                  [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Sign Out',
                    style: 'destructive',
                    onPress: async () => {
                      await signOut();
                      toggleSidebar();
                      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
                    }
                  }]

                );
              }}>
              
              <View style={{ marginRight: 14 }}>
                <SyncAvatar 
                  userId={user?.uid}
                  initialAvatar={contextProfile?.avatar}
                  fallbackName={contextProfile?.firstName || userProfile?.first_name || "Me"}
                  size={42}
                  bgColor="rgba(255,255,255,0.1)"
                />
              </View>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View>
                  <Text style={styles.userName}>
                    {[contextProfile?.firstName || userProfile?.first_name, contextProfile?.lastName || userProfile?.last_name].filter(Boolean).join(' ') 
                      || contextProfile?.username
                      || (user as any)?.displayName 
                      || "Rehearsal Hub User"}
                  </Text>
                  <Text style={styles.userRole}>
                    {(() => {
                      const r = (contextProfile?.role || userProfile?.role || '').toLowerCase();
                      if (r === 'president') return 'The President';
                      if (r === 'director') return 'The Director';
                      if (r === 'oftp') return 'Office of the President';
                      if (contextProfile?.role === 'hq_admin' || userProfile?.role === 'hq_admin' || contextProfile?.hasHqAccess || userProfile?.hasHqAccess) {
                        return 'HQ Admin';
                      }
                      if (contextProfile?.role === 'zone_admin' || userProfile?.role === 'zone_admin' || contextProfile?.role === 'boss' || userProfile?.role === 'boss' || contextProfile?.administration === 'Boss' || userProfile?.administration === 'Boss') {
                        return 'Zone Admin';
                      }
                      if (contextProfile?.role === 'church_coordinator' || userProfile?.role === 'church_coordinator' || contextProfile?.role === 'church_admin') {
                        return 'Church Coordinator';
                      }
                      return 'Member Account';
                    })()}
                  </Text>
                </View>
                <Ionicons name="log-out-outline" size={20} color={theme.colors.textMuted} style={{ marginRight: 8 }} />
              </View>
            </TouchableOpacity>
          </View>
        </View>
      </Animated.View>
    </View>);

}

const getStyles = (theme: any, insets?: any, sidebarWidth: number = 300, windowWidth: number = 390) => {
  const T = theme.colors;
  const topInset = Math.max(54, (insets?.top || 0) + 14);
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    overflow: 'hidden'
  },
  mainContent: {
    flex: 1
  },
  mainScrollView: {
    flex: 1
  },
  mainScrollContent: {
    paddingTop: topInset + 44,
    alignItems: 'center',
    paddingBottom: 120
  },
  heroSection: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 16
  },
  smallCardsContainer: {
    width: '100%',
    alignItems: 'center',
    gap: 8
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(0,0,0,0.65)',
    zIndex: 900,
    elevation: 900,
  },
  sidebar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    height: '100%',
    width: sidebarWidth,
    zIndex: 1000,
    elevation: 1000,
    backgroundColor: theme.colors.background,
    shadowColor: '#000',
    shadowOffset: { width: 12, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 25,
  },
  sidebarEdgeHighlight: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 3,
    zIndex: 10,
    borderLeftWidth: 1,
    borderLeftColor: theme.colors.textMuted,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  sidebarSolidBg: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: theme.colors.background,
  },
  sidebarContent: {
    flex: 1,
    width: '100%',
  },
  sidebarScrollContent: {
    paddingTop: Math.max(70, (insets?.top || 0) + 24),
    paddingHorizontal: 28,
    paddingBottom: 140,
  },
  sidebarHeader: {
    marginBottom: 40
  },
  sidebarTitle: {
    color: theme.colors.textPrimary,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -1
  },
  sidebarSubtitle: {
    color: theme.colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
    textTransform: 'uppercase',
    letterSpacing: 1
  },
  sectionContainer: {
    marginBottom: 32
  },
  sectionHeader: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 16
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    marginBottom: 4
  },
  activeMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.cardBackgroundLight,
    borderRadius: 12,
    marginLeft: -16,
    marginBottom: 4
  },
  menuIcon: {
    marginRight: 16,
    width: 24
  },
  menuText: {
    color: theme.colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.2
  },
  activeMenuText: {
    color: theme.colors.accent,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.2
  },
  sidebarFooter: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 24,
    backgroundColor: theme.colors.backgroundDark,
    borderTopWidth: 1,
    borderTopColor: theme.colors.cardBackgroundLight
  },
  userProfile: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  userName: {
    color: theme.colors.textPrimary,
    fontSize: 15,
    fontWeight: '700'
  },
  userRole: {
    color: theme.colors.textMuted,
    fontSize: 12,
    fontWeight: '500'
  },
  fixedHeaderRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: topInset + 40,
    zIndex: 25,
  },
  menuTextLink: {
    position: 'absolute',
    top: topInset,
    left: 20,
    zIndex: 30,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center'
  },
  logoContainer: {
    position: 'absolute',
    top: topInset,
    right: 96,
    width: 34,
    height: 34,
    borderRadius: 17,
    overflow: 'hidden',
    zIndex: 30,
    alignItems: 'center',
    justifyContent: 'center'
  },
  headerLogo: {
    width: '100%',
    height: '100%'
  },
  notificationHeaderIcon: {
    position: 'absolute',
    top: topInset,
    right: 56,
    zIndex: 10,
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileHeaderIcon: {
    position: 'absolute',
    top: topInset,
    right: 20,
    zIndex: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center'
  },
  notificationDot: {
    position: 'absolute',
    top: 1,
    right: 2,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ef4444',
    borderWidth: 1.5,
    borderColor: theme.colors.background,
  },
  floatingVideoWrapper: {
    width: '94%',
    maxWidth: 640,
    height: Math.min(Math.round(windowWidth * 0.48), 240),
    minHeight: 160,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: theme.colors.background,
    shadowColor: theme.colors.background,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 15,
    elevation: 20
  },
  smallVideoWrapper: {
    width: '94%',
    maxWidth: 640,
    height: Math.max(68, Math.min(Math.round(windowWidth * 0.16), 72)),
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: theme.colors.cardBackgroundLight,
    borderWidth: 1,
    borderColor: theme.colors.cardBackgroundLight
  },
  weatherCardContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20
  },
  weatherCardLeft: {
    flex: 1,
    justifyContent: 'center'
  },
  weatherCardRight: {
    alignItems: 'flex-end',
    justifyContent: 'center'
  },
  weatherCityText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.4
  },
  weatherSubtext: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2
  },
  weatherTempText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '300',
    letterSpacing: 0.8
  },

  searchBarWrapper: {
    width: '94%',
    maxWidth: 640,
    alignSelf: 'center',
    height: 38,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.cardBackgroundLight,
    marginBottom: 12,
    shadowColor: theme.colors.background,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 15,
    elevation: 10
  },
  searchBarBlur: {
    flex: 1,
    backgroundColor: 'transparent'
  },
  searchContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15
  },
  searchIcon: {
    marginRight: 10
  },
  searchPlaceholder: {
    flex: 1
  },
  searchPlaceholderText: {
    color: theme.colors.textMuted,
    fontSize: 14,
    fontWeight: '500'
  },
  micButton: {
    padding: 5
  },
  copyrightContainer: {
    width: '100%',
    alignItems: 'center',
    marginTop: 32,
    marginBottom: 8
  },
  copyrightText: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.5
  }
});
};
