import { describe, expect, it } from 'vitest';
import { extractJoinToken } from '../src/lib/joinToken';

describe('extractJoinToken', () => {
  it('reads hash links, path links and raw codes', () => {
    expect(extractJoinToken('https://waves.example/join#abc%201')).toBe('abc 1');
    expect(extractJoinToken('https://waves.example/join/token-2')).toBe('token-2');
    expect(extractJoinToken('  raw-code  ')).toBe('raw-code');
    expect(extractJoinToken('')).toBeNull();
  });
});
