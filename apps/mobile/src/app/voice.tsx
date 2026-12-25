/**
 * The mic: say or type an entry, check it, save it. The whole flow lives in
 * `components/voiceEntry`; commands and questions go on to `/voice-assistant`.
 * Always dark, whatever the app theme: the manta and the live words stand out on it.
 */

import { StatusBar } from 'expo-status-bar';
import { ThemeProvider } from '@waves/ui';

import { VoiceEntryScreen } from '@/components/voiceEntry/VoiceEntryScreen';

export default function VoiceRoute() {
  return (
    <ThemeProvider forceScheme="dark">
      <StatusBar style="light" />
      <VoiceEntryScreen />
    </ThemeProvider>
  );
}
