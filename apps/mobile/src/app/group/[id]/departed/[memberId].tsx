import { useLocalSearchParams } from 'expo-router';
import { DepartedResplitSheet } from '@/components/DepartedResplitSheet';
import { useGoBack } from '@/lib/navigation';

/**
 * The re-split sheet. A transparent-modal route, so every entry point that pushes it opens the sheet
 * over whatever screen it was tapped on, and a deep link renders the same content.
 */
export default function DepartedExpensesRoute() {
  const { id = '', memberId = '' } = useLocalSearchParams<{ id: string; memberId: string }>();
  const goBack = useGoBack(`/group/${id}`);
  return <DepartedResplitSheet groupId={id} memberId={memberId} onClose={goBack} />;
}
