/** Shared by the Clients and Vendors lists: the ⋮ menu at the end of a row. */
import { useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { iconSize, useTheme } from '@waves/ui';

import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { type MenuAnchor } from '@/components/SortMenu';
import { measureAnchor } from '@/lib/measureAnchor';

/** The ⋮ at the end of a row (or another icon, as the filter button); opens the house pop-up menu under itself. */
export function RowMenu({
  items,
  label,
  icon = 'ellipsis-vertical',
}: {
  items: OverflowMenuItem[];
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const theme = useTheme();
  const ref = useRef<View>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <View ref={ref} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={10}
        onPress={() =>
          measureAnchor(ref, (a) => {
            setAnchor(a);
            setOpen(true);
          })
        }
      >
        <Ionicons
          name={icon}
          size={icon === 'ellipsis-vertical' ? 18 : iconSize.md}
          color={theme.color.textMuted}
        />
      </Pressable>
      <OverflowMenu visible={open} onClose={() => setOpen(false)} items={items} anchor={anchor} />
    </View>
  );
}
