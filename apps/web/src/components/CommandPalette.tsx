'use client';

/**
 * Cmd/Ctrl+K. Actions and destinations are instant; groups, people and recent
 * expenses arrive from `paletteData` (one cached fetch). Combobox pattern:
 * focus stays in the input, arrows move the active option, Enter opens it.
 */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';

import { Dialog } from '@/components/Dialog';
import { shellStrings } from '@/i18n-shell';
import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { paletteData, type PaletteData } from '@/lib/paletteData';
import { usePurposes } from '@/lib/purposes';
import { filterItems, type PaletteItem } from '@/lib/paletteSearch';
import { webHidden } from '@/lib/webFeatures';

export function CommandPalette({
  open,
  onClose,
  profileId,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
}) {
  const { t, language } = useStrings();
  const s = shellStrings(language);
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [data, setData] = useState<PaletteData | null>(null);
  const { showBusiness } = usePurposes(profileId);

  useEffect(() => {
    if (!open) return;
    let live = true;
    paletteData(profileId)
      .then((d) => live && setData(d))
      .catch(() => live && setData({ groups: [], people: [], expenses: [] }));
    return () => {
      live = false;
    };
  }, [open, profileId]);

  const items = useMemo<PaletteItem[]>(() => {
    const base: PaletteItem[] = [
      { id: 'a-add', group: 'actions', label: t.dash.addExpense, href: '/add' },
      { id: 'a-new', group: 'actions', label: t.groups.newGroup, href: '/new' },
      { id: 'a-settle', group: 'actions', label: s.settleUp, href: '/settle' },
      { id: 'g-home', group: 'goto', label: t.dash.nav.overview, href: '/' },
      { id: 'g-groups', group: 'goto', label: t.groups.title, href: '/groups' },
      { id: 'g-co', group: 'goto', label: t.company.list.title, href: '/companies' },
      { id: 'g-act', group: 'goto', label: t.dash.nav.activity, href: '/activity' },
      { id: 'g-fr', group: 'goto', label: t.dash.nav.friends, href: '/friends' },
      { id: 'g-set', group: 'goto', label: t.settings.title, href: '/settings' },
    ].filter((i) => !webHidden(i.href) && (showBusiness || i.id !== 'g-co')) as PaletteItem[];
    if (!data) return base;
    return [
      ...base,
      ...data.groups.map((g) => ({
        id: `grp-${g.id}`,
        group: 'groups' as const,
        label: `${g.emoji ? `${g.emoji} ` : ''}${g.name}`,
        href: `/g/${g.id}`,
      })),
      ...data.people.map((p) => ({
        id: `p-${p.key}`,
        group: 'people' as const,
        label: p.name,
        href: `/g/${p.groupId}/member/${p.memberId}`,
      })),
      ...data.expenses.map((e) => ({
        id: `e-${e.id}`,
        group: 'expenses' as const,
        label: e.name,
        hint: e.groupName ? fill(s.inGroup, { group: e.groupName }) : undefined,
        href: `/g/${e.groupId}/expense/${e.id}`,
      })),
    ];
  }, [data, t, s, showBusiness]);

  const shown = useMemo(() => filterItems(items, query), [items, query]);
  const activeId = shown[active]?.id;
  useEffect(() => {
    if (open && activeId) {
      document.getElementById(`po-${activeId}`)?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [open, activeId]);
  const heads: Record<PaletteItem['group'], string> = {
    actions: s.headActions,
    goto: s.headGoTo,
    groups: s.headGroups,
    people: s.headPeople,
    expenses: s.headExpenses,
  };

  function close() {
    setQuery('');
    setActive(0);
    onClose();
  }
  function choose(item: PaletteItem | undefined) {
    if (!item) return;
    close();
    router.push(item.href);
  }
  function onKeyDown(event: React.KeyboardEvent) {
    // An IME uses Enter and the arrows to pick a candidate, not to navigate.
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const n = shown.length || 1;
      setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : -1) + n) % n);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(shown[active]);
    }
  }

  return (
    <Dialog open={open} onClose={close} title={s.paletteTitle} variant="palette">
      <input
        className="palette-input"
        autoFocus
        role="combobox"
        aria-expanded
        aria-controls="palette-list"
        aria-activedescendant={shown[active] ? `po-${shown[active].id}` : undefined}
        aria-label={s.palettePlaceholder}
        placeholder={s.palettePlaceholder}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      <div id="palette-list" role="listbox" className="palette-list" aria-label={s.paletteTitle}>
        {shown.length === 0 ? (
          <p className="muted palette-empty">{data ? s.paletteEmpty : s.paletteLoading}</p>
        ) : null}
        {shown.map((item, index) => {
          const head = item.group !== shown[index - 1]?.group ? heads[item.group] : null;
          return (
            <div key={item.id}>
              {head ? (
                <div className="palette-head" role="presentation">
                  {head}
                </div>
              ) : null}
              <div
                id={`po-${item.id}`}
                role="option"
                aria-selected={index === active}
                className="palette-opt"
                data-active={index === active ? '' : undefined}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(item)}
              >
                <span className="palette-label">{item.label}</span>
                {item.hint ? <span className="palette-hint">{item.hint}</span> : null}
              </div>
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}

/** The `?` sheet. */
export function ShortcutsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { language } = useStrings();
  const s = shellStrings(language);
  const rows: [string, string][] = [
    ['⌘K  /  Ctrl K  /  /', s.scPalette],
    ['A', s.scAddExpense],
    ['N', s.scNewGroup],
    ['G H', s.scGoHome],
    ['G G', s.scGoGroups],
    ['G F', s.scGoFriends],
    ['G A', s.scGoActivity],
    ['G S', s.scGoSettings],
    ['?', s.scHelp],
  ];
  return (
    <Dialog open={open} onClose={onClose} title={s.shortcutsTitle}>
      <button type="button" className="icon-btn dlg-close" onClick={onClose} aria-label={s.close}>
        <X size={18} strokeWidth={1.75} aria-hidden />
      </button>
      <dl className="sc-list">
        {rows.map(([keys, label]) => (
          <div key={keys} className="sc-row">
            <dt>
              {keys.split('  /  ').map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
