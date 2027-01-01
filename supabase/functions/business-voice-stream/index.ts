/**
 * business-voice-stream: `voice-stream` for Waves Business. The names sent as spelling hints are the business's own,
 * never the person's groups and friends in personal Waves.
 */

import { clientsFor } from '../_shared/auth.ts';
import { serveVoiceStream } from '../voice-stream/serve.ts';

Deno.serve((request) => serveVoiceStream(request, clientsFor('business')));
