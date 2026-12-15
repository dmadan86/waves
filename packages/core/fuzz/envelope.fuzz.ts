import { E2eeError, decodeJson, encodeJson, open } from '../src/e2ee/envelope';

const KEY = new Uint8Array(32).fill(7);
const AAD = { groupId: 'g', senderDevice: 'a', recipientDevice: 'b', msgId: 'm' };

/** Relay bytes are untrusted: decode may only fail with a syntax error or E2eeError. */
export function fuzz(data: Buffer): void {
  try {
    encodeJson(decodeJson(data.toString('utf8')));
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
  }
  try {
    open(KEY, new Uint8Array(data), AAD);
  } catch (e) {
    if (
      !(e instanceof E2eeError) &&
      !(e instanceof Error && e.message === 'e2ee: message too short')
    )
      throw e;
  }
}
