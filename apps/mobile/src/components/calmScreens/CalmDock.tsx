/**
 * The calm mode's navigation, drawn at the root in place of the tab bars: a floating white pill
 * with the place you are in (opens Spaces), the Everything grid and the mic, and a round + beside
 * it. Spaces, Everything and the Ask sheet are panels over the app (`calmDockStore`), so no route
 * changes just to open one. Hidden wherever the old bar hid (voice, camera, signed out).
 */

import { useEffect, useRef } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useGlobalSearchParams, useSegments } from 'expo-router';
import { BackHandler, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { UpdateBar } from '@/components/UpdateBar';
import { useGroups } from '@/data/hooks';
import { useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { dockPlace } from '@/lib/calmNav';
import { getCalmPanel, setCalmPanel, useCalmPanel } from '@/lib/calmDockStore';
import { router, switchTab } from '@/lib/navigation';
import { resolveTabBar } from '@/lib/tabBar';
import { useTabBarSuppressed } from '@/lib/tabBarSuppress';
import { useVoiceWarmup } from '@/lib/voiceWarmup';

import { AskSheetCalm } from './AskSheetCalm';
import { useCalmAccent, useCalmPalette } from './CalmKit';
import { EverythingPanel, SpacesPanel } from './CalmNavPanels';

/** Once per app run: with calm on, the app opens on Personal Today rather than shared Home. */
let openedOnToday = false;

function useGroupName(id: string | undefined): string | undefined {
  const groups = useGroups().data;
  return id ? groups?.find((g) => g.id === id)?.name?.trim() || undefined : undefined;
}

export function CalmDock() {
  const theme = useTheme();
  const { t } = useStrings();
  const k = t.calmScreens;
  const accent = useCalmAccent();
  const pal = useCalmPalette();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const segments = useSegments() as readonly string[];
  const params = useGlobalSearchParams<{ id?: string; space?: string }>();
  const panel = useCalmPanel();
  useVoiceWarmup();

  const { hidden } = resolveTabBar(segments, !session);
  const suppressed = useTabBarSuppressed(segments.join('/'));
  const place = dockPlace(segments, typeof params.id === 'string' ? params.id : undefined);
  const groupName = useGroupName(place.kind === 'group' ? place.id : undefined);
  const visible = !hidden && !suppressed;

  const first = useRef(false);
  useEffect(() => {
    if (!visible || openedOnToday || first.current) return;
    first.current = true;
    openedOnToday = true;
    if (place.kind === 'groups' && segments[0] === '(tabs)' && segments[1] !== 'friends') {
      switchTab('/me');
    }
  }, [visible, place.kind, segments]);

  // Back closes an open panel before it leaves the screen.
  useEffect(() => {
    if (!panel) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setCalmPanel(null);
      return true;
    });
    return () => sub.remove();
  }, [panel]);

  // A route change closes any panel (a tile that navigates already closes it; this is the safety net).
  const path = segments.join('/');
  useEffect(() => {
    if (getCalmPanel() !== 'ask') setCalmPanel(null);
  }, [path]);

  if (!visible) return null;

  const label =
    panel === 'spaces'
      ? k.dockSpaces
      : place.kind === 'today' || place.kind === 'personal'
        ? k.dockToday
        : place.kind === 'group'
          ? (groupName ?? k.dockSpaces)
          : place.kind === 'groups'
            ? t.allActions.tiles.groups
            : place.kind === 'loans'
              ? t.allActions.tiles.loans
              : k.dockSpaces;

  const circle = (size: number, bg: string) => ({
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: bg,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  });
  const voice = (): void => {
    setCalmPanel(null);
    router.push(
      place.kind === 'group'
        ? { pathname: '/voice', params: { group: place.id } }
        : { pathname: '/voice', params: { scope: 'personal' } },
    );
  };

  return (
    <>
      <UpdateBar />
      {panel === 'spaces' ? <SpacesPanel place={place} /> : null}
      {panel === 'menu' ? <EverythingPanel /> : null}
      <AskSheetCalm visible={panel === 'ask'} onClose={() => setCalmPanel(null)} />
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: insets.bottom + 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <Row
          style={{
            flex: 1,
            height: 56,
            borderRadius: 28,
            paddingHorizontal: 8,
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor:
              theme.scheme === 'dark' ? theme.color.surface : 'rgba(255,255,255,0.94)',
            ...theme.shadow.lifted,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ expanded: panel === 'spaces' }}
            hitSlop={{ top: 8, bottom: 8 }}
            onPress={() => setCalmPanel(panel === 'spaces' ? null : 'spaces')}
            style={{
              height: 40,
              maxWidth: '58%',
              borderRadius: 20,
              paddingHorizontal: 14,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              backgroundColor: theme.color.selectedFill,
            }}
          >
            <Ionicons name="reorder-three" size={iconSize.md} color={theme.color.onSelectedFill} />
            <Text
              numberOfLines={1}
              style={{
                fontWeight: '700',
                fontSize: 15,
                color: theme.color.onSelectedFill,
                flexShrink: 1,
              }}
            >
              {label}
            </Text>
            <Ionicons
              name={panel === 'spaces' ? 'chevron-down' : 'chevron-up'}
              size={14}
              color={theme.color.onSelectedFill}
            />
          </Pressable>
          <Row style={{ alignItems: 'center', gap: 6 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={k.dockToday}
              onPress={() => {
                setCalmPanel(null);
                switchTab('/me');
              }}
              style={circle(40, place.kind === 'today' ? pal.avatarBg : 'transparent')}
            >
              <Ionicons
                name={place.kind === 'today' ? 'home' : 'home-outline'}
                size={iconSize.md}
                color={theme.color.textMuted}
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={k.dockMenu}
              onPress={() => setCalmPanel(panel === 'menu' ? null : 'menu')}
              style={circle(40, panel === 'menu' ? pal.avatarBg : 'transparent')}
            >
              <Ionicons name="grid-outline" size={iconSize.md} color={theme.color.textMuted} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={k.dockVoice}
              onPress={voice}
              style={circle(44, pal.avatarBg)}
            >
              <Ionicons name="mic" size={iconSize.md} color={accent} />
            </Pressable>
          </Row>
        </Row>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={k.dockAdd}
          onPress={() => {
            setCalmPanel(null);
            if (place.kind === 'group') router.push(`/group/${place.id}/add-expense`);
            else router.push('/capture');
          }}
          style={{
            ...circle(56, theme.scheme === 'dark' ? theme.color.surface : 'rgba(255,255,255,0.94)'),
            ...theme.shadow.lifted,
          }}
        >
          <Ionicons name="add" size={iconSize.xl} color={accent} />
        </Pressable>
      </View>
    </>
  );
}
