/** The real dependencies of `handler.ts`, shared by `voice-stream` and `business-voice-stream`. */

import { errorResponse, type AppClients } from '../_shared/auth.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';
import { handleVoiceStream, type RelaySocket } from './handler.ts';

const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } })
  .EdgeRuntime;

/** Relay one stream. The app's data is only read for spelling hints: the names of its groups and people. */
export async function serveVoiceStream(request: Request, app: AppClients): Promise<Response> {
  const fn = app.schema === 'business' ? 'business-voice-stream' : 'voice-stream';
  try {
    const service = app.asService();
    return handleVoiceStream(request, {
      env: (name) => Deno.env.get(name),
      service,
      callerFor: app.asCallerFromToken,
      rateLimit: (profileId) => enforceRateLimit(service, request, 'voice-stream', profileId),
      upgrade: (req, protocol) => {
        // The edge runtime refuses `{ protocol }` ("not in the request's protocol
        // list") even when the client offered it, failing every upgrade with a
        // 502. Upgrade without it and echo the protocol ourselves; the app's
        // sockets (OkHttp, SocketRocket) accept the 101 either way.
        const { socket, response } = Deno.upgradeWebSocket(req);
        if (protocol) {
          try {
            response.headers.set('sec-websocket-protocol', protocol);
          } catch {
            // Immutable headers: nothing to echo, and nothing the app needs.
          }
        }
        return { socket: socket as unknown as RelaySocket, response };
      },
      // Deepgram's documented browser form: the key as the 'token' subprotocol.
      connectUpstream: (url, key) => new WebSocket(url, ['token', key]) as unknown as RelaySocket,
      // The worker must outlive the 101 response until both sockets close.
      waitUntil: (work) => runtime?.waitUntil?.(work),
    });
  } catch (error) {
    return errorResponse(error, { fn });
  }
}
