// @vitest-environment happy-dom
import { screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';

beforeAll(installDom);

type Loader = () => Promise<{ default: React.ComponentType<Record<string, unknown>> }>;
const loaders = import.meta.glob('../../../src/app/**/page.tsx') as Record<string, Loader>;
const loaderFor = (route: string) => loaders[`../../../src/app${route}/page.tsx`]!;

async function open(route: string, search = '') {
  api.search = new URLSearchParams(search);
  const Page = (await loaderFor(route)()).default;
  return mount(<Page params={Promise.resolve(api.params)} searchParams={Promise.resolve({})} />);
}

/** What each page says once its data has arrived. */
const POPULATED: [route: string, ...visible: RegExp[]][] = [
  ['', /You get back/, /Goa trip/],
  ['/groups', /Your groups/, /Goa trip/, /3 people/],
  ['/friends', /Add a person/, /Find someone/],
  ['/activity', /Date/, /All groups/],
  ['/add', /Add expense/, /Which group\?/],
  ['/settle', /Settle up/, /Payment history/, /Cy/],
  ['/g/[groupId]', /Goa trip/, /Taxi to airport/, /3 people/],
  ['/g/[groupId]/add', /Add an expense/, /Paid with/],
  ['/g/[groupId]/expense/[expenseId]', /Dinner at Zeta/, /Split equally/, /No comments yet/],
  ['/g/[groupId]/export', /Download CSV/, /Settlements/],
  ['/g/[groupId]/import', /Import expenses/, /Choose a file/],
  ['/g/[groupId]/insights', /Food & drink/, /Month by month/],
  ['/g/[groupId]/invite', /Invite people/, /Copy link/],
  ['/g/[groupId]/itemize', /Split by item/, /Add a line/],
  ['/g/[groupId]/member/[memberId]', /On 2 bills/, /Dinner at Zeta/],
  ['/g/[groupId]/members', /Make admin/, /Not joined/],
  ['/g/[groupId]/plan', /Planned/, /No budget set/],
  ['/g/[groupId]/recap', /Trip recap/, /Biggest bill/, /Dinner at Zeta/],
  ['/g/[groupId]/recurring', /Repeating/, /Nothing repeating yet/],
  ['/g/[groupId]/recurring/edit', /Add repeating expense/, /Frequency/],
  ['/g/[groupId]/settings', /Group settings/, /What is it for/],
  ['/g/[groupId]/places', /No places yet/],
  ['/friends/[personKey]', /Across the groups you share/],
  ['/friends/add', /Add a person/, /They owe me/],
  ['/friends/find', /Find someone/],
  ['/friends/merge', /Merge people/],
  ['/new', /New group/],
  ['/join', /Paste an invite link or code/],
  ['/settings/account', /Your account/, /ana@example.com/],
  ['/settings/categories', /Tags & categories/, /New tag/],
  ['/settings/discovery', /How people find you/],
  ['/settings/export', /Export your data/],
  ['/settings/feedback', /Send feedback/],
  ['/settings/language', /Changing this reloads the page/],
  ['/settings/licenses', /Open source/],
  ['/settings/notifications', /Waves never emails you/],
  ['/settings/paying', /How people pay you/],
  ['/settings/plan', /Nothing to buy yet/],
  ['/settings/privacy', /Your controls/],
  ['/settings/redeem', /Redeem a code/],
  ['/settings/theme', /Appearance/, /Light/, /Dark/],
  ['/developers', /Developers/],
  ['/r/[code]', /This link does not work/],
];

describe('pages with data', () => {
  for (const [route, ...visible] of POPULATED) {
    it(route || '/', async () => {
      seedGroup();
      await open(route);
      for (const text of visible) {
        expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
      }
    });
  }
});

describe('pages when the api fails', () => {
  const FAILS: [route: string, RegExp][] = [
    ['/groups', /couldn.t load|could not load|try again/i],
    ['/g/[groupId]', /couldn.t load|could not load|try again|not found|went wrong/i],
    ['/settle', /couldn.t load|could not load|try again|went wrong/i],
  ];
  for (const [route, message] of FAILS) {
    it(route, async () => {
      seedGroup();
      const boom = () => {
        throw new Error('network down');
      };
      for (const k of Object.keys(api.handlers)) api.handlers[k] = boom;
      await open(route);
      expect((await screen.findAllByText(message)).length).toBeGreaterThan(0);
    });
  }
});

describe('signed out', () => {
  it('asks to sign in instead of showing the account', async () => {
    seedGroup();
    api.signedIn = false;
    await open('/groups');
    await waitFor(() => expect(document.body.textContent).not.toContain('Goa trip'));
    expect(document.body.textContent).not.toContain('ana@example.com');
    expect(screen.getAllByText(/sign in|continue with/i).length).toBeGreaterThan(0);
  });
});
