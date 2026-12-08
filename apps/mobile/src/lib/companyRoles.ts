/** Company roles on the member page: the label each role wears and the role changes an owner is offered. */

export type CompanyRole = 'admin' | 'manager' | 'member' | 'vendor';
export type RoleTarget = 'admin' | 'manager' | 'member';

interface RoleLabels {
  readonly owner: string;
  readonly manager: string;
  readonly employee: string;
  readonly vendor: string;
}

/** Owner, Manager, Employee or Vendor. An unknown role reads as Employee, the least it can be. */
export function companyRoleLabel(role: string | null | undefined, labels: RoleLabels): string {
  switch (role) {
    case 'admin':
      return labels.owner;
    case 'manager':
      return labels.manager;
    case 'vendor':
      return labels.vendor;
    default:
      return labels.employee;
  }
}

/**
 * The role changes an owner may offer on someone else's page. A vendor login and a person who has not
 * joined (no account) are offered none: the server refuses both (VENDOR_ROLE, GHOST_CANNOT_ADMIN).
 */
export function companyRoleActions(input: {
  readonly viewerIsOwner: boolean;
  readonly isMe: boolean;
  readonly hasAccount: boolean;
  readonly left: boolean;
  readonly role: string | null | undefined;
}): RoleTarget[] {
  const { viewerIsOwner, isMe, hasAccount, left, role } = input;
  if (!viewerIsOwner || isMe || !hasAccount || left || role === 'vendor') return [];
  if (role === 'admin') return ['manager', 'member'];
  if (role === 'manager') return ['admin', 'member'];
  return ['admin', 'manager'];
}

interface RefusalText {
  readonly lastOwner: string;
  readonly vendor: string;
  readonly guest: string;
}

/** A plain sentence for a role refusal the person can act on, or null to fall back to the general one. */
export function roleRefusal(caught: unknown, text: RefusalText): string | null {
  const message =
    typeof (caught as { message?: unknown } | null)?.message === 'string'
      ? (caught as { message: string }).message
      : '';
  if (/LAST_ADMIN|LAST_OWNER/.test(message)) return text.lastOwner;
  if (/VENDOR_ROLE/.test(message)) return text.vendor;
  if (/GHOST_CANNOT_ADMIN/.test(message)) return text.guest;
  return null;
}
