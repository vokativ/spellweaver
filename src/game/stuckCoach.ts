/**
 * Asks the server for a deeper hint when the player is stuck (several misses or lucky guesses in
 * a row). Uses the same key and cast mode as spells: a BYOK key if set, Simulator Mode never
 * spends a key (the server answers with a local hint).
 */
import { localStuckHint } from '../../shared/stuckHints.js';
import { isStaticOfflineBuild } from './assetUrl';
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

export async function fetchStuckCoaching(
  payload: StuckPayload,
  zoneId: number,
  staticOffline = isStaticOfflineBuild(),
  serverKeyConfigured = false
): Promise<string> {
  const localFallback = () => localStuckHint(payload.attempts);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const byok = readLocal(BYOK_STORAGE_KEY).trim();
  if (byok) headers['x-gemini-api-key'] = byok;
  let mode = 'auto';
  try {
    const raw = JSON.parse(readLocal(SETTINGS_STORAGE_KEY) || '{}')?.castMode;
    if (typeof raw === 'string') {
      mode = raw;
      headers['x-cast-mode'] = raw;
    }
  } catch {
    // default cast mode
  }
  const stayLocal =
    staticOffline ||
    mode === 'simulator' ||
    (mode === 'auto' && !serverKeyConfigured && !byok);
  if (stayLocal) return localFallback();
  try {
    const res = await fetch('/api/stuck-coach', {
      method: 'POST',
      headers,
      body: JSON.stringify({ zoneId, screenGoal: payload.screenGoal, board: payload.board, attempts: payload.attempts }),
      signal: AbortSignal.timeout(11000),
    });
    if (!res.ok) return localFallback();
    const data = await res.json();
    return typeof data?.line === 'string' && data.line.trim() ? data.line : localFallback();
  } catch {
    return localFallback();
  }
}
