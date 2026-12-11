/**
 * "Speak | Done" under the voice header, as Ask's chip row: two chips, the one
 * showing wears the brand fill and says it is selected ("Saved" with a clock
 * when the entry was kept to finish later). Done lists what this session has
 * added and carries a count once there are two or more.
 */

import Ionicons from '@expo/vector-icons/Ionicons';

import { Chip, iconSize, Row, useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';

export function StageStrip({
  tab,
  onTab,
  count,
  kept,
}: {
  tab: 'speak' | 'added';
  onTab: (tab: 'speak' | 'added') => void;
  /** Expenses added this session; a count shows from two. */
  count: number;
  kept?: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.voiceScreen;
  const second = kept ? s.stripSaved : s.stripAdded;
  return (
    <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
      <Chip
        label={s.stripSpeak}
        variant="brand"
        repeatable
        selected={tab === 'speak'}
        icon={(color) => <Ionicons name="mic-outline" size={iconSize.sm} color={color} />}
        onPress={() => onTab('speak')}
      />
      <Chip
        label={count >= 2 ? `${second} · ${count}` : second}
        variant="brand"
        repeatable
        selected={tab === 'added'}
        icon={(color) => (
          <Ionicons
            name={kept ? 'time-outline' : 'checkmark-done-outline'}
            size={iconSize.sm}
            color={color}
          />
        )}
        onPress={() => onTab('added')}
      />
    </Row>
  );
}
