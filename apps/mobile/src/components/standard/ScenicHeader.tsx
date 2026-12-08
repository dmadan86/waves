/**
 * The standard screen header: a compact bar on the page colour with a back
 * chevron, the title set against it, one optional control at the far end and,
 * optionally, a row of controls underneath. No photo, no overlap: the screen
 * is about its content, and on a small Android every row of height counts.
 *
 * See docs/design-standard.md. Start the body in a `ScenicBody` for the gutters.
 * (The name is historical; it is kept so every screen keeps compiling.)
 */

import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Row, useTheme } from '@waves/ui';

import { useHeroStatusBar } from '@/components/ScreenHero';
import { PHOTO_OVERLAP, PhotoBody, PhotoHeader } from '@/components/standard/PhotoHeader';
import { HeaderBar } from '@/components/standard/HeaderBar';

/** The body no longer rides over the header; kept at 0 for the screens that read it. */
export const SCENIC_OVERLAP = 0;

type HeaderProps = Parameters<typeof PhotoHeader>[0];

/** Inside `ScenicTheme` (personal social screens) the photo header; everywhere else the plain bar. */
export function ScenicHeader(props: HeaderProps) {
  const theme = useTheme();
  return theme.scenic ? <PhotoHeader {...props} /> : <PlainBar {...props} />;
}

/** How far the body rides up over the header: the photo's overlap, 0 on the plain bar. */
export function useScenicOverlap(): number {
  return useTheme().scenic ? PHOTO_OVERLAP : SCENIC_OVERLAP;
}

function PlainBar({
  title,
  onBack,
  children,
  trailing,
  subtitle,
  action,
  onTitlePress,
  titleHint,
  identity,
  wide = false,
}: {
  title: string;
  /** Defaults to going back one screen. */
  onBack?: () => void;
  /** The pills under the title, on the left. */
  children?: ReactNode;
  /** One pill at the right-hand end; on a narrow phone it drops to its own row. */
  trailing?: ReactNode;
  /** A line under the title. */
  subtitle?: string;
  /** One round control at the top-right, in the back button's place on the far side. */
  action?: ReactNode;
  /** Accepted for old callers; the title is always set against the back button now. */
  titleAlign?: 'center' | 'start';
  /** Accepted for old callers; there is no photo to read over. */
  circleBack?: boolean;
  /** Accepted for old callers; there is no photo to read over. */
  wash?: boolean;
  /** The children fill the row, so a control inside them can sit at the far end. */
  wide?: boolean;
  /** Makes the title a tap target with a chevron after it (a switcher); `titleHint` is its spoken label. */
  onTitlePress?: () => void;
  titleHint?: string;
  /** Replaces the centred title with your own block (an icon tile, title and subtitle) beside the back button. */
  identity?: ReactNode;
}) {
  const theme = useTheme();
  useHeroStatusBar(theme.scheme === 'dark' ? 'light' : 'dark');
  return (
    <HeaderBar
      title={title}
      subtitle={subtitle}
      onBack={onBack}
      action={action}
      identity={identity}
      onTitlePress={onTitlePress}
      titleHint={titleHint}
      below={
        children || trailing ? (
          <Row
            style={{
              alignItems: 'center',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              columnGap: theme.spacing.sm,
              rowGap: theme.spacing.sm,
            }}
          >
            <Row
              style={{
                alignItems: 'center',
                gap: theme.spacing.sm,
                flexShrink: 1,
                // Without this the row hugs its children, so a `flex: 1` control
                // inside them (the wage period chips, a far-end button) is squeezed
                // to its content and clips.
                ...(wide ? { flexGrow: 1 } : null),
              }}
            >
              {children}
            </Row>
            {trailing}
          </Row>
        ) : undefined
      }
    />
  );
}

/** The body under a `ScenicHeader`: the standard gutters and gaps. `flush`: the Team shell draws its own header. */
export function ScenicBody(props: Parameters<typeof PhotoBody>[0]) {
  return useTheme().scenic ? <PhotoBody {...props} /> : <PlainBody {...props} />;
}

function PlainBody({ children, flush = false }: { children: ReactNode; flush?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        marginTop: flush ? theme.spacing.md : theme.spacing.xs,
        paddingHorizontal: theme.spacing.lg,
        gap: theme.spacing.lg,
      }}
    >
      {children}
    </View>
  );
}
