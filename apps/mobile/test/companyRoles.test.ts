import { describe, expect, it } from 'vitest';

import { companyRoleActions, companyRoleLabel, roleRefusal } from '@/lib/companyRoles';

const labels = { owner: 'Owner', manager: 'Manager', employee: 'Employee', vendor: 'Vendor' };
const base = { viewerIsOwner: true, isMe: false, hasAccount: true, left: false };

describe('company role labels', () => {
  it('names every company role', () => {
    expect(companyRoleLabel('admin', labels)).toBe('Owner');
    expect(companyRoleLabel('manager', labels)).toBe('Manager');
    expect(companyRoleLabel('member', labels)).toBe('Employee');
    expect(companyRoleLabel('vendor', labels)).toBe('Vendor');
  });
});

describe('company role actions', () => {
  it('offers an owner the two roles a person does not have', () => {
    expect(companyRoleActions({ ...base, role: 'member' })).toEqual(['admin', 'manager']);
    expect(companyRoleActions({ ...base, role: 'manager' })).toEqual(['admin', 'member']);
    expect(companyRoleActions({ ...base, role: 'admin' })).toEqual(['manager', 'member']);
  });
  it('offers nothing on a vendor login, a placeholder, yourself, someone who left, or to a non-owner', () => {
    expect(companyRoleActions({ ...base, role: 'vendor' })).toEqual([]);
    expect(companyRoleActions({ ...base, hasAccount: false, role: 'member' })).toEqual([]);
    expect(companyRoleActions({ ...base, isMe: true, role: 'admin' })).toEqual([]);
    expect(companyRoleActions({ ...base, left: true, role: 'member' })).toEqual([]);
    expect(companyRoleActions({ ...base, viewerIsOwner: false, role: 'member' })).toEqual([]);
  });
});

describe('role refusals', () => {
  const text = { lastOwner: 'L', vendor: 'V', guest: 'G' };
  it('says what to do instead of a raw code', () => {
    expect(roleRefusal(new Error('LAST_ADMIN: a group keeps at least one admin'), text)).toBe('L');
    expect(roleRefusal(new Error('LAST_OWNER: make someone else an owner first'), text)).toBe('L');
    expect(roleRefusal(new Error('VENDOR_ROLE: remove the vendor'), text)).toBe('V');
    expect(roleRefusal(new Error('GHOST_CANNOT_ADMIN: no account'), text)).toBe('G');
    expect(roleRefusal(new Error('boom'), text)).toBeNull();
  });
});
