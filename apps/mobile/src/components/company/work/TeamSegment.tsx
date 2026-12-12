import Ionicons from '@expo/vector-icons/Ionicons';

import { useStrings } from '@/i18n';
import { SegmentedPills } from '@/components/standard';

export type TeamTab = 'people' | 'attendance';

/** The People | Attendance switch under the company header. */
export function TeamSegment({
  value,
  onChange,
}: {
  value: TeamTab;
  onChange: (tab: TeamTab) => void;
}) {
  const { t } = useStrings();
  const options: { value: TeamTab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { value: 'people', label: t.company.barPeople, icon: 'people' },
    { value: 'attendance', label: t.company.attendanceTitle, icon: 'person-circle' },
  ];
  return <SegmentedPills options={options} value={value} onChange={onChange} />;
}
