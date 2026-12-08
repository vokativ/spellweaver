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
 *   CLASS_CODE=off      no code (only for a trusted private network)
 *   (unset)             localhost-only server: no code; reachable server: a fresh random code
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

/**
 * @returns {{ code: string | null, generated: boolean }}
 */
export function resolveClassCode(env = process.env, host = "127.0.0.1") {
  const raw = env.CLASS_CODE?.trim();
  if (raw) {
    if (/^(off|none|0|false|no)$/i.test(raw)) return { code: null, generated: false };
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

/** May this request use the server's key? */
export function requestHasClassAccess(req) {
  return classCodeMatches(activeCode, req.header(CLASS_CODE_HEADER));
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
