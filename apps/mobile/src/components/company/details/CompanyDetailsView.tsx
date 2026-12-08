import { useState } from 'react';

import { emptyDetails } from '../../../../../../packages/core/src/company/details';

import { CompanyDetailsSections } from '@/components/company/details/CompanyDetailsSections';
import { DetailsCard } from '@/components/company/details/DetailsCard';
import { DetailsForm } from '@/components/company/details/DetailsForm';
import {
  useCompanyCard,
  useSetCompanyCard,
  useSetVendorCard,
  useVendorCard,
  useBankNotice,
} from '@/data/companyDetails';
import { useCompanyVendors } from '@/data/companyVendors';
import { useGroup } from '@/data/hooks';
import { deviceSupportsUpi, useStrings } from '@/i18n';
import { indianFormats } from '@/lib/indianFormats';

export function DetailsScreenBody({ groupId, vendorId }: { groupId: string; vendorId?: string }) {
  const { t } = useStrings();
  const vendors = useCompanyVendors(groupId);
  const vendor = vendorId ? vendors.vendors.find((item) => item.id === vendorId) : undefined;
  const companyView = useCompanyCard(groupId);
  const vendorView = useVendorCard(groupId, vendorId ?? '');
  const view = vendorId ? vendorView : companyView;
  const companySave = useSetCompanyCard(groupId);
  const vendorSave = useSetVendorCard(groupId, vendorId ?? '');
  const notice = useBankNotice(view);
  const [editing, setEditing] = useState(false);
  const title = vendor?.name ?? t.companyDetails.title;
  const { group } = useGroup(groupId);
  const india = indianFormats(group.data?.default_currency, deviceSupportsUpi());
  return (
    <>
      {vendorId ? null : (
        <CompanyDetailsSections
          groupId={groupId}
          card={view.card}
          canEdit={view.canEdit}
          onEdit={() => setEditing(true)}
          india={india}
        />
      )}
      <DetailsCard
        title={title}
        shareTitle={title}
        card={view.card}
        canEdit={view.canEdit}
        onEdit={() => setEditing(true)}
        notice={{ show: notice.show, onNoted: notice.markNoted }}
      />
      {/* Mounted only while editing, so each edit starts from the saved card. */}
      {editing ? (
        <DetailsForm
          visible
          onClose={() => setEditing(false)}
          initial={view.card?.values ?? emptyDetails()}
          title={title}
          india={india}
          onSave={(values) =>
            vendorId ? vendorSave.mutateAsync(values) : companySave.mutateAsync(values)
          }
        />
      ) : null}
    </>
  );
}
