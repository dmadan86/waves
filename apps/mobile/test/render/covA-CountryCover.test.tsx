// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CoverEmojiPicker, GroupCoverSheet } from '@/components/CoverEmojiPicker';
import { activeStrings } from '@/i18n';
import { cleanup, find, findAll, flush, mount, press, type } from './covA-dom';

const api = vi.hoisted(() => ({ disabledCountries: vi.fn() }));
vi.mock('@/data/api', () => ({ disabledCountries: () => api.disabledCountries() }));

const t = activeStrings();

afterEach(cleanup);

describe('CountryCodePicker', () => {
  it('moves off a disabled country, searches, picks and closes', async () => {
    vi.resetModules();
    api.disabledCountries.mockResolvedValue(['in']);
    const { CountryCodePicker } = await import('@/components/CountryCodePicker');
    const onChange = vi.fn();
    const m = await mount(<CountryCodePicker code="IN" onChange={onChange} />);
    await flush(5);
    // India is switched off, so the picker moves to the first country still on.
    expect(onChange).toHaveBeenCalled();
    expect(onChange.mock.calls[0]?.[0]).not.toBe('IN');

    await press(new RegExp(`^${t.pickers.dialCodeTitle}, \\+91`));
    expect(m.text()).toContain(t.pickers.dialCodeTitle);
    await type(t.pickers.searchCountry, 'united kingdom');
    expect(m.text()).toContain('United Kingdom');
    expect(m.text()).not.toContain('India');
    await press(t.entry.clear);
    await type(t.pickers.searchCountry, '+44');
    await press('United Kingdom');
    expect(onChange).toHaveBeenLastCalledWith('GB');
    await press(new RegExp(`^${t.pickers.dialCodeTitle}`));
    await press(t.common.close);
  });

  it('treats a failed lookup as nothing disabled', async () => {
    vi.resetModules();
    api.disabledCountries.mockReset();
    api.disabledCountries.mockRejectedValue(new Error('offline'));
    const { CountryCodePicker } = await import('@/components/CountryCodePicker');
    const onChange = vi.fn();
    await mount(<CountryCodePicker code="IN" onChange={onChange} bare />);
    await flush(5);
    expect(onChange).not.toHaveBeenCalled();
    // A second mount reads the cache rather than asking again.
    await mount(<CountryCodePicker code="US" onChange={onChange} />);
    expect(api.disabledCountries).toHaveBeenCalledTimes(1);
  });
});

describe('CoverEmojiPicker', () => {
  it('opens from the compact pill, picks a colour and an icon, and commits on done', async () => {
    const onChange = vi.fn();
    const onColorChange = vi.fn();
    const m = await mount(
      <CoverEmojiPicker value="🏠" onChange={onChange} onColorChange={onColorChange} compact />,
    );
    await press(t.group.chooseIcon);
    expect(m.text()).toContain(t.groupIconPicker.colour);
    const swatch = findAll(/.+/).find(
      (e) =>
        e.getAttribute('role') === 'radio' &&
        e.getAttribute('aria-label') === Object.values(t.groupIconPicker.colours)[1],
    );
    await press(swatch!);
    await type(t.groupIconPicker.searchPlaceholder, 'zzzzqqq');
    expect(m.text()).toContain(t.groupIconPicker.noMatches);
    await type(t.groupIconPicker.searchPlaceholder, t.groupIconPicker.categories.travel);
    const radios = Array.from(document.querySelectorAll<HTMLElement>('[role="radio"]'));
    await press(radios[radios.length - 1]!);
    await press(t.common.done);
    expect(onChange).toHaveBeenCalled();
    expect(onColorChange).toHaveBeenCalled();
  });

  it('is driven from outside when open is controlled', async () => {
    const onOpenChange = vi.fn();
    const m = await mount(
      <CoverEmojiPicker value={null} onChange={vi.fn()} open onOpenChange={onOpenChange} />,
    );
    expect(m.text()).toContain(t.groupIconPicker.colour);
    await press(t.common.close);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('opens from the plain button', async () => {
    const m = await mount(<CoverEmojiPicker value={null} onChange={vi.fn()} color="blue" />);
    await press(t.group.chooseIcon);
    expect(m.text()).toContain(t.groupIconPicker.colour);
  });
});

describe('GroupCoverSheet', () => {
  const base = {
    visible: true,
    onClose: vi.fn(),
    value: '🏠',
    onChange: vi.fn(),
    onColorChange: vi.fn(),
    name: 'Goa trip',
    hasPhoto: true,
    photoStatus: 'allowed' as const,
    onPickPhoto: vi.fn(),
    onRemovePhoto: vi.fn(),
    onUpgrade: vi.fn(),
  };

  it('picks a quick icon and swatch, sees all, and commits', async () => {
    const props = { ...base, onClose: vi.fn(), onChange: vi.fn(), onColorChange: vi.fn() };
    const m = await mount(<GroupCoverSheet {...props} />);
    expect(m.text()).toContain('Goa trip');
    expect(m.text()).toContain(t.group.changeCover);
    await press(t.groupIconPicker.quick.travel);
    await press(t.groupIconPicker.colours.blue);
    await press(t.group.seeAll);
    expect(find(t.groupIconPicker.searchPlaceholder)).not.toBeNull();
    await press(t.common.back);
    await press(t.common.done);
    expect(props.onChange).toHaveBeenCalledWith('✈️');
    expect(props.onColorChange).toHaveBeenCalledWith('blue');
    expect(props.onClose).toHaveBeenCalled();
  });

  it('changes and removes a photo from the photo tab', async () => {
    const props = { ...base, onClose: vi.fn(), onPickPhoto: vi.fn(), onRemovePhoto: vi.fn() };
    const m = await mount(<GroupCoverSheet {...props} />);
    await press(t.group.coverTabPhoto);
    expect(m.text()).toContain(t.misc.changeGroupPhoto);
    await press(t.misc.changeGroupPhoto);
    expect(props.onPickPhoto).toHaveBeenCalled();
    await press(t.group.removePhoto);
    expect(props.onRemovePhoto).toHaveBeenCalled();
  });

  it('sends a locked photo to the upgrade, and reopens on the icon tab', async () => {
    const props = { ...base, hasPhoto: false, photoStatus: 'locked' as const, onUpgrade: vi.fn() };
    const m = await mount(<GroupCoverSheet {...props} />);
    await press(t.group.coverTabPhoto);
    expect(m.text()).toContain(t.group.photoIsPaid);
    await press(t.misc.addGroupPhoto);
    expect(props.onUpgrade).toHaveBeenCalled();
    await m.rerender(<GroupCoverSheet {...props} visible={false} />);
    await m.rerender(<GroupCoverSheet {...props} visible />);
    expect(m.text()).toContain(t.group.chooseColourStep);
  });
});
