/**
 * AI assistants the signed-in person has authorised over Supabase Auth's
 * OAuth 2.1 server (the MCP connector at wavs.co.in/mcp), and the one thing
 * that can be done with them: disconnect.
 *
 * Nothing here imports the Supabase client. The caller hands over
 * `supabase.auth.oauth`, so the list/revoke logic runs under a plain mock and
 * the page stays the only file that needs a browser.
 */

import { httpUrl } from './safeUrl';

/** The slice of `supabase.auth.oauth` this feature uses. */
export interface OAuthGrantsApi {
  listGrants(): Promise<{
    data: readonly RawGrant[] | null;
    error: { message: string } | null;
  }>;
  revokeGrant(options: { clientId: string }): Promise<{ error: { message: string } | null }>;
}

/** An `OAuthGrant` as the server returns it. */
export interface RawGrant {
  client: {
    id: string;
    name: string;
    uri?: string | null;
    logo_uri?: string | null;
  };
  scopes: readonly string[];
  granted_at: string;
}

export interface ConnectedApp {
  clientId: string;
  /** Blank when the client registered without a name; the screen supplies a fallback. */
  name: string;
  /** Only ever an http(s) URL; anything else is dropped rather than rendered. */
  logoUri: string | null;
  scopes: string[];
  grantedAt: string;
}

/** Newest grant first; an unreadable date sorts last. */
function grantedTime(app: ConnectedApp): number {
  const at = Date.parse(app.grantedAt);
  return Number.isNaN(at) ? -Infinity : at;
}

export async function listConnectedApps(api: OAuthGrantsApi): Promise<ConnectedApp[]> {
  const { data, error } = await api.listGrants();
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((grant) => ({
      clientId: grant.client.id,
      name: grant.client.name?.trim() ?? '',
      logoUri: httpUrl(grant.client.logo_uri),
      scopes: [...(grant.scopes ?? [])],
      grantedAt: grant.granted_at,
    }))
    .sort((a, b) => grantedTime(b) - grantedTime(a));
}

/**
 * Revoke consent, end that client's sessions and kill its refresh tokens. Throws
 * on failure so the caller never drops a row the server still honours.
 */
export async function disconnectApp(api: OAuthGrantsApi, clientId: string): Promise<void> {
  const { error } = await api.revokeGrant({ clientId });
  if (error) throw new Error(error.message);
}

/** The client ids this person made view-only (`agent_client_modes`; the MCP server reads the same row). */
export async function listViewOnlyClients(db: {
  from(table: 'agent_client_modes'): {
    select(columns: string): PromiseLike<{
      data: { client_id: string; read_only: boolean }[] | null;
      error: { message: string } | null;
    }>;
  };
}): Promise<Set<string>> {
  const { data, error } = await db.from('agent_client_modes').select('client_id, read_only');
  if (error) throw new Error(error.message);
  return new Set((data ?? []).filter((r) => r.read_only).map((r) => r.client_id));
}

export async function setViewOnly(
  db: {
    rpc(
      fn: 'waves_set_agent_read_only',
      args: { p_client_id: string; p_read_only: boolean },
    ): PromiseLike<{ error: { message: string } | null }>;
  },
  clientId: string,
  viewOnly: boolean,
): Promise<void> {
  const { error } = await db.rpc('waves_set_agent_read_only', {
    p_client_id: clientId,
    p_read_only: viewOnly,
  });
  if (error) throw new Error(error.message);
}

/** The list without the app just disconnected. */
export function withoutApp(apps: readonly ConnectedApp[], clientId: string): ConnectedApp[] {
  return apps.filter((app) => app.clientId !== clientId);
}

/** Where the empty state sends people to learn how to connect an assistant. */
export const CONNECT_GUIDE_URL = `${process.env.NEXT_PUBLIC_SITE_URL || 'https://wavs.co.in'}/mcp`;
