import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { hapticLight, iconSize, Text, useTheme } from '@waves/ui';
import { PersonAvatar, type PersonAvatarProps } from '@/components/PersonAvatar';
import { companyInk } from '@/components/company/ink';
import { withAlpha } from '@/components/company/dashboard/overviewKit';
import type { AttendanceStatus } from '@/data/companyWorkday';
import { EASE_OUT } from '@/lib/anim';
import { useReducedMotion } from '@/lib/reducedMotion';

/** One compact row: avatar, name + ID (+ leave / half-day chip) and the Present | Absent control. */
export function AttendanceRow({
  member,
  name,
  ghost,
  subtitle,
  status,
  leave,
  chip,
  hasNote,
  canEdit,
  labels,
  onMark,
  onOpen,
  divider,
}: {
  member: PersonAvatarProps['member'];
  name: string;
  ghost?: boolean;
  /** The employee ID. */
  subtitle: string;
  status: AttendanceStatus | undefined;
  /** Approved leave locks the control; applied (pending) leave only adds a chip. */
  leave: 'approved' | 'pending' | null;
  /** Half-day: neither side of the control is selected, so say so. */
  chip: string | null;
  hasNote: boolean;
  canEdit: boolean;
  labels: { present: string; absent: string; onLeave: string; leaveApplied: string; leave: string };
  onMark: (status: 'present' | 'absent') => void;
  /** Row tap: the full status sheet (half day, clear, note, statement). */
  onOpen: () => void;
  divider: boolean;
}) {
  const theme = useTheme();
  const ci = companyInk(theme);
  const chipText =
    leave === 'approved' ? labels.onLeave : leave === 'pending' ? labels.leaveApplied : chip;
  const chipColor = leave === 'approved' ? ci.blue : ci.amber;
  // The thumb slides (180 ms) under the chosen side; it is hidden for unmarked and half-day.
  const reduceMotion = useReducedMotion();
  const [box, setBox] = useState<Record<'present' | 'absent', { x: number; w: number } | null>>({
    present: null,
    absent: null,
  });
  const thumbX = useSharedValue(0);
  const thumbW = useSharedValue(0);
  const thumbShown = useSharedValue(0);
  const thumbRed = useSharedValue(0);
  const target = status === 'present' || status === 'absent' ? box[status] : null;
  useEffect(() => {
    const config = {
      duration: 180,
      easing: EASE_OUT,
      reduceMotion: reduceMotion ? ReduceMotion.Always : ReduceMotion.System,
    };
    if (target) {
      // First placement jumps; after that it slides.
      const jump = thumbW.get() === 0;
      const x = target.x - 1; // the track's 1dp border sits outside the absolute box
      thumbX.set(jump ? x : withTiming(x, config));
      thumbW.set(target.w);
    }
    thumbShown.set(withTiming(target ? 1 : 0, config));
    thumbRed.set(withTiming(status === 'absent' ? 1 : 0, config));
  }, [target, status, reduceMotion, thumbX, thumbW, thumbShown, thumbRed]);
  // Computed here: withAlpha is plain JS and cannot run on the UI thread.
  const absentTint = withAlpha(ci.red, 0.08);
  const thumbStyle = useAnimatedStyle(() => ({
    opacity: thumbShown.get(),
    width: thumbW.get(),
    transform: [{ translateX: thumbX.get() }],
    backgroundColor: interpolateColor(thumbRed.get(), [0, 1], [ci.green, absentTint]),
    borderWidth: thumbRed.get() * 1.5,
  }));
  const seg = (which: 'present' | 'absent') => {
    const on = status === which,
      green = which === 'present';
    const ink = on ? (green ? theme.color.onBrand : ci.textRed) : theme.color.text;
    return (
      <Pressable
        key={which}
        accessibilityRole="button"
        accessibilityState={{ selected: on, disabled: !canEdit }}
        disabled={!canEdit}
        onLayout={(e) => {
          const { x, width } = e.nativeEvent.layout;
          setBox((prev) =>
            prev[which]?.x === x && prev[which]?.w === width
              ? prev
              : { ...prev, [which]: { x, w: width } },
          );
        }}
        onPress={() => {
          hapticLight();
          onMark(which);
        }}
        // 32dp to look compact; the slop makes the target 44dp for a tap per person.
        hitSlop={{ top: 6, bottom: 6 }}
        style={{
          paddingHorizontal: 12,
          height: 32,
          minWidth: 62,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: theme.radius.lg,
        }}
      >
        <Text variant="caption" style={{ color: ink, fontWeight: '700' }}>
          {green ? labels.present : labels.absent}
        </Text>
      </Pressable>
    );
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={onOpen}
      onLongPress={onOpen}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderBottomWidth: divider ? StyleSheet.hairlineWidth : 0,
        borderBottomColor: theme.color.border,
      }}
    >
      <PersonAvatar member={member} name={name} ghost={ghost} size={36} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text numberOfLines={1} style={{ fontWeight: '700', flexShrink: 1 }}>
            {name}
          </Text>
          {hasNote ? (
            <Ionicons name="chatbox-ellipses" size={iconSize.sm} color={theme.color.textMuted} />
          ) : null}
        </View>
        {subtitle ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {chipText ? (
          <View
            style={{
              alignSelf: 'flex-start',
              marginTop: 2,
              paddingHorizontal: 8,
              paddingVertical: 1,
              borderRadius: theme.radius.sm,
              backgroundColor: `${chipColor}1A`,
            }}
          >
            <Text variant="micro" numberOfLines={1} style={{ color: chipColor, fontWeight: '700' }}>
              {chipText}
            </Text>
          </View>
        ) : null}
      </View>
      {leave === 'approved' ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            height: 32,
            paddingHorizontal: 12,
            borderRadius: theme.radius.lg,
            backgroundColor: theme.color.surfaceMuted,
          }}
        >
          <Ionicons name="lock-closed" size={iconSize.sm} color={theme.color.textMuted} />
          <Text variant="caption" tone="muted" style={{ fontWeight: '700' }}>
            {labels.leave}
          </Text>
        </View>
      ) : (
        <View
          style={{
            flexDirection: 'row',
            borderRadius: theme.radius.lg,
            padding: 2,
            borderWidth: 1,
            borderColor: theme.color.border,
            backgroundColor: theme.color.surfaceMuted,
          }}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              // left: 0 pins the origin to the physical left in RTL too, where the segment x is measured from.
              {
                position: 'absolute',
                left: 0,
                top: 2,
                height: 32,
                borderRadius: theme.radius.lg,
                borderColor: ci.red,
              },
              thumbStyle,
            ]}
          />
          {seg('present')}
          {seg('absent')}
        </View>
      )}
    </Pressable>
  );
}
