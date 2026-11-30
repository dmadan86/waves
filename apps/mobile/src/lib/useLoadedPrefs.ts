import { useEffect, useState } from 'react';

/**
 * Server-held choices that a settings screen saves back whole.
 *
 * `value` stays `null` until a read for this owner has actually succeeded, so a
 * screen cannot draw defaults as if they were the person's own and then save
 * them over the real ones on the next tap. A failed read sets `error`; `retry`
 * reads again.
 */
export function useLoadedPrefs<T>(
  ownerId: string | undefined,
  load: (ownerId: string) => Promise<T>,
): {
  value: T | null;
  setValue: (next: T) => void;
  error: unknown;
  retry: () => void;
} {
  // Tagged with the owner it was read for, so another account's answer is never shown or saved.
  const [held, setHeld] = useState<{ ownerId: string; value: T } | null>(null);
  const [failure, setFailure] = useState<{ ownerId: string; error: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!ownerId) return;
    let active = true;
    load(ownerId).then(
      (value) => {
        if (!active) return;
        setHeld({ ownerId, value });
        setFailure(null);
      },
      (caught: unknown) => {
        if (active) setFailure({ ownerId, error: caught ?? new Error('load failed') });
      },
    );
    return () => {
      active = false;
    };
  }, [ownerId, load, attempt]);

  return {
    value: held && held.ownerId === ownerId ? held.value : null,
    setValue: (value) => {
      if (ownerId) setHeld({ ownerId, value });
    },
    error: failure && failure.ownerId === ownerId ? failure.error : null,
    retry: () => {
      setFailure(null);
      setAttempt((n) => n + 1);
    },
  };
}
