import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/**
 * Invite pages offer the App Clip card on iPhone Safari (and the full app when
 * the clip is not available). `app-argument` is not passed to clips, so the
 * token stays in the URL fragment for the clip to read from its invocation URL.
 * See docs/specs/ios-app-clip.md. The card image for Messages is supplied by the
 * owner (`openGraph.images`) and added once it exists.
 */
export const metadata: Metadata = {
  other: {
    'apple-itunes-app':
      'app-id=6813446645, app-clip-bundle-id=app.wavs.mobile.clip, app-clip-display=card',
  },
};

export default function JoinLayout({ children }: { children: ReactNode }) {
  return children;
}
