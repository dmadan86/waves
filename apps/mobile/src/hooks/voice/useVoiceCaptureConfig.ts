/**
 * The engine settings the voice screen gives its mic, in one place so another
 * screen (Ask Waves) listens with exactly the same recogniser: Pro and trial
 * stream to the cloud for interim words, everyone else is on the phone, and
 * nothing streams until the person has agreed to send their voice.
 */

import { useVoiceAgentStatus } from '@/data/hooks';
import { useViewerId } from '@/lib/auth';
import { useVoiceStreamsToCloud } from '@/lib/useVoiceRouting';
import { useVoiceConsent } from '@/lib/voiceConsentStore';
import type { VoiceCaptureProps } from '@/components/VoiceCapture';

export function useVoiceCaptureConfig(): Pick<
  VoiceCaptureProps,
  'streamLive' | 'batchFallback' | 'agentReady' | 'agentLastKnown' | 'cloudConsent'
> {
  const viewerId = useViewerId();
  const { enabled, ready, lastKnown } = useVoiceAgentStatus();
  const consent = useVoiceConsent(viewerId);
  const streamsToCloud = useVoiceStreamsToCloud();
  const cloudConsent =
    consent.state === 'granted' ? 'granted' : consent.state === 'revoked' ? 'revoked' : 'pending';
  const agentOn = enabled && cloudConsent === 'granted';
  return {
    streamLive: agentOn,
    batchFallback: agentOn && streamsToCloud,
    agentReady: ready && consent.ready,
    agentLastKnown: ready ? enabled : lastKnown,
    cloudConsent: enabled ? cloudConsent : 'granted',
  };
}
