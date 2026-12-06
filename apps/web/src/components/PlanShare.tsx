'use client';

/**
 * The who-pays-whom plan as a picture to send round the group. Drawn on a canvas
 * from lines the page already built (so family labels and amounts match what the
 * screen shows), then shared as a file where the browser can, else downloaded.
 */

import { useState } from 'react';

import { useStrings } from '@/i18n-context';

export interface PlanLine {
  readonly text: string;
  readonly amount: string;
}

const WIDTH = 900;
const ROW = 64;

function draw(title: string, lines: readonly PlanLine[], rtl: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const height = 140 + lines.length * ROW + 40;
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, WIDTH, height);
  const start = rtl ? WIDTH - 48 : 48;
  const end = rtl ? 48 : WIDTH - 48;
  ctx.textAlign = 'start';
  ctx.fillStyle = '#111827';
  ctx.font = '700 36px system-ui, sans-serif';
  ctx.fillText(title, start, 80, WIDTH - 96);
  ctx.font = '500 28px system-ui, sans-serif';
  lines.forEach((line, index) => {
    const y = 150 + index * ROW;
    ctx.fillStyle = '#111827';
    ctx.textAlign = 'start';
    ctx.fillText(line.text, start, y + 28, WIDTH - 340);
    ctx.fillStyle = '#065f46';
    ctx.textAlign = 'end';
    ctx.fillText(line.amount, end, y + 28);
  });
  return canvas;
}

export function PlanShare({ title, lines }: { title: string; lines: readonly PlanLine[] }) {
  const { t, language } = useStrings();
  const [error, setError] = useState(false);

  const run = async () => {
    setError(false);
    try {
      const canvas = draw(title, lines, language === 'ar');
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('no image');
      const file = new File([blob], 'waves-plan.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title });
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      // Closing the share sheet is not a failure.
      if ((caught as Error).name !== 'AbortError') setError(true);
    }
  };

  return (
    <>
      <button type="button" className="btn soft" onClick={() => void run()}>
        {t.groupsTools.planShare.action}
      </button>
      {error ? (
        <p className="error" role="alert">
          {t.groupsTools.planShare.failed}
        </p>
      ) : null}
    </>
  );
}
