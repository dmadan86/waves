/** Rentals screen pieces: the collected summary card and the due-now card (soft red). */

import type { ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { CalmBar } from '@/components/calm/SummaryLine';

const ART = 56;

function ArtTile({ children, tint }: { children: ReactNode; tint: string }) {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: ART,
        height: ART,
        borderRadius: theme.radius.lg,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tint,
      }}
    >
      {children}
    </View>
  );
}

export function RentSummaryCard({
  head,
  sub,
  ratio,
}: {
  head: string;
  sub: string;
  ratio: number;
}) {
  const theme = useTheme();
  return (
    <Row
      style={{
        alignItems: 'center',
        gap: theme.spacing.md,
        padding: theme.spacing.md,
        borderRadius: 16,
        backgroundColor: theme.color.brandSoft,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: theme.spacing.xs }}>
        <Text variant="subheading">{head}</Text>
        <Text variant="caption" tone="muted">
          {sub}
        </Text>
        <CalmBar ratio={ratio} />
      </View>
      <ArtTile tint={theme.color.surface}>
        <Ionicons name="home" size={iconSize.xxl} color={theme.color.brand} />
      </ArtTile>
    </Row>
  );
}

export function DueCard({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={{
        padding: theme.spacing.md,
        gap: theme.spacing.md,
        borderRadius: 16,
        backgroundColor: theme.color.negativeSoft,
      }}
    >
      <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
        <Text
          accessibilityRole="header"
          variant="subheading"
          style={{ flex: 1, color: theme.color.negativeText }}
        >
          {title}
        </Text>
        <ArtTile tint={theme.color.surface}>
          <Ionicons name="calendar" size={iconSize.xxl} color={theme.color.negative} />
          <View style={{ position: 'absolute', end: 8, bottom: 8 }}>
            <Ionicons name="alert-circle" size={iconSize.sm} color={theme.color.negative} />
          </View>
        </ArtTile>
      </Row>
      {children}
    </View>
  );
}
