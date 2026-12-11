import { useLocalSearchParams } from 'expo-router';

import type { OverflowMenuItem } from '@/components/OverflowMenu';
import { CompanyDashboardScreen } from '@/components/company/dashboard/CompanyDashboardScreen';
import { VendorsTab } from '@/components/company/vendors/VendorsTab';
import { useCompanyEntries, useCompanySuspended } from '@/data/companyEntries';
import { useCompanyVendors } from '@/data/companyVendors';
import { useStrings } from '@/i18n';

/** The vendors dashboard (linked from the company bar and the More screen). */
export default function CompanyVendorsScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { t } = useStrings();
  const view = useCompanyVendors(id);
  const suspended = useCompanySuspended(id);
  const entries = useCompanyEntries(id);
  const canManage = view.canManage && !suspended;
  const menuItems: OverflowMenuItem[] = [
    {
      icon: 'person-add-outline',
      label: t.companyVendors.addVendor.replace(/^\+\s*/, ''),
      route: `/group/${id}/company-vendor-add`,
    },
    {
      icon: 'cloud-upload-outline',
      label: t.companyImport.menuRow,
      route: `/group/${id}/company-import?entity=vendor`,
    },
    {
      icon: 'business-outline',
      label: t.companyDetails.title,
      route: `/group/${id}/company-details`,
    },
  ];
  // The bar's Vendors tab wears the Overview's dashboard: the outstanding total rides on the photo.
  return (
    <VendorsTab
      groupId={id}
      frame={(card, rest) => (
        <CompanyDashboardScreen
          groupId={id}
          view={entries}
          showGear={entries.isOwner}
          menuItems={canManage ? menuItems : undefined}
          subtitle={t.companyVendors.title}
          subtitleIcon="storefront"
          bell
          hero={() => card}
        >
          {rest}
        </CompanyDashboardScreen>
      )}
    />
  );
}
