/**
 * Home's "new group" menu: create a group, scan an invite QR, or join with a
 * pasted link or code.
 *
 * Measured from the button that was tapped, it is the app's one anchored menu
 * (`OverflowMenu`): it drops just under the button, flips above it when there
 * is no room below, and stays inside the screen edges in either direction. The
 * card, its hairline, radius and rows are the same ones every ⋮ menu draws.
 *
 * With no measurement (the button was not mounted, or has no size) there is no
 * sensible spot to drop from, so the same three choices come up as a bottom
 * sheet instead of floating at a guessed corner.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef } from 'react';
import { View } from 'react-native';

import { iconSize, Sheet, useTheme } from '@waves/ui';

import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { ListCard, ListItem } from '@/components/standard';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { newGroupMenuMode } from '@/lib/newGroupMenuMode';
import type { AnchorRect } from '@/lib/overflowMenuPlacement';
import { SCAN_PASTE_MODE } from '@/lib/scanMode';

/** Where the trigger sits on screen (window coordinates). */
export type MenuAnchor = AnchorRect;

export function NewGroupMenu({
  open,
  anchor,
  onClose,
  onCreate,
}: {
  open: boolean;
  /** The trigger it opens from; null opens the choices as a bottom sheet. */
  anchor: MenuAnchor | null;
  onClose: () => void;
  /** "Create a group" — the caller owns the guest gate. */
  onCreate: () => void;
}): React.JSX.Element {
  const theme = useTheme();
  const { t } = useStrings();
  const mode = newGroupMenuMode(anchor);

  const items: OverflowMenuItem[] = [
    { icon: 'add-circle-outline', label: t.homeDash.createGroup, onPress: onCreate },
    { icon: 'qr-code-outline', label: t.homeDash.scanQrCode, route: '/scan' },
    {
      icon: 'link-outline',
      label: t.homeDash.joinLinkOrCode,
      route: `/scan?mode=${SCAN_PASTE_MODE}` as never,
    },
  ];

  // The sheet's tapped row runs once the sheet has left the screen, as the
  // anchored menu's does: a screen pushed over a still-closing modal on iOS is
  // dismissed along with it.
  const pending = useRef<OverflowMenuItem | null>(null);
  const runPending = (): void => {
    const item = pending.current;
    pending.current = null;
    if (item?.onPress) item.onPress();
    else if (item?.route) router.push(item.route);
  };

  return (
    <>
      <OverflowMenu
        visible={open && mode === 'anchored'}
        anchor={anchor}
        onClose={onClose}
        items={items}
      />
      <Sheet
        visible={open && mode === 'sheet'}
        onClose={onClose}
        onClosed={runPending}
        closeLabel={t.common.close}
        title={t.newGroup}
      >
        <View style={{ paddingBottom: theme.spacing.sm }}>
          <ListCard>
            {items.map((item, index) => (
              <ListItem
                key={item.label}
                divider={index > 0}
                accessibilityRole="menuitem"
                leading={
                  <Ionicons name={item.icon} size={iconSize.lg} color={theme.color.textMuted} />
                }
                title={item.label}
                onPress={() => {
                  pending.current = item;
                  onClose();
                }}
              />
            ))}
          </ListCard>
        </View>
      </Sheet>
    </>
  );
}
