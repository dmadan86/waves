/** The two small drawings on Personal Home cards: a wallet with coins, a calendar with coins. Plain Views in theme tints, no image files. */

import { View } from 'react-native';

import { useTheme } from '@waves/ui';

function Coins({ size }: { size: number }) {
  const theme = useTheme();
  return (
    <View style={{ position: 'absolute', end: 0, bottom: 0, gap: 2 }}>
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={{
            width: size,
            height: size * 0.34,
            borderRadius: size,
            backgroundColor: theme.color.warning,
            borderWidth: 1,
            borderColor: theme.color.surface,
          }}
        />
      ))}
    </View>
  );
}

export function PeriodArt({ kind }: { kind: 'wallet' | 'calendar' | 'target' }) {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ width: 96, height: 72 }}
    >
      <View
        style={{
          position: 'absolute',
          end: 8,
          bottom: 0,
          width: 84,
          height: 56,
          borderRadius: 40,
          backgroundColor: theme.color.brandSoft,
        }}
      />
      {kind === 'target' ? (
        <View
          style={{
            position: 'absolute',
            start: 14,
            top: 8,
            width: 52,
            height: 52,
            borderRadius: 26,
            backgroundColor: theme.color.brand,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: theme.color.surface,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: theme.color.brand }}
            />
          </View>
        </View>
      ) : kind === 'wallet' ? (
        <>
          <View
            style={{
              position: 'absolute',
              start: 6,
              top: 16,
              width: 60,
              height: 44,
              borderRadius: 10,
              backgroundColor: theme.color.brand,
            }}
          />
          <View
            style={{
              position: 'absolute',
              start: 6,
              top: 16,
              width: 60,
              height: 14,
              borderTopLeftRadius: 10,
              borderTopRightRadius: 10,
              backgroundColor: theme.color.brandPressed,
            }}
          />
          <View
            style={{
              position: 'absolute',
              start: 52,
              top: 38,
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: theme.color.warning,
            }}
          />
        </>
      ) : (
        <>
          <View
            style={{
              position: 'absolute',
              start: 6,
              top: 6,
              width: 62,
              height: 54,
              borderRadius: 8,
              backgroundColor: theme.color.surface,
              borderWidth: 1,
              borderColor: theme.color.border,
              overflow: 'hidden',
            }}
          >
            <View style={{ height: 14, backgroundColor: theme.color.brand }} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 6 }}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <View
                  key={i}
                  style={{
                    width: 14,
                    height: 8,
                    borderRadius: 2,
                    backgroundColor: theme.color.brandSoft,
                  }}
                />
              ))}
            </View>
          </View>
        </>
      )}
      {kind === 'target' ? null : <Coins size={28} />}
    </View>
  );
}
