/**
 * "Add a member" for a Family or Couple group, as a bottom sheet (the owner's
 * design, 2026-12-12): the phone invite form, Pick from contacts, and in a
 * Family "Add a child (no phone)", which hands over to the dependents form.
 */

import { ScrollView } from 'react-native';

import { Sheet } from '@waves/ui';

import { FamilyInviteForm } from '@/components/FamilyInviteForm';
import { useStrings } from '@/i18n';

export function AddMemberSheet({
  visible,
  groupId,
  onAddChild,
  onClose,
}: {
  visible: boolean;
  groupId: string;
  onAddChild: () => void;
  onClose: () => void;
}): React.JSX.Element {
  const { t } = useStrings();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      closeLabel={t.common.close}
      style={{ maxHeight: '90%' }}
    >
      {/* Scrolls only when the waiting-invites list makes it taller than the
          screen; the form's own controls are buttons, not a list of taps. */}
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <FamilyInviteForm
          groupId={groupId}
          onAddChild={() => {
            onClose();
            onAddChild();
          }}
        />
      </ScrollView>
    </Sheet>
  );
}
