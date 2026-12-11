/**
 * Public-address placeholders in dictionary copy ({appHost}, {appUrl},
 * {siteHost}, {supportEmail}), filled from the same env vars as `lib/site.ts`
 * so the FAQ, MCP setup steps and JSON-LD follow the configured domain.
 * Unset env keeps the current wavs.co.in text. No imports: tests load it directly.
 */
type Env = Record<string, string | undefined>;

export function publicTokens(env: Env): Record<string, string> {
  const siteUrl = env.NEXT_PUBLIC_SITE_URL ?? 'https://wavs.co.in';
  const appUrl = env.NEXT_PUBLIC_APP_URL ?? 'https://app.wavs.co.in';
  return {
    siteUrl,
    siteHost: new URL(siteUrl).host,
    appUrl,
    appHost: new URL(appUrl).host,
    supportEmail: env.NEXT_PUBLIC_SUPPORT_EMAIL ?? 'hello@wavs.co.in',
  };
}

/** Replace `{token}` everywhere in a JSON-shaped value; unknown tokens stay. */
export function fillTokens<T>(value: T, tokens: Record<string, string>): T {
  const json = JSON.stringify(value).replace(/\{(\w+)\}/g, (m, key: string) =>
    key in tokens ? JSON.stringify(tokens[key]).slice(1, -1) : m,
  );
  return JSON.parse(json) as T;
}
