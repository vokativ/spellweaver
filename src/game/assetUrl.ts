/**
 * Resolve a public asset path against Vite's configured base URL (`./` in static
 * GitHub Pages builds, `/` in dev/server builds), while remaining safe under pure Node.
 * Uses direct `import.meta.env.BASE_URL` so Vite statically substitutes it at build time.
 */
export function assetUrl(path: string): string {
  const clean = path.replace(/^\/+/, '');
  let base = '/';
  try {
    if (typeof import.meta.env.BASE_URL === 'string' && import.meta.env.BASE_URL.length > 0) {
      base = import.meta.env.BASE_URL;
    }
  } catch {
    // Pure Node runtime without Vite define substitution
  }
  if (base.endsWith('/')) return `${base}${clean}`;
  return `${base}/${clean}`;
}

/**
 * True when compiled with `npm run build:static` (`VITE_STATIC_OFFLINE=true`),
 * so hosted static builds never probe `/api/health` or expose Live API key controls.
 */
export function isStaticOfflineBuild(): boolean {
  try {
    return import.meta.env.VITE_STATIC_OFFLINE === 'true';
  } catch {
    return false;
  }
}
