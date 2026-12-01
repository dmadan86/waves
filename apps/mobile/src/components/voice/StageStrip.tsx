/**
 * The segmented control under the voice header: "Speak | Added" (amber "Saved" when
 * the entry was kept to finish later). It shows which step the screen is on; the
 * Added tab is this session's add, which is the card below it.
 */

import { View } from 'react-native';

import { Text, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';

export function StageStrip({ step, kept }: { step: 0 | 1; kept?: boolean }) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.voiceScreen;
  const second = kept ? s.stripSaved : s.stripAdded;
  const segment = (text: string, on: boolean, fill: string) => (
    <View
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      style={{
        flex: 1,
        minHeight: 36,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: theme.radius.pill,
        paddingHorizontal: theme.spacing.md,
        backgroundColor: on ? fill : 'transparent',
      }}
    >
      <Text
        numberOfLines={1}
        style={{
          color: on ? theme.color.onButtonPrimary : theme.color.textMuted,
          fontWeight: on ? '800' : '600',
        }}
      >
        {text}
      </Text>
    </View>
  );
  return (
    <View
      accessible
      accessibilityRole="tablist"
      accessibilityLabel={`${s.stripSpeak}, ${second}`}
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
      {segment(s.stripSpeak, step === 0, theme.color.buttonPrimary)}
      {segment(second, step === 1, kept ? theme.color.warning : theme.color.buttonPrimary)}
    </View>
  );
}
