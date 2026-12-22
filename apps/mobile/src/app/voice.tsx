/**
 * The mic: say or type an entry, check it, save it. The whole flow lives in
 * `components/voiceEntry`; commands and questions go on to `/voice-assistant`.
 */

import { VoiceEntryScreen } from '@/components/voiceEntry/VoiceEntryScreen';

export default function VoiceRoute() {
  return <VoiceEntryScreen />;
}
