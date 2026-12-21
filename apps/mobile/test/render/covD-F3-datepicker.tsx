/**
 * F3 stand-in for '@/components/standard/DatePicker': a button that answers
 * "set" with a fixed day, and one that dismisses. Use via
 * `vi.mock('@/components/standard/DatePicker', () => import('./covD-F3-datepicker'))`.
 */
import { Pressable, Text, View } from 'react-native';

type Props = {
  onChange?: (event: { type: string }, date?: Date) => void;
};

export default function DatePicker({ onChange }: Props) {
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="pick-date"
        onPress={() => onChange?.({ type: 'set' }, new Date(2026, 4, 17))}
      >
        <Text>pick</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="dismiss-date"
        onPress={() => onChange?.({ type: 'dismissed' })}
      >
        <Text>dismiss</Text>
      </Pressable>
    </View>
  );
}
