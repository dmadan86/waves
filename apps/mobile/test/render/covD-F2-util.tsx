/**
 * Shared stand-ins for fork F2's covD-* render tests.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Text, View } from 'react-native';

/**
 * A Sheet that draws its title and children while visible and calls
 * `onClosed` once it goes from visible to hidden (the real one does so when its
 * exit animation ends).
 */
export function FakeSheet({
  visible,
  title,
  children,
  onClosed,
  footer,
}: {
  visible: boolean;
  title?: ReactNode;
  children?: ReactNode;
  onClosed?: () => void;
  footer?: ReactNode;
}): React.JSX.Element | null {
  const was = useRef(visible);
  useEffect(() => {
    if (was.current && !visible) onClosed?.();
    was.current = visible;
  }, [visible, onClosed]);
  if (!visible) return null;
  return (
    <View testID="fake-sheet">
      {typeof title === 'string' ? <Text>{title}</Text> : title}
      {children}
      {footer}
    </View>
  );
}

/** A deferred value, to hold a promise open. */
export function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
