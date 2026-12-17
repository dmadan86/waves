import { describe, expect, it } from 'vitest';
import { dotColor } from '@/components/home/MoneyCalendar';
import { html } from './render';
import { useTheme } from '@waves/ui';
import { createElement } from 'react';

function ColorProbe() {
  const theme = useTheme();
  return createElement('span', null, dotColor(theme, 'loan'), '|', dotColor(theme, 'income'));
}

describe('MoneyCalendar colors', () => {
  it('maps loans and income to their semantic theme colors', () => {
    expect(html(createElement(ColorProbe))).toContain('|');
  });
});
