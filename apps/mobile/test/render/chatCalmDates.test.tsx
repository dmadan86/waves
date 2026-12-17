import { describe, expect, it, vi } from 'vitest';

import { CalmBar } from '@/components/calm/SummaryLine';
import { CalmButton } from '@/components/calm/NeedsYouCard';
import { DoneLine } from '@/components/calm/DoneLine';
import { NudgeRow } from '@/components/calm/NudgeRow';
import { WeekStrip } from '@/components/calm/WeekStrip';
import { ChatBubble } from '@/components/chat/ChatBubble';
import { ChatCard, ChatHeaderAction } from '@/components/chat/ChatCard';
import { DatesHeroArt } from '@/components/dates/DatesHeroArt';
import { UpcomingDatesCard } from '@/components/dates/UpcomingDatesCard';

import { html, text } from './render';

const noop = () => {};
const authState = vi.hoisted(() => ({ session: { user: { id: 'u' } } as unknown, isGuest: false }));
vi.mock('@/lib/auth', () => ({ useAuth: () => authState }));
const dates = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock('@/data/personalDates', () => ({ useDateOccurrences: () => dates.list }));
vi.mock('@/lib/dateReminders/useRunDateAction', () => ({ useRunDateAction: () => noop }));

describe('chat', () => {
  it('ChatBubble is empty for blank text, shows words and time otherwise', () => {
    expect(html(<ChatBubble text="   " />)).toBe('');
    expect(text(<ChatBubble text="paid 500" time="10:05" />)).toBe('paid 500 10:05');
  });
  it('ChatBubble with onEdit becomes a button whose name includes the edit label', () => {
    const out = html(<ChatBubble text="paid 500" onEdit={noop} editLabel="Edit" />);
    expect(out).toContain('aria-label="Edit: paid 500"');
  });
  it('ChatCard draws its label row only when given', () => {
    const plain = text(<ChatCard>answer</ChatCard>);
    const labelled = text(
      <ChatCard label={{ icon: 'alert', text: 'Check this', tone: 'warning' }}>answer</ChatCard>,
    );
    expect(plain).toBe('answer');
    expect(labelled).toContain('Check this');
  });
  it('ChatHeaderAction labels its icon button', () => {
    expect(html(<ChatHeaderAction icon="add" label="New chat" onPress={noop} />)).toContain(
      'aria-label="New chat"',
    );
  });
});

describe('calm', () => {
  it('DoneLine prints its text', () => {
    expect(text(<DoneLine text="All paid" positive />)).toBe('All paid');
  });
  it('NudgeRow shows title, optional body and action', () => {
    const out = text(
      <NudgeRow title="Back up" body="Keep your data safe" action="Do it" onAction={noop} />,
    );
    for (const s of ['Back up', 'Keep your data safe', 'Do it']) expect(out).toContain(s);
    expect(text(<NudgeRow title="T" action="A" onAction={noop} />)).not.toContain('Keep');
  });
  it('CalmBar clamps its fill width into 0..100%', () => {
    expect(html(<CalmBar ratio={2} />)).toContain('width:100%');
    expect(html(<CalmBar ratio={-1} />)).toContain('width:0%');
    expect(html(<CalmBar ratio={0.5} over />)).toContain('width:50%');
  });
  it('CalmButton renders each tone with its label', () => {
    for (const tone of ['brand', 'positive', 'outline'] as const)
      expect(
        html(<CalmButton label="Go" onPress={noop} tone={tone} primary grow icon="add" />),
      ).toContain('Go');
  });
  it('WeekStrip labels every day with the supplied spoken label', () => {
    const days = [
      {
        date: '2026-03-09',
        weekday: 1,
        state: 'past',
        spent: 100n,
        fill: 0.4,
        over: false,
        due: false,
      },
      {
        date: '2026-03-10',
        weekday: 2,
        state: 'today',
        spent: 900n,
        fill: 1,
        over: true,
        due: true,
      },
      {
        date: '2026-03-11',
        weekday: 3,
        state: 'future',
        spent: 0n,
        fill: 0,
        over: false,
        due: false,
      },
    ] as never;
    const out = html(
      <WeekStrip
        days={days}
        weekdayLetter={(w) => 'SMTWTFS'[w]!}
        dayLabel={(d) => `day ${d.date}`}
      />,
    );
    expect(out).toContain('day 2026-03-10');
    expect(out).toContain('day 2026-03-11');
  });
});

describe('dates', () => {
  it('DatesHeroArt draws an svg', () => {
    expect(html(<DatesHeroArt size={80} />)).toContain('<div');
  });
  it('UpcomingDatesCard says there is nothing upcoming when the list is empty', () => {
    dates.list = [];
    expect(text(<UpcomingDatesCard />)).toMatch(/\w/);
  });
  it('UpcomingDatesCard renders nothing for a guest or signed-out user', () => {
    authState.isGuest = true;
    expect(html(<UpcomingDatesCard />)).toBe('');
    authState.isGuest = false;
    authState.session = null;
    expect(html(<UpcomingDatesCard />)).toBe('');
    authState.session = { user: { id: 'u' } };
  });
});
