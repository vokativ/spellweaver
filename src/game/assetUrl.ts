/**
 * Resolve a public asset path against Vite's configured base URL (`./` in static
 * GitHub Pages builds, `/` in dev/server builds), while remaining safe under pure Node.
 */
export function assetUrl(path: string): string {
  const clean = path.replace(/^\/+/, '');
  const metaEnv = (import.meta as { env?: { BASE_URL?: string } } | undefined)?.env;
  const base = metaEnv?.BASE_URL || '/';
  if (base.endsWith('/')) return `${base}${clean}`;
  return `${base}/${clean}`;
}
