/** Dev-only timeline of the 3D manta's load (and the mic), so slowness is measured, not guessed. */

let origin: number | null = null;

export function resetMantaTrace(): void {
  origin = null;
}

export function traceManta(label: string): void {
  if (!__DEV__) return;
  const now = Date.now();
  origin ??= now;
  console.log(`[manta] ${label} +${now - origin}ms`);
}
