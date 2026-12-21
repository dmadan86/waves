// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EditGroupSheetBody } from '@/components/EditGroupSheetBody';
import { EditTextSheet } from '@/components/EditTextSheet';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { EventPlanSummary } from '@/components/EventPlanSummary';
import { ExpenseFilterBar } from '@/components/ExpenseFilterBar';
import { ExpenseFilterSheet } from '@/components/ExpenseFilterSheet';
import { Language, STRINGS_BY_LANGUAGE } from '@/i18n';
import { cleanup, find, findAll, key, mount, press, type } from './covA-dom';

const report = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
vi.mock('@/lib/observability', () => ({ reportHandled: report }));
vi.mock('@/lib/navigation', () => ({ router: { replace, back: vi.fn(), push: vi.fn() } }));
vi.mock('@/components/home/HeroScene', () => ({ HeroScene: () => null }));

const en = STRINGS_BY_LANGUAGE[Language.En];

afterEach(cleanup);

describe('ErrorBoundary', () => {
  it('passes children through when nothing throws', async () => {
    const m = await mount(
      <ErrorBoundary>
        <span>fine</span>
      </ErrorBoundary>,
    );
    expect(m.text()).toContain('fine');
  });

  it('shows the fallback, reports, and resets home', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Boom = () => {
      throw new Error('boom');
    };
    const m = await mount(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(m.text()).toContain(en.errorBoundary.title);
    expect(m.text()).toContain(en.errorBoundary.body);
    expect(report).toHaveBeenCalledWith(expect.any(Error), 'render');
    await press(en.errorBoundary.action);
    expect(replace).toHaveBeenCalledWith('/');
    err.mockRestore();
  });
});

describe('ExpenseFilterBar', () => {
  it('shows a count badge and clears the search', async () => {
    const onQuery = vi.fn();
    const onOpen = vi.fn();
    const m = await mount(
      <ExpenseFilterBar
        filterCount={2}
        filterLabel="Filter"
        onOpenFilter={onOpen}
        searchLabel="Search"
        clearSearchLabel="Clear"
        query="tea"
        onQuery={onQuery}
      />,
    );
    expect(m.text()).toContain('2');
    await press('Clear');
    expect(onQuery).toHaveBeenCalledWith('');
    await type('Search', 'coffee');
    expect(onQuery).toHaveBeenCalledWith('coffee');
    await press('Filter');
    expect(onOpen).toHaveBeenCalled();
  });

  it('hides the clear button and badge when idle', async () => {
    await mount(
      <ExpenseFilterBar
        filterCount={0}
        filterLabel="Filter"
        onOpenFilter={vi.fn()}
        searchLabel="Search"
        clearSearchLabel="Clear"
        query=""
        onQuery={vi.fn()}
      />,
    );
    expect(find('Clear')).toBeNull();
  });
});

describe('EditTextSheet', () => {
  it('saves the trimmed edit and shows hint and error', async () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    const m = await mount(
      <EditTextSheet
        visible
        title="Name"
        hint="Your name"
        error="Too long"
        value="Asha"
        required
        onSave={onSave}
        onClose={onClose}
      />,
    );
    expect(m.text()).toContain('Your name');
    expect(m.text()).toContain('Too long');
    await type('Name', '  Ravi  ');
    await press(en.common.save);
    expect(onSave).toHaveBeenCalledWith('Ravi');
    await key(0, 'Enter');
    await press(en.common.cancel);
    expect(onClose).toHaveBeenCalled();
  });

  it('keeps save disabled while the value is unchanged', async () => {
    const onSave = vi.fn();
    await mount(
      <EditTextSheet visible title="Note" value="x" multiline onSave={onSave} onClose={vi.fn()} />,
    );
    expect(saveButton(en.common.save).getAttribute('aria-disabled')).toBe('true');
    await press(en.common.save);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('keeps save disabled while saving, even with a changed value', async () => {
    const onSave = vi.fn();
    const m = await mount(
      <EditTextSheet visible title="Note" value="x" multiline onSave={onSave} onClose={vi.fn()} />,
    );
    await type('Note', 'y');
    // Changed and not saving: Save is live, so the saving case below is what disables it.
    expect(saveButton(en.common.save).getAttribute('aria-disabled')).not.toBe('true');
    await m.rerender(
      <EditTextSheet
        visible
        title="Note"
        value="x"
        multiline
        saving
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );
    expect(m.text()).toContain(en.common.loading);
    expect(saveButton(en.common.loading).getAttribute('aria-disabled')).toBe('true');
    await press(en.common.loading);
    expect(onSave).not.toHaveBeenCalled();
  });
});

/** The pressable that carries this label (the Button, not its inner text node). */
function saveButton(label: string): HTMLElement {
  const el = find(label);
  if (!el) throw new Error(`no ${label} button`);
  const button = el.closest<HTMLElement>('[role="button"],button');
  if (!button) throw new Error(`${label} is not inside a button`);
  return button;
}

describe('EditGroupSheetBody', () => {
  const props = () => ({
    cover: <span>cover</span>,
    onCoverPress: vi.fn(),
    name: 'Trip',
    onNameChange: vi.fn(),
    onNameCommit: vi.fn(),
    description: '',
    onDescriptionChange: vi.fn(),
    onDescriptionCommit: vi.fn(),
    onDone: vi.fn(),
    onClose: vi.fn(),
  });

  it('wires every control for a group', async () => {
    const p = props();
    const m = await mount(<EditGroupSheetBody {...p} />);
    expect(m.text()).toContain(en.group.editGroup);
    await press(en.group.changeCover);
    expect(p.onCoverPress).toHaveBeenCalled();
    await press(en.annotate.clear);
    expect(p.onNameChange).toHaveBeenCalledWith('');
    await type(en.group.groupDescription, 'Goa');
    expect(p.onDescriptionChange).toHaveBeenCalledWith('Goa');
    await press(en.common.close);
    expect(p.onClose).toHaveBeenCalled();
    await press(findAll(en.common.done).pop()!);
    expect(p.onDone).toHaveBeenCalled();
  });

  it('uses business words for a company', async () => {
    const m = await mount(<EditGroupSheetBody {...props()} business description="d" />);
    expect(m.text()).toContain(en.company.editBusiness);
  });
});

describe('ExpenseFilterSheet', () => {
  const months = [
    { key: '2026-12', label: 'December' },
    { key: '2026-11', label: 'November' },
  ];

  it('applies a drafted scope, month and grouping', async () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    const m = await mount(
      <ExpenseFilterSheet
        visible
        onClose={onClose}
        scope="all"
        months={months}
        month={null}
        byPerson={false}
        onApply={onApply}
      />,
    );
    expect(m.text()).toContain(en.group.filterSheetTitle);
    await press(en.group.filterMine);
    await press(`${en.group.filterMonth}: ${en.group.allMonths}`);
    await press('November');
    await press(en.group.viewByPerson);
    await press(en.group.filterApply);
    expect(onApply).toHaveBeenCalledWith({ scope: 'mine', month: '2026-11', byPerson: true });
    expect(onClose).toHaveBeenCalled();
  });

  it('resets a dirty draft', async () => {
    const onApply = vi.fn();
    await mount(
      <ExpenseFilterSheet
        visible
        onClose={vi.fn()}
        scope="others"
        months={months}
        month="2026-12"
        byPerson
        onApply={onApply}
      />,
    );
    await press(en.group.filterReset);
    await press(en.group.filterApply);
    expect(onApply).toHaveBeenCalledWith({ scope: 'all', month: null, byPerson: false });
  });
});

describe('EventPlanSummary', () => {
  it('shows planned, spent and left, and switches scope', async () => {
    const m = await mount(
      <EventPlanSummary
        currency="INR"
        scopes={[
          { id: null, label: 'Whole', plannedMinor: 10000n, spentMinor: 4000n },
          { id: 'food', label: 'Food', plannedMinor: 1000n, spentMinor: 5000n },
          { id: 'none', label: 'Bare', plannedMinor: 0n, spentMinor: 300n },
        ]}
      />,
    );
    expect(m.text()).toContain(en.planned);
    expect(m.text()).toContain(en.eventOrganizer.statLeft);
    await press('Food');
    expect(m.text()).toContain(en.eventOrganizer.statOver);
    await press('Bare');
    expect(m.text()).toContain(en.eventOrganizer.noBudgetSet);
  });
});

describe('EventPlanHeader', () => {
  it('titles the plan and goes back', async () => {
    const { EventPlanHeader } = await import('@/components/EventPlanSummary');
    const m = await mount(<EventPlanHeader />);
    expect(m.text()).toContain(en.plan);
    expect(m.text()).toContain(en.eventOrganizer.planSubtitle);
    await press(en.common.back);
  });
});
