/**
 * Class code: keeps a server key from being spent by anyone who finds the address.
 *
 * When the server has a GEMINI_API_KEY and other computers can reach it (a classroom laptop on
 * the school network, or Cloud Run), it only spends that key for players who joined through the
 * class link (`/?class=CODE`). The teacher does nothing extra: the server prints the class link
 * and they share it instead of the bare address. Players without the code still play, in
 * Simulator Mode or with their own key (BYOK is never blocked).
 *
 *   CLASS_CODE=abc123   use this code (e.g. to keep the same link across restarts)
 *   CLASS_CODE=off      no code (only for a trusted private network; ignored on Cloud Run)
 *   (unset)             localhost-only server: no code; reachable server: a fresh random code
 *
 * Guessing is slowed down: after a few wrong codes from one address, that address can't use
 * the key for a while (players with the right link never send a wrong code).
 */

import crypto from "node:crypto";
import os from "node:os";

export const CLASS_CODE_HEADER = "x-class-code";
export const PLAYER_ID_HEADER = "x-player-id";

// No 0/O, 1/l/I: easy to read off a projector
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function generateClassCode(length = 8) {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);
const OFF_RE = /^(off|none|0|false|no)$/i;
export const MIN_CLASS_CODE_LENGTH = 8;

/** A code that must never guard a key on the internet: "off", or short enough to guess. */
export function isWeakClassCode(code) {
  const c = String(code ?? "").trim();
  return !c || OFF_RE.test(c) || c.length < MIN_CLASS_CODE_LENGTH;
}

/**
 * @returns {{ code: string | null, generated: boolean }}
 */
export function resolveClassCode(env = process.env, host = "127.0.0.1") {
  const raw = env.CLASS_CODE?.trim();
  // On Cloud Run the game is on the public internet: never run a key there without a code
  const onCloudRun = Boolean(env.K_SERVICE);
  if (raw && !(onCloudRun && OFF_RE.test(raw))) {
    if (OFF_RE.test(raw)) return { code: null, generated: false };
    return { code: raw, generated: false };
  }
  const hasServerKey = Boolean(env.GEMINI_API_KEY?.trim());
  if (!hasServerKey || LOOPBACK.has(host)) return { code: null, generated: false };
  return { code: generateClassCode(), generated: true };
}

/** Constant-time match of the request's class code. A null code means none is required. */
export function classCodeMatches(expected, provided) {
  if (!expected) return true;
  if (typeof provided !== "string" || provided.length === 0) return false;
  const a = Buffer.from(expected.trim().toLowerCase());
  const b = Buffer.from(provided.trim().toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** The current class code (set once at start-up by the server). */
let activeCode = null;
export function setActiveClassCode(code) {
  activeCode = code || null;
}
export function getActiveClassCode() {
  return activeCode;
}

/** Wrong codes per address: after MAX_WRONG_CODES in WRONG_CODE_WINDOW_MS that address is locked out. */
export const MAX_WRONG_CODES = 20;
const WRONG_CODE_WINDOW_MS = 15 * 60_000;
const wrongCodes = new Map(); // ip -> { count, resetAt }
const sweep = setInterval(() => {
  const now = Date.now();
  for (const [ip, b] of wrongCodes) if (b.resetAt <= now) wrongCodes.delete(ip);
}, 60_000);
sweep.unref?.();

/** For tests. */
export function resetWrongCodes() {
  wrongCodes.clear();
}

/** May this request use the server's key? */
export function requestHasClassAccess(req) {
  if (!activeCode) return true;
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const now = Date.now();
  let bucket = wrongCodes.get(ip);
  if (bucket && bucket.resetAt <= now) {
    wrongCodes.delete(ip);
    bucket = undefined;
  }
  if (bucket && bucket.count >= MAX_WRONG_CODES) return false;
  const provided = req.header(CLASS_CODE_HEADER);
  const ok = classCodeMatches(activeCode, provided);
  if (!ok && typeof provided === "string" && provided.length > 0) {
    if (!bucket) {
      bucket = { count: 0, resetAt: now + WRONG_CODE_WINDOW_MS };
      wrongCodes.set(ip, bucket);
    }
    bucket.count += 1;
  }
  return ok;
}

/**
 * Rate-limit bucket for a request. A school network often shows every student as one IP, so
 * players who joined with the class code are counted one by one (by their random player id).
 */
export function rateLimitKey(req) {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const player = req.header(PLAYER_ID_HEADER);
  if (activeCode && typeof player === "string" && /^[a-z0-9-]{8,64}$/i.test(player) && requestHasClassAccess(req)) {
    return `${ip}|${player}`;
  }
  return ip;
}

// Virtual machine, container and VPN adapters: students can't reach these
const VIRTUAL_ADAPTER = /^(bridge|utun|vmnet|vboxnet|docker|veth|br-|virbr|tun|tap|awdl|llw|zt|tailscale|wg|vethernet)/i;
const isCarrierGrade = (ip) => {
  const [a, b] = ip.split(".").map(Number);
  return a === 100 && b >= 64 && b <= 127; // 100.64.0.0/10 (VPNs such as Tailscale)
};

/**
 * This computer's addresses on the local network, for the class link: real Wi-Fi/Ethernet
 * adapters first. Falls back to every address when none looks real.
 * @param {ReturnType<typeof os.networkInterfaces>} [interfaces]
 */
export function lanAddresses(interfaces = os.networkInterfaces()) {
  const all = [];
  for (const [name, list] of Object.entries(interfaces)) {
    for (const a of list || []) {
      if (a.family === "IPv4" && !a.internal) all.push({ name, ip: a.address });
    }
  }
  const real = all.filter((a) => !VIRTUAL_ADAPTER.test(a.name) && !isCarrierGrade(a.ip));
  return (real.length ? real : all).map((a) => a.ip);
}

export function classLink(base, code) {
  return code ? `${base}/?class=${encodeURIComponent(code)}` : base;
}
