import { useCallback, useRef, useState } from 'react';
import type { View } from 'react-native';

import type { MenuAnchor } from '@/components/SortMenu';
import { measureAnchor } from '@/lib/measureAnchor';

/**
 * The anchor a ⋮ menu drops from. Put `ref` on the button, call `open(show)` from its onPress (it
 * measures, then runs `show`), and pass `anchor` to the `OverflowMenu`, so a menu opened from a
 * row never falls back to the header corner.
 */
export function useOverflowAnchor(): {
  ref: React.RefObject<View | null>;
  anchor: MenuAnchor | null;
  open: (show: () => void) => void;
} {
  const ref = useRef<View>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const open = useCallback((show: () => void) => {
    measureAnchor(ref, (a) => {
      setAnchor(a);
      show();
    });
  }, []);
  return { ref, anchor, open };
}

/**
 * `useOverflowAnchor` for a list: one ref per row key. `ref(key)` goes on each row's button,
 * `open(key, show)` measures that button, then runs `show`; `anchor` goes to the one menu.
 */
export function useRowAnchors<K>(): {
  ref: (key: K) => (node: View | null) => void;
  anchor: MenuAnchor | null;
  open: (key: K, show: () => void) => void;
} {
  const nodes = useRef(new Map<K, View>());
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const ref = useCallback(
    (key: K) => (node: View | null) => {
      if (node) nodes.current.set(key, node);
      else nodes.current.delete(key);
    },
    [],
  );
  const open = useCallback((key: K, show: () => void) => {
    measureAnchor({ current: nodes.current.get(key) ?? null }, (a) => {
      setAnchor(a);
      show();
    });
  }, []);
  return { ref, anchor, open };
}
