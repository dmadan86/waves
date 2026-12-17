import { describe, expect, it, vi } from 'vitest';
import { DetailsCard, DocumentsCard } from '@/components/wealth/RentalExtras';
import { text } from './render';
vi.mock('@/data/personalWealth', () => ({ useWealthWrites: () => ({}) }));
vi.mock('@/lib/attempt', () => ({ useAttempt: () => async (fn: () => unknown) => fn() }));
vi.mock('@/lib/amountsHidden', () => ({ usePersonalAmountsHidden: () => ({ hidden: false }) }));
vi.mock('@/components/wealth/parts', () => ({
  useWealthMoney: () => () => '$1',
  RenameSheet: () => null,
}));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => true }));
vi.mock('@/lib/dialog', () => ({
  useDialog: () => ({ choose: vi.fn(), confirm: vi.fn(), notify: vi.fn() }),
}));
vi.mock('@/lib/secretScreen', () => ({ usePreventCapture: vi.fn() }));

describe('RentalExtras detail variants', () => {
  it('shows a read-only rental with a populated note and custom fields', () => {
    const out = text(
      <DetailsCard
        prop={
          {
            address: '18 Lake Road',
            note: 'Renew in June',
            customFields: [{ label: 'Agent', value: 'Mina' }],
          } as never
        }
        tenancy={{ tenant: 'Asha', rent: 50000n } as never}
        readOnly
      />,
    );
    expect(out).toContain('18 Lake Road');
    expect(out).toContain('Renew in June');
  });
  it('renders a current tenancy, direct-call actions, and document slots', () => {
    const details = text(
      <DetailsCard
        prop={
          {
            address: '9 Garden Lane',
            currency: 'USD',
            maintenance: 24000n,
            maintenanceFrequency: 'yearly',
            customFields: [],
          } as never
        }
        tenancy={
          {
            id: 't1',
            propertyId: 'p1',
            unit: null,
            tenantName: 'Asha Rao',
            tenantPhone: '+1 212 555 0100',
            contacts: [],
            depositHeld: 50000n,
            rentFrequency: 'monthly',
            startDate: '2026-01-01',
            endDate: '2026-12-31',
            escalationPct: null,
            status: 'active',
            endedOn: null,
            depositReturned: null,
            depositKept: null,
            note: null,
            occupants: 2,
          } as never
        }
        readOnly={false}
      />,
    );
    expect(details).toContain('Asha Rao');
    expect(details).toContain('9 Garden Lane');
    const docs = text(
      <DocumentsCard
        propertyId="p1"
        region="US"
        slotNames={{ lease: 'Lease', inspection: 'Inspection' }}
        readOnly
      />,
    );
    expect(docs).toMatch(/Lease|Inspection|document/i);
  });
});
