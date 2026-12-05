import { View } from 'react-native';

import { Onboarding } from '@/components/Onboarding';
import { router } from '@/lib/navigation';

/** "What Waves does": the intro cards, opened on request instead of over a new account. */
export default function IntroSettingsScreen() {
  return (
    <View style={{ flex: 1 }}>
      <Onboarding onDone={() => router.back()} />
    </View>
  );
}
