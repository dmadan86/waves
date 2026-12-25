/**
 * The real supabase-js, for tests that stub `fetch` instead of the client (see
 * `backend.ts`). Borrowed from the package that depends on it: the functions
 * themselves get it from an `npm:` specifier and have no package.json.
 */

export { createClient } from '../../../../packages/api-client/node_modules/@supabase/supabase-js';
