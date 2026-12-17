// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from './harness';

beforeAll(installDom);

const group = {
  id: 'g1',
  name: 'Goa trip',
  type: 'trip',
  default_currency: 'INR',
  simplify_debts: true,
  cover_emoji: null,
  photo_path: null,
  country_code: null,
  start_date: null,
};

describe('groups page', () => {
  it('lists the signed-in person groups', async () => {
    api.handlers.allGroups = () => [group];
    const { default: Page } = await import('../../src/app/groups/page');
    mount(<Page />);
    expect(await screen.findByText(/Goa trip/)).toBeTruthy();
  });

  it('says the load failed instead of "no groups"', async () => {
    api.handlers.allGroups = () => {
      throw new Error('boom');
    };
    const { default: Page } = await import('../../src/app/groups/page');
    mount(<Page />);
    expect(
      (await screen.findAllByText(/couldn.t load|could not load|try again/i)).length,
    ).toBeGreaterThan(0);
  });
});
