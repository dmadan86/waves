/** Every service the payment picker knows, by section. */

import { PersonalGuard } from '@/components/PersonalGuard';
import { PickerList } from '@/components/recurringPayments/PickerList';
import { useServicePicker } from '@/components/recurringPayments/useServicePicker';
import { useStrings } from '@/i18n';
import { SECTION_ORDER, SERVICES } from '@/lib/recurringPayments/catalog';

function AllServicesBody() {
  const { t } = useStrings();
  const r = t.recurringPay;
  const picker = useServicePicker();
  return (
    <PickerList
      title={r.allTitle}
      subtitle={picker.spaceName}
      search={r.search}
      labels={picker.labels}
      added={picker.added}
      sections={SECTION_ORDER.map((section) => ({
        key: section,
        title: r.sections[section],
        choices: SERVICES.filter((s) => s.section === section),
        onPick: (choice) => picker.add(SERVICES.find((s) => s.id === choice.id) ?? null),
      }))}
      onAddOwn={() => picker.add(null)}
    />
  );
}

export default function AllServicesScreen() {
  return (
    <PersonalGuard>
      <AllServicesBody />
    </PersonalGuard>
  );
}
