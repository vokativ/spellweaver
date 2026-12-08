/**
 * Class link support. The teacher shares `/?class=CODE`; the code lets this player use the
 * server's Gemini key (see server/classCode.js). It is remembered on this device and removed
 * from the address bar. A random player id lets the server rate-limit students one by one even
 * when the whole school shares one internet address.
 */

const CODE_KEY = 'gg_class_code';
const PLAYER_KEY = 'gg_player_id';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: works for this page only */
  }
}

function randomId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function installClassAccess(): void {
  if (typeof window === 'undefined') return;

  let code = read(CODE_KEY);
  const url = new URL(window.location.href);
  const fromLink = url.searchParams.get('class');
  if (fromLink !== null) {
    code = fromLink.trim().slice(0, 64);
    write(CODE_KEY, code);
    url.searchParams.delete('class');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }

  let player = read(PLAYER_KEY);
  if (!player) {
    player = randomId();
    write(PLAYER_KEY, player);
  }

  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const target =
      typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
    const resolved = new URL(target, window.location.href);
    // Only our own API: never send the code anywhere else
    if (resolved.origin !== window.location.origin || !resolved.pathname.startsWith('/api/')) {
      return originalFetch(input, init);
    }
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (code) headers.set('x-class-code', code);
    headers.set('x-player-id', player!);
    return originalFetch(input, { ...init, headers });
  };
}
