/**
 * The chat composer of Ask Waves, pinned under the thread: a compact wave over
 * it while the mic is open, then "Type instead" and the mic button in one row.
 * While typing, the row is the standard typed composer (its own mic button goes
 * back to speaking). Safe-area padding is the footer's business, below this.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { iconSize, Text, useTheme } from '@waves/ui';

import type { MicMode } from './FloatingMicrophone';
import { WavesListening } from './WavesListening';

const MIC_ICON: Record<MicMode, keyof typeof Ionicons.glyphMap> = {
  start: 'mic',
  stop: 'stop',
  busy: 'ellipsis-horizontal',
  retry: 'refresh',
};

export function AskComposerBar({
  micMode,
  micLabel,
  onMic,
  typeLabel,
  onType,
  level,
  typing,
  composer,
}: {
  micMode: MicMode;
  micLabel: string;
  onMic: () => void;
  typeLabel: string;
  onType: () => void;
  /** The mic's level while it is open: draws the wave. */
  level?: SharedValue<number> | null;
  typing: boolean;
  /** The typed composer, shown in place of the row while typing. */
  composer: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: theme.spacing.lg,
        paddingTop: theme.spacing.xs,
        borderTopWidth: 1,
        borderTopColor: theme.color.border,
        backgroundColor: theme.color.bg,
      }}
    >
      {typing ? (
        composer
      ) : (
        <>
          {level && micMode === 'stop' ? <WavesListening level={level} height={56} /> : null}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.md,
              paddingVertical: theme.spacing.sm,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={typeLabel}
              onPress={onType}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 48,
                justifyContent: 'center',
                paddingHorizontal: theme.spacing.lg,
                borderRadius: theme.radius.pill,
                borderWidth: 1,
                borderColor: theme.color.border,
                backgroundColor: theme.color.surface,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text tone="muted">{typeLabel}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={micLabel}
              disabled={micMode === 'busy'}
              onPress={onMic}
              style={({ pressed }) => ({
                width: 52,
                height: 52,
                borderRadius: 26,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.brand,
                opacity: pressed || micMode === 'busy' ? 0.7 : 1,
              })}
            >
              <Ionicons name={MIC_ICON[micMode]} size={iconSize.base} color={theme.color.onBrand} />
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}
