// @vitest-environment happy-dom
import { fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';

import { installDom, mount } from '../harness';

beforeAll(installDom);

async function render(max: number) {
  const { ReceiptPicker } = await import('../../../src/components/ReceiptPicker');
  function Holder() {
    const [files, setFiles] = useState<File[]>([]);
    const [visibility, setVisibility] = useState<'group' | 'parties'>('group');
    return (
      <>
        <ReceiptPicker
          files={files}
          onChange={setFiles}
          visibility={visibility}
          onVisibility={setVisibility}
          max={max}
        />
        <output data-testid="state">{`${files.length}:${visibility}`}</output>
      </>
    );
  }
  mount(<Holder />);
}

const img = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

describe('ReceiptPicker', () => {
  it('takes dropped images, marks the drop target, and stops at the limit', async () => {
    await render(2);
    const zone = document.querySelector('.receipt-picker')!;
    fireEvent.dragOver(zone);
    expect(zone.getAttribute('data-over')).toBe('true');
    fireEvent.dragLeave(zone);
    expect(zone.getAttribute('data-over')).toBeNull();
    fireEvent.drop(zone, { dataTransfer: { files: [img('a.jpg'), img('b.jpg'), img('c.jpg')] } });
    expect(screen.getByTestId('state').textContent).toBe('2:group');
    expect(
      (screen.getByRole('button', { name: 'Add a receipt' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.drop(zone, { dataTransfer: { files: [img('d.jpg')] } });
    expect(screen.getByText('This bill has all the receipts it can hold.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Who can see it'), { target: { value: 'parties' } });
    expect(screen.getByTestId('state').textContent).toBe('2:parties');
    fireEvent.click(screen.getByRole('button', { name: 'Remove a.jpg' }));
    expect(screen.getByTestId('state').textContent).toBe('1:parties');
    expect(screen.getByAltText('b.jpg')).toBeTruthy();
  });
});
