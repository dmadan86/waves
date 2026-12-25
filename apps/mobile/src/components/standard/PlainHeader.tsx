/**
 * A plain page header for a screen that opens straight onto cards. Renders the one `HeaderBar`
 * (round back button, title, optional subtitle, one control at the far end). The body that
 * follows supplies its own gutters.
 *
 * A screen whose body scrolls passes `collapse` (useCollapsingTitle) and puts a LargeTitle first
 * in that body: the title then sits large at rest and folds into this bar on scroll, the same
 * fold as CollapsingHeader. This bar applies the status-bar inset itself, so the `Screen` around
 * it takes no top edge (`edges={[]}`). `test/collapsingHeaderAudit.test.ts` holds every pushed
 * screen to both.
 */

import type { ReactNode } from 'react';

import { HeaderBar } from '@/components/standard/HeaderBar';
import type { TitleCollapse } from '@/components/standard/CollapsingTitle';

export function PlainHeader({
  title,
  subtitle,
  subtitleIcon,
  onBack,
  hideBack = false,
  trailing,
  titleMark,
  collapse,
}: {
  title: string;
  /** A muted line under the title (a document's number and status). */
  subtitle?: string;
  /** A small icon before the subtitle. */
  subtitleIcon?: ReactNode;
  /** Defaults to going back one screen. */
  onBack?: () => void;
  /** A tab root has no way back: the bar is the navigation. */
  hideBack?: boolean;
  trailing?: ReactNode;
  /** A small mark right after the title. */
  titleMark?: ReactNode;
  /** The body scrolls: the title lives in its LargeTitle and folds into this bar. */
  collapse?: TitleCollapse;
}) {
  return (
    <HeaderBar
      title={title}
      subtitle={subtitle}
      subtitleIcon={subtitleIcon}
      onBack={onBack}
      hideBack={hideBack}
      action={trailing}
      titleMark={titleMark}
      collapse={collapse}
    />
  );
}
