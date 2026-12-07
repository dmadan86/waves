import { useEffect, useState } from 'react';

import { fetchFreeFirst } from './client';

/** Whether the server still owes this Free account its one full import. Pro never asks. */
export function useFreeFirst(isPaid: boolean): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (isPaid) return;
    let live = true;
    void fetchFreeFirst().then((answer) => {
      if (live) setOpen(answer);
    });
    return () => {
      live = false;
    };
  }, [isPaid]);
  return [open, setOpen];
}
