import type { ReactNode } from 'react';
import { View } from 'react-native';

/** The circular tinted tile that leads a row: 44dp, or smaller for a dense feed (Activity). */
export function RowTile({
  tint,
  size = 44,
  children,
}: {
  tint: string;
  size?: number;
  children: ReactNode;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tint,
      }}
    >
      {children}
    </View>
  );
}
