/** Extract a group invite token from a pasted URL, /join/token path, fragment, or raw code. */
export function extractJoinToken(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  try {
    const url = new URL(value, 'https://waves.invalid');
    const hash = decodeURIComponent(url.hash.replace(/^#/, '')).trim();
    if (hash) return hash;
    const parts = url.pathname.split('/').filter(Boolean);
    const joinAt = parts.lastIndexOf('join');
    const pathToken = joinAt >= 0 ? parts[joinAt + 1] : undefined;
    if (pathToken) return decodeURIComponent(pathToken).trim() || null;
    if (/^[a-z][a-z\d+.-]*:/i.test(value) || value.startsWith('/')) return null;
  } catch {
    // Treat malformed URL syntax as a raw invite code below.
  }
  return value.replace(/^#/, '').trim() || null;
}
