/**
 * The segmented control under the voice header: "Speak | Added" (amber "Saved" when
 * the entry was kept to finish later). Added lists what this session has added and
 * carries a count once there are two or more.
 */

import { Pressable, View } from 'react-native';

import { Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';

export function StageStrip({
  tab,
  onTab,
  count,
  kept,
}: {
  tab: 'speak' | 'added';
  onTab: (tab: 'speak' | 'added') => void;
  /** Expenses added this session; a badge shows from two. */
  count: number;
  kept?: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.voiceScreen;
  const second = kept ? s.stripSaved : s.stripAdded;
  const segment = (key: 'speak' | 'added', text: string, fill: string, badge?: number) => {
    const on = tab === key;
    const ink = on ? theme.color.onButtonPrimary : theme.color.textMuted;
    return (
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel={badge ? `${text}, ${badge}` : text}
        accessibilityState={{ selected: on }}
        onPress={() => onTab(key)}
        style={{
          flex: 1,
          minHeight: 40,
          flexDirection: 'row',
          gap: theme.spacing.xs,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: theme.radius.pill,
          paddingHorizontal: theme.spacing.md,
          backgroundColor: on ? fill : 'transparent',
        }}
      >
        <Text numberOfLines={1} style={{ color: ink, fontWeight: on ? '800' : '600' }}>
          {text}
        </Text>
        {badge ? (
          <View
            style={{
              minWidth: 20,
              height: 20,
              paddingHorizontal: 6,
              borderRadius: 10,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? theme.color.onButtonPrimary : theme.color.brandSoft,
            }}
          >
            <Text variant="micro" style={{ color: theme.color.brand, fontWeight: '800' }}>
              {badge}
            </Text>
          </View>
        ) : null}
      </Pressable>
    );
  };
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        alignSelf: 'center',
        width: '100%',
        maxWidth: 320,
        padding: theme.spacing.xs,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.color.surface,
        borderWidth: 1,
        borderColor: theme.color.border,
      }}
    >
      {segment('speak', s.stripSpeak, theme.color.buttonPrimary)}
      {segment(
        'added',
        second,
        kept ? theme.color.warning : theme.color.buttonPrimary,
        count >= 2 ? count : undefined,
      )}
    </View>
  );
}
