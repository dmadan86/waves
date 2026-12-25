/** The finished turns of Ask Waves: the person's words as bubbles, Waves' lines as answer cards. */

import { View } from 'react-native';

import { Text, useTheme } from '@waves/ui';

import { ChatBubble } from '@/components/chat/ChatBubble';
import { ChatCard } from '@/components/chat/ChatCard';
import type { Thread } from '@/lib/voice/askWavesThread';

export function AskWavesThread({ thread }: { thread: Thread }) {
  const theme = useTheme();
  if (thread.messages.length === 0) return null;
  return (
    <View style={{ gap: theme.spacing.xs }}>
      {thread.messages.map((m) =>
        m.role === 'user' ? (
          <ChatBubble key={m.id} text={m.text} />
        ) : (
          <ChatCard key={m.id}>
            <Text>{m.text}</Text>
          </ChatCard>
        ),
      )}
    </View>
  );
}
