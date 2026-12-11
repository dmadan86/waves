import type { AnchorRect } from '@/lib/overflowMenuPlacement';

/**
 * How Home's new-group menu opens: dropped from the button that was tapped when
 * that button was measured, or as a bottom sheet when it was not (not mounted,
 * or no size), rather than floating at a guessed corner of the screen.
 */
export function newGroupMenuMode(anchor: AnchorRect | null): 'anchored' | 'sheet' {
  return anchor && anchor.width > 0 && anchor.height > 0 ? 'anchored' : 'sheet';
}
