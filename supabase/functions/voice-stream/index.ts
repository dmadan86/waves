/**
 * voice-stream — see handler.ts. `serve.ts` wires the real dependencies.
 *
 * Secrets: DEEPGRAM_API_KEY (any key with usage:write; it never leaves here).
 * Deployed with `verify_jwt = false` (supabase/config.toml): a WebSocket upgrade
 * cannot carry an Authorization header, so the handler verifies the caller's
 * token itself before anything is spent.
 *
 * Plain `Deno.serve`, not `serveWithCors`: CORS does not apply to WebSockets,
 * and the 101 upgrade response is not one to add headers to.
 */

import { clientsFor } from '../_shared/auth.ts';
import { serveVoiceStream } from './serve.ts';

Deno.serve((request) => serveVoiceStream(request, clientsFor('public')));
