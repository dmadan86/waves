/** The picture a repeating payment wears: its service's mark when it is a known one, else its category's. */

import { CategoryBadge } from '@/components/Category';
import { useStrings } from '@/i18n';
import { serviceNamed } from '@/lib/recurringPayments/catalog';

import { ServiceLogo } from './ServiceLogo';

export function PaymentMark({
  category,
  name,
  size,
  shape,
}: {
  category: string;
  name: string | null;
  size: number;
  /** The category badge's shape; a service is always a rounded tile. */
  shape?: 'circle' | 'square';
}) {
  const { t } = useStrings();
  const service = serviceNamed(name, t.recurringPay.services);
  return service ? (
    <ServiceLogo mark={service.mark} size={size} />
  ) : (
    <CategoryBadge
      category={category}
      description={name ?? undefined}
      meta={null}
      size={size}
      shape={shape}
    />
  );
}
