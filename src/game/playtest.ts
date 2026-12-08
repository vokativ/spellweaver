/**
 * Play-test recorder: when on, writes down everything a play-through does, in order —
 * every spell typed, what the scorer recognised (habits, highlighted words), what the game then did
 * (captions, wizard voice, pass/miss verdicts, battle state), and the tokens each API call used.
 *
 * Turn on: Settings → "Play-test recorder", or open the game with `?playtest=1` (`?playtest=0` turns it off).
 * Events are kept in this browser (Download in Settings) and, on a dev server, appended to
 * `playtests/<session>.jsonl` on disk. `node scripts/playtest-report.mjs` turns that into a report.
 *
 * Never records the API key or the avatar photo.
 */

export interface PlaytestEvent {
  t: number;
  seq: number;
  type: string;
  [key: string]: unknown;
}

const ENABLED_KEY = 'gg_playtest_enabled';
const SESSION_KEY = 'gg_playtest_session';
const EVENTS_KEY = 'gg_playtest_events';
const LABEL_KEY = 'gg_playtest_label';
const MAX_LOCAL_EVENTS = 4000;
const FLUSH_MS = 2000;

type Listener = () => void;

function newSessionId(label = ''): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  return slug ? `${stamp}-${slug}` : stamp;
}

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage full or private mode: the server copy still works
  }
}

/** Keeps only the request fields that explain a reaction (never keys or photos). */
function summariseRequest(path: string, body: any): Record<string, unknown> | undefined {
  if (!body || typeof body !== 'object') return undefined;
  if (path === '/api/cast') {
    const enc = body.encounter ?? {};
    return {
      transcript: body.transcript,
      inputMethod: body.inputMethod,
      encounter: {
        zoneId: enc.zoneId,
        lessonId: enc.lessonId,
        targetName: enc.targetName,
        targetWeakSpot: enc.targetWeakSpot,
        hazards: enc.hazards,
        requiredHabits: enc.requiredHabits,
      },
      aiTips: body.options?.enableAiTips,
    };
  }
  if (path === '/api/tts') return { text: body.text };
  if (path === '/api/avatar') return { photo: 'omitted' };
  const copy = { ...body };
  delete copy.image;
  delete copy.photo;
  return copy;
}

function summariseResponse(path: string, data: any): unknown {
  if (!data || typeof data !== 'object') return data;
  if (path === '/api/cast') {
    const habits: Record<string, string> = {};
    for (const [k, v] of Object.entries<any>(data.habits ?? {})) {
      habits[k] = `${v?.passed ? 'pass' : 'fail'} ${Number(v?.probability ?? 0).toFixed(2)}`;
    }
    const triggers: Record<string, unknown> = {};
    for (const [k, v] of Object.entries<any>(data.familiarTriggers ?? {})) {
      if (v && v !== 'idle') triggers[k] = v;
    }
    return {
      engine: data.engine,
      fallbackReason: data.fallbackReason,
      latencyMs: data.latencyMs,
      outcome: data.outcome,
      miscastCause: data.miscastCause,
      spellSchool: data.spellSchool,
      habits,
      recognised: (data.highlights ?? []).map((h: any) => `${h.habit}: "${h.text}"`),
      coachTip: data.coachTip,
      tipSource: data.tipSource,
      familiarTriggers: Object.keys(triggers).length ? triggers : undefined,
    };
  }
  if (path === '/api/avatar') return { ok: data.ok, fallback: data.fallback };
  const text = JSON.stringify(data);
  return text.length > 3000 ? `${text.slice(0, 3000)}…` : data;
}

/** After this long without events, a page load starts a new recording file. */
const NEW_SESSION_GAP_MS = 10 * 60 * 1000;

class PlaytestRecorder {
  enabled = false;
  sessionId = '';
  label = '';
  events: PlaytestEvent[] = [];
  serverFile: string | null = null;
  serverLogAvailable = true;
  private seq = 0;
  private pending: PlaytestEvent[] = [];
  private flushTimer: number | null = null;
  private listeners = new Set<Listener>();
  private fetchInstalled = false;
  private originalFetch: typeof fetch | null = null;

  init(): void {
    if (typeof window === 'undefined') return;
    const param = new URLSearchParams(window.location.search).get('playtest');
    if (param !== null) safeSet(ENABLED_KEY, /^(0|false|off|no)$/i.test(param) ? null : '1');
    this.label = safeGet(LABEL_KEY) ?? '';
    this.sessionId = safeGet(SESSION_KEY) ?? '';
    try {
      this.events = JSON.parse(safeGet(EVENTS_KEY) ?? '[]');
    } catch {
      this.events = [];
    }
    this.seq = this.events.length ? this.events[this.events.length - 1].seq : 0;
    if (safeGet(ENABLED_KEY) === '1') {
      // A page loaded long after the last event is a new play-test, not more of the old one
      const last = this.events[this.events.length - 1];
      if (last && Date.now() - last.t > NEW_SESSION_GAP_MS) {
        this.newSession();
      } else {
        this.start(false);
      }
    }
    window.addEventListener('pagehide', () => this.flush(true));
    (window as any).__playtest = this;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn());
  }

  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    if (on) {
      safeSet(ENABLED_KEY, '1');
      this.start(false);
    } else {
      this.log('session-paused', {});
      this.flush();
      this.enabled = false;
      safeSet(ENABLED_KEY, null);
      this.notify();
    }
  }

  setLabel(label: string): void {
    this.label = label.slice(0, 60);
    safeSet(LABEL_KEY, this.label);
    this.notify();
  }

  /** Starts a new recording (new file); the old one stays on disk / in the download. */
  newSession(): void {
    this.flush();
    this.events = [];
    this.seq = 0;
    this.serverFile = null;
    safeSet(EVENTS_KEY, '[]');
    this.sessionId = '';
    this.start(true);
  }

  private start(forceNew: boolean): void {
    this.enabled = true;
    if (forceNew || !this.sessionId) {
      this.sessionId = newSessionId(this.label);
      safeSet(SESSION_KEY, this.sessionId);
    }
    this.installFetch();
    this.log('session-start', {
      label: this.label || undefined,
      url: window.location.pathname + window.location.search,
      userAgent: navigator.userAgent,
      screen: `${window.innerWidth}x${window.innerHeight}`,
      resumed: !forceNew && this.events.length > 0,
    });
    this.notify();
  }

  log(type: string, data: Record<string, unknown>): void {
    if (!this.enabled) return;
    this.seq += 1;
    const ev: PlaytestEvent = { t: Date.now(), seq: this.seq, type, ...data };
    this.events.push(ev);
    if (this.events.length > MAX_LOCAL_EVENTS) this.events.splice(0, this.events.length - MAX_LOCAL_EVENTS);
    this.pending.push(ev);
    if (this.flushTimer === null) {
      this.flushTimer = window.setTimeout(() => this.flush(), FLUSH_MS);
    }
    this.notify();
  }

  /** Sends queued events to the dev server and saves the local copy. */
  flush(onUnload = false): void {
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    safeSet(EVENTS_KEY, JSON.stringify(this.events));
    if (!this.pending.length || !this.sessionId || !this.serverLogAvailable) return;
    const batch = this.pending.splice(0, this.pending.length);
    const body = JSON.stringify({ session: this.sessionId, events: batch });
    if (onUnload && navigator.sendBeacon) {
      navigator.sendBeacon('/api/playtest/events', new Blob([body], { type: 'application/json' }));
      return;
    }
    const doFetch = this.originalFetch ?? window.fetch.bind(window);
    doFetch('/api/playtest/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
      .then(async (res) => {
        if (res.status === 404) {
          // Production server without PLAYTEST_LOG=1: keep the browser copy only
          this.serverLogAvailable = false;
        } else if (res.ok) {
          const data = await res.json().catch(() => null);
          this.serverFile = data?.file ?? this.serverFile;
        } else {
          this.pending.unshift(...batch);
        }
        this.notify();
      })
      .catch(() => {
        this.pending.unshift(...batch);
      });
  }

  download(): void {
    this.flush();
    const lines = this.events.map((e) => JSON.stringify(e)).join('\n') + '\n';
    const blob = new Blob([lines], { type: 'application/x-ndjson' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `playtest-${this.sessionId || 'session'}.jsonl`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /** Logs every /api call with its request, reply and token usage. */
  private installFetch(): void {
    if (this.fetchInstalled) return;
    this.fetchInstalled = true;
    const original = window.fetch.bind(window);
    this.originalFetch = original;
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const path = url.replace(/^https?:\/\/[^/]+/, '').split('?')[0];
      if (!this.enabled || !path.startsWith('/api/') || path.startsWith('/api/playtest')) {
        return original(input, init);
      }
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      headers.set('x-playtest-session', this.sessionId);
      let reqBody: any;
      try {
        reqBody = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      } catch {
        reqBody = undefined;
      }
      const started = performance.now();
      const callSeq = this.seq + 1;
      this.log('api-request', { path, request: summariseRequest(path, reqBody) });
      try {
        const res = await original(input, { ...init, headers });
        const ms = Math.round(performance.now() - started);
        let usage: unknown;
        try {
          const raw = res.headers.get('x-playtest-usage');
          usage = raw ? JSON.parse(raw) : undefined;
        } catch {
          usage = undefined;
        }
        const type = res.headers.get('content-type') || '';
        let response: unknown;
        if (type.includes('application/json')) {
          response = summariseResponse(path, await res.clone().json().catch(() => null));
        } else if (type.startsWith('audio/')) {
          response = `audio (${res.headers.get('content-length') ?? '?'} bytes)`;
        } else {
          response = res.status === 204 ? 'no content (fallback)' : type || 'empty';
        }
        this.log('api-response', { path, requestSeq: callSeq, status: res.status, ms, usage, response });
        return res;
      } catch (err) {
        this.log('api-response', {
          path,
          requestSeq: callSeq,
          status: 0,
          ms: Math.round(performance.now() - started),
          error: (err as Error)?.name === 'AbortError' ? 'aborted (timeout or cancelled)' : 'network error',
        });
        throw err;
      }
    };
  }
}

export const playtest = new PlaytestRecorder();
