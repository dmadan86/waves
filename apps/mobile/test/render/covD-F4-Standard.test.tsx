// @vitest-environment happy-dom
import { act } from 'react';
import { Text } from 'react-native';
import { describe, expect, it, vi } from 'vitest';

import { CommitPanel, ResultCard } from '@/components/import/CommitPanels';
import { ExamplesSheet, UpsellSheet } from '@/components/import/ImportSheets';
import {
  ActionGrid,
  ActionSearch,
  ActionTileButton,
  actionTileWidth,
} from '@/components/standard/ActionGrid';
import { LargeTitle, useBarFold, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { DoneMoment, SaveMomentButton, useSaveMoment } from '@/components/standard/DoneMoment';
import {
  ListRow,
  PillButton,
  SectionHeader,
  SectionLabel,
  SegmentedPills,
  StandardCard,
  StatCard,
} from '@/components/standard/parts';
import { ScenicBody, ScenicHeader, useScenicOverlap } from '@/components/standard/ScenicHeader';
import { StakeCaptionPill, stakeColorFor } from '@/components/standard/StakePill';
import { StatusScrollView } from '@/components/standard/StatusScrollView';
import { SummaryCard } from '@/components/standard/SummaryCard';
import {
  TopSwitcherAdd,
  TopSwitcherRow,
  TopSwitcherSheet,
} from '@/components/standard/TopSwitcherSheet';
import { STRINGS_BY_LANGUAGE } from '@/i18n';

import { mount } from './covD-F4-util';

const t = STRINGS_BY_LANGUAGE.en;
const g = t.groupImport;

vi.mock('@/components/SpendingCharts', () => ({ Sparkline: () => <Text>SPARK</Text> }));

describe('import panels', () => {
  it('commit panel: running, waiting, failed', async () => {
    const onCancel = vi.fn();
    const onRetry = vi.fn();
    const snap = (phase: string, extra = {}) =>
      ({
        phase,
        groupName: 'Goa',
        groupId: null,
        targetGroupId: null,
        progress: null,
        summary: null,
        error: null,
        ...extra,
      }) as never;
    let d = await mount(
      <CommitPanel
        imp={snap('running', { progress: { done: 2, total: 4 } })}
        onCancel={onCancel}
        onRetry={onRetry}
      />,
    );
    expect(d.has(g.committing)).toBe(true);
    d = await mount(<CommitPanel imp={snap('waiting')} onCancel={onCancel} onRetry={onRetry} />);
    expect(d.has(g.waitingHint)).toBe(true);
    await d.tap(t.common.cancel);
    expect(onCancel).toHaveBeenCalled();
    d = await mount(
      <CommitPanel imp={snap('error', { error: 'Lost' })} onCancel={onCancel} onRetry={onRetry} />,
    );
    expect(d.has('Lost')).toBe(true);
    await d.tap(g.tryAgain);
    expect(onRetry).toHaveBeenCalled();
  });

  it('result card: imported with people, undo states', async () => {
    const onInvite = vi.fn();
    const onUndo = vi.fn();
    const outcome = { batchId: 'b', expenses: 3, settlements: 1, ghosts: 2 };
    let d = await mount(
      <ResultCard
        outcome={outcome}
        groupName="Goa"
        left={1}
        undo={{ phase: 'idle' }}
        undoAvailable
        onInvite={onInvite}
        onUndo={onUndo}
      />,
    );
    await d.tap(g.resultInvite);
    expect(onInvite).toHaveBeenCalled();
    await d.tap(g.undo);
    expect(onUndo).toHaveBeenCalled();
    d = await mount(
      <ResultCard
        outcome={outcome}
        groupName="Goa"
        left={0}
        undo={{ phase: 'failed', message: 'Nope' }}
        undoAvailable
        onInvite={onInvite}
        onUndo={onUndo}
      />,
    );
    expect(d.has('Nope')).toBe(true);
    d = await mount(
      <ResultCard
        outcome={outcome}
        groupName="Goa"
        left={0}
        undo={{ phase: 'working' }}
        undoAvailable
        onInvite={onInvite}
        onUndo={onUndo}
      />,
    );
    expect(d.has(g.undoing)).toBe(true);
    d = await mount(
      <ResultCard
        outcome={outcome}
        groupName="Goa"
        left={0}
        undo={{ phase: 'done', expenses: 3 }}
        undoAvailable={false}
        onInvite={onInvite}
        onUndo={onUndo}
      />,
    );
    expect(d.has(g.resultInvite)).toBe(false);
  });

  it('examples and upsell sheets', async () => {
    const onCopy = vi.fn();
    const onShare = vi.fn();
    const d = await mount(
      <ExamplesSheet visible busy={false} onShare={onShare} onCopy={onCopy} onClose={() => {}} />,
    );
    await d.tap(g.exTabSplitwise);
    expect(d.has(g.exSplitwise)).toBe(true);
    await d.tap(g.copyExample);
    expect(onCopy).toHaveBeenCalledWith(expect.any(String));
    await d.tap(g.shareTemplate);
    expect(onShare).toHaveBeenCalled();
    const onPlans = vi.fn();
    const onCsv = vi.fn();
    const u = await mount(
      <UpsellSheet visible onPlans={onPlans} onCsv={onCsv} onClose={() => {}} />,
    );
    await u.tap(g.seePlans);
    await u.tap(g.useCsv);
    expect(onPlans).toHaveBeenCalled();
    expect(onCsv).toHaveBeenCalled();
  });
});

function Saver() {
  const { done, play } = useSaveMoment();
  return (
    <>
      <SaveMomentButton
        label="Save it"
        done={done}
        variant="brand"
        onPress={() => play(() => {})}
      />
      <Text>{done ? 'DONE' : 'IDLE'}</Text>
    </>
  );
}

function Titled() {
  const [, collapse] = useCollapsingTitle();
  const fold = useBarFold(collapse);
  const none = useBarFold(undefined);
  return (
    <>
      <LargeTitle
        collapse={collapse}
        title="T"
        subtitle="Sub"
        subtitleIcon={<Text>ICON</Text>}
        padded
      />
      <LargeTitle collapse={collapse} title="T" />
      <Text>{`${typeof fold.rule} ${typeof none.rule}`}</Text>
    </>
  );
}

function Overlap() {
  return <Text>{`OVERLAP ${useScenicOverlap()}`}</Text>;
}

describe('standard parts', () => {
  it('pills, headers, cards, stat card, list rows', async () => {
    const onPress = vi.fn();
    const onChange = vi.fn();
    const d = await mount(
      <>
        <PillButton label="Month" icon="calendar" onPress={onPress} />
        <PillButton
          label="Plain"
          chevron={false}
          accessibilityLabel="Plain pill"
          onPress={onPress}
        />
        <SegmentedPills
          options={[
            { value: 'a', label: 'Alpha', icon: 'star' },
            { value: 'b', label: 'Beta' },
          ]}
          value="a"
          from="b"
          filled
          onChange={onChange}
        />
        <SectionHeader title="Head" subtitle="Sub" action={{ label: 'See all', onPress }} />
        <SectionHeader title="Head2" trailing={<Text>TRAIL</Text>} />
        <SectionLabel icon="star">Label</SectionLabel>
        <StandardCard flush>
          <Text>CARD</Text>
        </StandardCard>
        <StatCard
          label="Spent"
          lead="₹1,234"
          fraction=".50"
          accessibilityLabel="Spent 1234"
          caption="this month"
          delta={{ percent: -12, caption: 'vs last' }}
          trend={[1, 2, 3]}
        />
        <StatCard
          label="Up"
          lead="1"
          fraction=""
          accessibilityLabel="up"
          caption={<Text>NODE</Text>}
          delta={{ percent: 5, caption: 'c' }}
        />
        <ListRow
          title="Radio row"
          subtitle="s"
          accessibilityRole="radio"
          accessibilityState={{ checked: true }}
          onPress={onPress}
          trailing={<Text>T</Text>}
          divider
        />
        <ListRow
          title="Trailing press"
          amount="₹5"
          onPress={onPress}
          trailing={<Text>TR</Text>}
          compact
        />
        <ListRow title="Trailing static" trailing={<Text>TS</Text>} />
        <ListRow
          title="Pressable"
          percent={40}
          onPress={onPress}
          highlight="#eee"
          destructive
          subtitle="neg"
          subtitleNegative
        />
        <ListRow title="Static" footer={<Text>FOOT</Text>} titleAccessory={<Text>ACC</Text>} />
      </>,
    );
    await d.tap('Month');
    await d.tap('Beta');
    expect(onChange).toHaveBeenCalledWith('b');
    await d.tap('See all');
    await d.tap(/^Radio row/);
    await d.tap(/^Trailing press/);
    await d.tap(/^Pressable/);
    expect(onPress).toHaveBeenCalledTimes(5);
    expect(d.has('SPARK')).toBe(true);
    expect(d.has('↓ 12%')).toBe(true);
    expect(d.has('FOOT')).toBe(true);
  });

  it('summary card variants', async () => {
    const onTitle = vi.fn();
    const onHead = vi.fn();
    const d = await mount(
      <>
        <SummaryCard
          title="This month"
          titleHint="Pick month"
          onTitlePress={onTitle}
          subtitle="So far"
          headlineLabel="Spent"
          headline="₹900"
          onHeadlinePress={onHead}
          headlineActionLabel="Open"
          money={{ label: 'In', value: '₹1000' }}
          expense={{ label: 'Out', value: '₹900' }}
          net={{ label: 'Net', value: '₹100' }}
          negative
          footnote="Footnote"
          progress={{ ratio: 0.5, over: true }}
        />
        <SummaryCard
          title="Plain"
          headline="₹1"
          net={{ label: 'Net', value: '₹1' }}
          progress={{ ratio: 2 }}
        />
      </>,
    );
    await d.tap('Pick month');
    await d.tap('Open, ₹900');
    expect(onTitle).toHaveBeenCalled();
    expect(onHead).toHaveBeenCalled();
    expect(d.has('Footnote')).toBe(true);
  });

  it('stake pill colours and caption', async () => {
    const theme = { scheme: 'light', color: { textMuted: 'm', oweText: 'o' } } as never;
    expect(stakeColorFor(null, theme)).toBe('m');
    expect(stakeColorFor(0n, theme)).toBe('m');
    expect(stakeColorFor(5n, theme)).toBe('#2563EB');
    expect(stakeColorFor(5n, { ...(theme as object), scheme: 'dark' } as never)).toBe('#7AA2FF');
    expect(stakeColorFor(-5n, theme)).toBe('o');
    const d = await mount(<StakeCaptionPill stake={-500n} strings={t.expense} />);
    expect(d.all().length).toBeGreaterThan(0);
  });

  it('action grid, search and tiles', async () => {
    expect(actionTileWidth(400)).toBeCloseTo((400 - 32 - 24) / 4);
    expect(actionTileWidth(400, 1.3)).toBeCloseTo((400 - 32 - 16) / 3);
    const onChange = vi.fn();
    const onPress = vi.fn();
    const d = await mount(
      <>
        <ActionSearch value="" onChange={onChange} placeholder="Search actions" />
        <ActionGrid>
          <ActionTileButton
            width={80}
            label="Add"
            icon="add"
            color={'blue' as never}
            badge={{ n: 3, red: true }}
            onPress={onPress}
          />
          <ActionTileButton
            width={80}
            label="Pay"
            accessibilityLabel="Pay now"
            icon="card"
            color={'green' as never}
            badge={{ n: 1 }}
            onPress={onPress}
          />
        </ActionGrid>
      </>,
    );
    await d.input('Search actions', 'pay');
    expect(onChange).toHaveBeenCalledWith('pay');
    await d.tap('Pay now');
    expect(onPress).toHaveBeenCalled();
    expect(d.has('3')).toBe(true);
  });

  it('done moment, save morph, collapsing title, scenic header, status scroll', async () => {
    const d = await mount(
      <>
        <DoneMoment figure="₹50" />
        <DoneMoment haptic={false} />
        <Saver />
        <Titled />
        <Overlap />
        <ScenicHeader
          title="Scenic"
          subtitle="sub"
          onBack={() => {}}
          trailing={<Text>TRAIL</Text>}
          wide
        >
          <Text>KID</Text>
        </ScenicHeader>
        <ScenicHeader title="Bare" />
        <ScenicBody flush>
          <Text>BODY</Text>
        </ScenicBody>
        <ScenicBody>
          <Text>BODY2</Text>
        </ScenicBody>
        <StatusScrollView onScroll={() => {}}>
          <Text>SCROLLED</Text>
        </StatusScrollView>
      </>,
    );
    expect(d.has('₹50')).toBe(true);
    await d.tap('Save it');
    expect(d.has('DONE')).toBe(true);
    expect(d.has('Sub')).toBe(true);
    expect(d.has('Scenic')).toBe(true);
    expect(d.has('BODY2')).toBe(true);
    const scroller = Array.from(document.querySelectorAll<HTMLElement>('div')).find(
      (n) => n.textContent === 'SCROLLED' && n.scrollTop !== undefined && n.children.length > 0,
    );
    await act(async () => {
      if (scroller) {
        scroller.scrollTop = 200;
        scroller.dispatchEvent(new Event('scroll'));
      }
    });
    await new Promise((r) => setTimeout(r, 450));
  });

  it('top switcher sheet, rows and add', async () => {
    const onPress = vi.fn();
    const onSettings = vi.fn();
    const onAdd = vi.fn();
    const onClose = vi.fn();
    const d = await mount(
      <TopSwitcherSheet
        visible
        title="Spaces"
        subtitle="Pick"
        closeLabel="Close"
        onClose={onClose}
        anchorBottom={80}
      >
        <TopSwitcherRow
          row={{
            id: 'a',
            title: 'Home',
            subtitle: 'Family',
            active: true,
            badge: '3',
            hasSettings: true,
          }}
          leading={<Text>L</Text>}
          settingsLabel="Settings"
          onPress={onPress}
          onSettings={onSettings}
        />
        <TopSwitcherRow
          row={{ id: 'b', title: 'Work', active: false, badge: null }}
          leading={null}
          settingsLabel="Settings"
          onPress={onPress}
        />
        <TopSwitcherAdd label="New space" onPress={onAdd} />
      </TopSwitcherSheet>,
    );
    await d.tap('Home, Family');
    await d.tap('Settings, Home');
    await d.tap('New space');
    expect(onPress).toHaveBeenCalled();
    expect(onSettings).toHaveBeenCalled();
    expect(onAdd).toHaveBeenCalled();
    await d.tap('Close').catch(() => undefined);
    await d.rerender(
      <TopSwitcherSheet visible={false} closeLabel="Close" onClose={onClose}>
        <Text>X</Text>
      </TopSwitcherSheet>,
    );
  });
});
