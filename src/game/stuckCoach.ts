/**
 * Asks the server for a deeper hint when the player is stuck (several misses or lucky guesses in
 * a row). Uses the same key and cast mode as spells: a BYOK key if set, Simulator Mode never
 * spends a key (the server answers with a local hint).
 */
import type { StuckPayload } from './battleArena';

const BYOK_STORAGE_KEY = 'gg_byok_gemini_key';
const SETTINGS_STORAGE_KEY = 'gg_settings_v4';

function readLocal(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

export async function fetchStuckCoaching(payload: StuckPayload, zoneId: number): Promise<string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const byok = readLocal(BYOK_STORAGE_KEY).trim();
  if (byok) headers['x-gemini-api-key'] = byok;
  try {
    const mode = JSON.parse(readLocal(SETTINGS_STORAGE_KEY) || '{}')?.castMode;
    if (typeof mode === 'string') headers['x-cast-mode'] = mode;
  } catch {
    // default cast mode
  }
  try {
    const res = await fetch('/api/stuck-coach', {
      method: 'POST',
      headers,
      body: JSON.stringify({ zoneId, screenGoal: payload.screenGoal, board: payload.board, attempts: payload.attempts }),
      signal: AbortSignal.timeout(11000),
    });
    if (!res.ok) return '';
    const data = await res.json();
    return typeof data?.line === 'string' ? data.line : '';
  } catch {
    return '';
  }
}
