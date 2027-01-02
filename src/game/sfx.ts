import { enqueueVoiceLine, voiceDecision } from '../../shared/gameRules.js';
import { assetUrl, isStaticOfflineBuild } from './assetUrl.ts';
import { playtest } from './playtest.ts';
// Adaptive Fantasy RPG Soundtrack (Lyria-3.5 BGM + Web Audio Synth Fallback),
// Procedural Web Audio API SFX & Spoken Archmage Coach.
// Respects muted, musicEnabled, voiceCoachEnabled, and classroomSilentMode.

const BYOK_STORAGE_KEY = 'gg_byok_gemini_key';
const TTS_FETCH_TIMEOUT_MS = 8500;
const MAX_CLIENT_TTS_CACHE = 40;

// Procedural fallback synthesizer constants
const MUSIC_IDLE_GAIN = 0.16;
const MUSIC_FOCUS_GAIN = 0.055;
const MUSIC_IDLE_FILTER_HZ = 1800;
const MUSIC_FOCUS_FILTER_HZ = 750;

// Pre-composed Lyria-3.5 zone BGM constants
type MusicZoneId = 1 | 2 | 3 | 4;

const ZONE_BGM_URLS: Record<MusicZoneId, string> = {
  1: assetUrl('audio/bgm/zone1-meadow.mp3'),
  2: assetUrl('audio/bgm/zone2-dojo.mp3'),
  3: assetUrl('audio/bgm/zone3-ruins.mp3'),
  4: assetUrl('audio/bgm/zone4-hydra.mp3'),
};

const BGM_IDLE_VOLUME = 0.28;
const BGM_FOCUS_VOLUME = 0.085;
const BGM_CROSSFADE_MS = 950;
const BGM_DUCK_FADE_MS = 220;
const BGM_FADE_TICK_MS = 32;
const BGM_LOAD_FALLBACK_MS = 2500;

export class SoundEffects {
  private ctx: AudioContext | null = null;
  private muted = false;
  private musicEnabled = true;
  private voiceCoachEnabled = true;
  private classroomSilentMode = false;
  private castMode: 'auto' | 'simulator' | 'live' = 'auto';
  private staticOffline = isStaticOfflineBuild();
  private serverKeyConfigured = false;

  // Adaptive music engine state (Lyria BGM tracks + WebAudio fallback)
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private musicTimer: number | null = null;
  private musicZone: MusicZoneId = 1;
  private musicFocusDuck = false;
  private musicStep = 0;

  // Zone BGM HTMLAudioElement crossfade deck
  private bgmTracks: Map<MusicZoneId, HTMLAudioElement> = new Map();
  private bgmFailedZones: Set<MusicZoneId> = new Set();
  private bgmLoadedZones: Set<MusicZoneId> = new Set();
  private bgmFadeTimer: number | null = null;
  private bgmLastFadeTs = 0;
  private bgmFadeDurationMs = BGM_CROSSFADE_MS;
  private bgmFallbackTimer: number | null = null;
  private bgmPendingUnlock = false;
  private bgmUserUnlocked = false;

  // Voice Coach state (Pre-recorded manifest + Gemini TTS + Web Speech fallback)
  private lastSpokenAt = 0;
  private lastSpokenText = '';
  private voiceRequestSeq = 0;
  private activeTtsAudio: HTMLAudioElement | null = null;
  private activeTtsAbort: AbortController | null = null;
  private ttsAudioCache: Map<string, string> = new Map();
  private voiceManifest: Record<string, string> | null = null;
  private voiceManifestPromise: Promise<Record<string, string>> | null = null;
  private pendingAutoplayVoice: { objectUrl?: string; text: string; seq: number } | null = null;
  private autoplayUnlockBound: (() => void) | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      void this.loadVoiceManifest();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMusicState();
    if (muted) {
      this.cancelVoiceCoach();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    this.syncMusicState();
  }

  setVoiceCoachOptions(enabled: boolean, classroomSilentMode: boolean): void {
    this.voiceCoachEnabled = enabled;
    this.classroomSilentMode = classroomSilentMode;
    this.syncMusicState();
    if (!enabled || classroomSilentMode) {
      this.cancelVoiceCoach();
    }
  }

  setMusicZone(zoneId: MusicZoneId, arcaneFocus: boolean): void {
    const zoneChanged = this.musicZone !== zoneId;
    const focusChanged = this.musicFocusDuck !== arcaneFocus;
    this.musicZone = zoneId;
    this.musicFocusDuck = arcaneFocus;

    // Keep WebAudio fallback nodes in sync if active
    if (this.ctx && this.musicGain && this.musicFilter) {
      const now = this.ctx.currentTime;
      const targetGain = arcaneFocus ? MUSIC_FOCUS_GAIN : MUSIC_IDLE_GAIN;
      const targetFreq = arcaneFocus ? MUSIC_FOCUS_FILTER_HZ : MUSIC_IDLE_FILTER_HZ;
      this.musicGain.gain.setTargetAtTime(targetGain, now, 0.08);
      this.musicFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);
    }

    if (zoneChanged) {
      this.bgmFadeDurationMs = BGM_CROSSFADE_MS;
    } else if (focusChanged) {
      this.bgmFadeDurationMs = BGM_DUCK_FADE_MS;
    }

    this.syncMusicState();
  }

  unlockFromGesture(): void {
    this.bgmUserUnlocked = true;
    this.bgmPendingUnlock = false;

    const ctx = this.ensureContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx
          .resume()
          .then(() => {
            this.syncMusicState();
          })
          .catch(() => {});
      }
    }

    this.syncMusicState();
    this.flushPendingAutoplayVoice();
  }

  destroy(): void {
    this.stopAllBgmTracks(true);
    this.stopMusicLoop();
    this.cancelVoiceCoach();
    this.disarmAutoplayUnlockListeners();
    if (typeof URL !== 'undefined') {
      for (const objectUrl of this.ttsAudioCache.values()) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // Ignore revoke errors
        }
      }
    }
    this.ttsAudioCache.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx
        .resume()
        .then(() => {
          this.syncMusicState();
        })
        .catch(() => {});
    }
    return this.ctx;
  }

  private ensureMusicNodes(): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (!this.musicFilter || !this.musicGain) {
      this.musicFilter = ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = this.musicFocusDuck
        ? MUSIC_FOCUS_FILTER_HZ
        : MUSIC_IDLE_FILTER_HZ;
      this.musicFilter.Q.value = 0.65;

      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = this.musicFocusDuck ? MUSIC_FOCUS_GAIN : MUSIC_IDLE_GAIN;

      this.musicFilter.connect(this.musicGain);
      this.musicGain.connect(ctx.destination);
    }
    return true;
  }

  private shouldPlayMusic(): boolean {
    return !this.muted && this.musicEnabled && !this.classroomSilentMode;
  }

  private getTargetBgmVolume(): number {
    return this.musicFocusDuck ? BGM_FOCUS_VOLUME : BGM_IDLE_VOLUME;
  }

  private clearBgmFallbackTimer(): void {
    if (this.bgmFallbackTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.bgmFallbackTimer);
      this.bgmFallbackTimer = null;
    }
  }

  private clearBgmFadeTimer(): void {
    if (this.bgmFadeTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmFadeTimer);
      this.bgmFadeTimer = null;
    }
  }

  private getOrCreateBgmTrack(zone: MusicZoneId): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    const existing = this.bgmTracks.get(zone);
    if (existing) return existing;

    const audio = new Audio(ZONE_BGM_URLS[zone]);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;

    audio.addEventListener('canplay', () => {
      this.bgmLoadedZones.add(zone);
      this.bgmFailedZones.delete(zone);
      if (zone === this.musicZone && this.shouldPlayMusic()) {
        this.clearBgmFallbackTimer();
        if (this.bgmUserUnlocked && audio.paused && !this.bgmPendingUnlock) {
          this.startBgmTrackPlayback(zone, audio);
        }
      }
    });

    audio.addEventListener('playing', () => {
      this.bgmLoadedZones.add(zone);
      this.bgmFailedZones.delete(zone);
      if (zone === this.musicZone) {
        this.clearBgmFallbackTimer();
        this.stopMusicLoop();
        this.ensureBgmFadeLoop();
      }
    });

    audio.addEventListener('error', () => {
      this.bgmFailedZones.add(zone);
      this.bgmLoadedZones.delete(zone);
      if (zone === this.musicZone && this.shouldPlayMusic()) {
        this.clearBgmFallbackTimer();
        this.startProceduralFallbackIfReady();
      }
    });

    this.bgmTracks.set(zone, audio);
    return audio;
  }

  private startBgmTrackPlayback(zone: MusicZoneId, audio: HTMLAudioElement): void {
    if (!this.shouldPlayMusic() || zone !== this.musicZone) return;

    if (audio.paused) {
      try {
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err: unknown) => {
            if (zone !== this.musicZone || !this.shouldPlayMusic()) return;
            const errName =
              err && typeof err === 'object' && 'name' in err
                ? String((err as { name?: unknown }).name)
                : '';
            if (errName === 'NotAllowedError') {
              // Browser blocked autoplay before user gesture — arm unlock listeners
              this.bgmPendingUnlock = true;
              this.armAutoplayUnlockListeners();
              return;
            }
            // Genuine decode/network failure — fall back to procedural WebAudio synth
            this.bgmFailedZones.add(zone);
            this.clearBgmFallbackTimer();
            this.startProceduralFallbackIfReady();
          });
        }
      } catch {
        this.bgmFailedZones.add(zone);
        this.clearBgmFallbackTimer();
        this.startProceduralFallbackIfReady();
        return;
      }
    }

    this.ensureBgmFadeLoop();
  }

  private ensureBgmFadeLoop(): void {
    if (typeof window === 'undefined') return;
    if (this.bgmFadeTimer !== null) return;

    this.bgmLastFadeTs = performance.now();
    this.bgmFadeTimer = window.setInterval(() => {
      const now = performance.now();
      const dtMs = Math.max(1, Math.min(120, now - this.bgmLastFadeTs));
      this.bgmLastFadeTs = now;

      const fadeMs = Math.max(80, this.bgmFadeDurationMs);
      const maxStep = (BGM_IDLE_VOLUME * dtMs) / fadeMs;
      const playAllowed = this.shouldPlayMusic();
      const activeTarget = playAllowed ? this.getTargetBgmVolume() : 0;

      let stillAnimating = false;

      for (const [zone, audio] of this.bgmTracks.entries()) {
        const isTargetZone =
          playAllowed && zone === this.musicZone && !this.bgmFailedZones.has(zone);
        const target = isTargetZone ? activeTarget : 0;
        const current = audio.volume;
        const diff = target - current;

        if (Math.abs(diff) <= 0.004) {
          audio.volume = Math.max(0, Math.min(1, target));
          if (target === 0 && !audio.paused) {
            try {
              audio.pause();
            } catch {
              // Ignore pause errors
            }
          }
        } else {
          const next = current + Math.sign(diff) * Math.min(Math.abs(diff), maxStep);
          audio.volume = Math.max(0, Math.min(1, next));
          stillAnimating = true;
        }
      }

      if (!stillAnimating) {
        this.clearBgmFadeTimer();
      }
    }, BGM_FADE_TICK_MS);
  }

  private stopAllBgmTracks(release = false): void {
    this.clearBgmFadeTimer();
    this.clearBgmFallbackTimer();
    for (const audio of this.bgmTracks.values()) {
      try {
        audio.pause();
        audio.volume = 0;
        if (release) {
          audio.removeAttribute('src');
          audio.load();
        }
      } catch {
        // Ignore cleanup errors
      }
    }
    if (release) {
      this.bgmTracks.clear();
      this.bgmLoadedZones.clear();
      this.bgmFailedZones.clear();
    }
  }

  private startProceduralFallbackIfReady(): void {
    if (!this.shouldPlayMusic() || typeof window === 'undefined') return;
    if (this.musicTimer !== null) return;
    if (!this.ctx || this.ctx.state === 'suspended') return;
    this.startMusicLoop();
  }

  private syncMusicState(): void {
    if (!this.shouldPlayMusic()) {
      this.stopAllBgmTracks(false);
      this.stopMusicLoop();
      return;
    }
    if (typeof window === 'undefined') return;

    const zone = this.musicZone;

    // If this zone's MP3 track failed to load/play, seamlessly use the procedural synth fallback
    if (this.bgmFailedZones.has(zone)) {
      this.ensureBgmFadeLoop();
      this.startProceduralFallbackIfReady();
      return;
    }

    // Do not attempt audio playback until a user gesture has unlocked audio
    if (!this.bgmUserUnlocked && (!this.ctx || this.ctx.state === 'suspended')) {
      this.bgmPendingUnlock = true;
      this.armAutoplayUnlockListeners();
      return;
    }

    const track = this.getOrCreateBgmTrack(zone);
    if (!track) {
      this.startProceduralFallbackIfReady();
      return;
    }

    // Start (or crossfade into) the active zone's Lyria BGM track
    this.startBgmTrackPlayback(zone, track);

    // If the MP3 is already loaded/playing, make sure the procedural fallback is off
    if (this.bgmLoadedZones.has(zone) || (!track.paused && track.readyState >= 2)) {
      this.clearBgmFallbackTimer();
      this.stopMusicLoop();
      return;
    }

    // Grace period while the MP3 buffers; fall back to procedural synth only if loading stalls
    if (this.bgmFallbackTimer === null && !this.bgmPendingUnlock) {
      this.bgmFallbackTimer = window.setTimeout(() => {
        this.bgmFallbackTimer = null;
        if (
          this.shouldPlayMusic() &&
          this.musicZone === zone &&
          !this.bgmPendingUnlock &&
          (track.paused || track.readyState < 2)
        ) {
          this.startProceduralFallbackIfReady();
        }
      }, BGM_LOAD_FALLBACK_MS);
    }
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null || typeof window === 'undefined') return;
    if (!this.ensureMusicNodes()) return;

    // Schedule first beat immediately so the player hears music on their very first gesture
    if (this.ctx && this.ctx.state === 'running') {
      this.scheduleMusicBeat();
    }

    this.musicTimer = window.setInterval(() => {
      if (!this.shouldPlayMusic() || !this.ctx || this.ctx.state !== 'running') {
        return;
      }
      this.scheduleMusicBeat();
    }, 235);
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  /** Plucked medieval harp / lute note with warm 2nd harmonic shimmer */
  private playPluckNote(freq: number, dur: number, peak: number, bright = false): void {
    if (!this.ctx || !this.musicFilter) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const g1 = this.ctx.createGain();
    const g2 = this.ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);

    g1.gain.setValueAtTime(0.0001, now);
    g1.gain.linearRampToValueAtTime(peak, now + 0.01);
    g1.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    g2.gain.setValueAtTime(0.0001, now);
    g2.gain.linearRampToValueAtTime(peak * (bright ? 0.38 : 0.24), now + 0.008);
    g2.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.55);

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(this.musicFilter);
    g2.connect(this.musicFilter);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.03);
    osc2.stop(now + dur * 0.6 + 0.03);
  }

  /** Soft medieval flute / string open-fifth drone pad */
  private playFifthsPad(rootFreq: number, dur: number, peak: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const now = this.ctx.currentTime;

    const intervals: Array<{ ratio: number; type: OscillatorType; weight: number }> = [
      { ratio: 1, type: 'triangle', weight: 1.0 },
      { ratio: 1.5, type: 'sine', weight: 0.55 },
      { ratio: 2, type: 'sine', weight: 0.22 },
    ];

    for (const voice of intervals) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = voice.type;
      osc.frequency.setValueAtTime(rootFreq * voice.ratio, now);

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak * voice.weight, now + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(g);
      g.connect(this.musicFilter);
      osc.start(now);
      osc.stop(now + dur + 0.04);
    }
  }

  /** Soft wooden frame-drum / lute-body pulse for tactical & boss zones */
  private playFrameDrum(accent: boolean): void {
    if (!this.ctx || !this.musicFilter) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 118 : 152, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 54 : 78, now + 0.11);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(accent ? 0.28 : 0.14, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    osc.connect(g);
    g.connect(this.musicFilter);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private scheduleMusicBeat(): void {
    if (!this.ctx || !this.musicFilter) return;
    const step = this.musicStep % 16;
    this.musicStep += 1;

    // Zone-adaptive medieval-fantasy RPG motifs:
    // Z1 Observatory: Mystical D Dorian harp arpeggios + ethereal open-fifth pad
    // Z2 Summoning Circle: Curious pastoral G/E lute bounce + warm wooden flute fifths
    // Z3 Courtyard: Rhythmic medieval tavern / battle pulse in A minor
    // Z4 Hydra Boss: Heroic E minor ostinato with driving fifths & urgent harp runs
    const patterns: Record<
      1 | 2 | 3 | 4,
      { arp: number[]; melody: (number | null)[]; bass: number[] }
    > = {
      1: {
        // D Dorian mystical harp (D4, F4, A4, B4, C5, A4, F4, E4)
        arp: [293.66, 349.23, 440.0, 493.88, 523.25, 440.0, 349.23, 329.63],
        melody: [587.33, null, null, null, 659.25, null, 523.25, null, 493.88, null, null, null, 440.0, null, 523.25, null],
        bass: [146.83, 146.83, 130.81, 146.83],
      },
      2: {
        // Curious pastoral lute in G Mixolydian / E minor (G4, B4, D5, E5, D5, C5, B4, A4)
        arp: [392.0, 493.88, 587.33, 659.25, 587.33, 523.25, 493.88, 440.0],
        melody: [783.99, null, 659.25, null, 587.33, null, null, null, 659.25, null, 587.33, null, 493.88, null, 587.33, null],
        bass: [196.0, 164.81, 146.83, 196.0],
      },
      3: {
        // Rhythmic medieval tavern / battle pulse in A minor
        arp: [220.0, 329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 329.63],
        melody: [659.25, null, 587.33, 523.25, 440.0, null, 523.25, null, 587.33, null, 659.25, 587.33, 523.25, null, 440.0, null],
        bass: [110.0, 110.0, 130.81, 146.83],
      },
      4: {
        // Heroic E minor ostinato for Hallucination Hydra Boss
        arp: [164.81, 246.94, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66],
        melody: [659.25, null, 783.99, null, 739.99, 659.25, 587.33, null, 659.25, null, 493.88, null, 587.33, 659.25, 783.99, null],
        bass: [82.41, 82.41, 98.0, 110.0],
      },
    };

    const pat = patterns[this.musicZone];

    // Plucked harp / lute arpeggio
    const playArp =
      this.musicZone >= 3 ||
      (this.musicZone === 2 ? step % 2 === 0 || step % 8 === 3 : step % 2 === 0);
    if (playArp) {
      const freq = pat.arp[step % pat.arp.length];
      const dur = this.musicZone === 4 ? 0.24 : this.musicZone === 3 ? 0.28 : 0.44;
      const peak = this.musicZone === 4 ? 0.26 : this.musicZone === 3 ? 0.22 : 0.2;
      this.playPluckNote(freq, dur, peak, this.musicZone === 2 || this.musicZone === 4);
    }

    // Soft flute / high harp lead motif
    const leadFreq = pat.melody[step];
    if (leadFreq !== null && this.ctx && this.musicFilter) {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(leadFreq, now);
      const dur = this.musicZone <= 2 ? 0.56 : 0.34;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(this.musicZone === 4 ? 0.17 : 0.13, now + 0.045);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(this.musicFilter);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    }

    // Warm string / flute open-fifth pad every 4 beats
    if (step % 4 === 0) {
      const bassFreq = pat.bass[Math.floor(step / 4) % pat.bass.length];
      this.playFifthsPad(bassFreq, 0.96, this.musicZone === 4 ? 0.24 : 0.2);
    }

    // Medieval frame-drum pulse for Courtyard (Z3) and Boss (Z4)
    if (this.musicZone === 3 && (step % 4 === 0 || step % 4 === 2)) {
      this.playFrameDrum(step % 4 === 0);
    } else if (this.musicZone === 4 && (step % 2 === 0 || step % 8 === 7)) {
      this.playFrameDrum(step % 4 === 0);
    }
  }

  private getByokApiKey(): string {
    if (typeof window === 'undefined') return '';
    try {
      return window.localStorage.getItem(BYOK_STORAGE_KEY)?.trim() || '';
    } catch {
      return '';
    }
  }

  private cacheClientAudioUrl(key: string, objectUrl: string): void {
    if (this.ttsAudioCache.has(key)) {
      const existing = this.ttsAudioCache.get(key);
      if (existing && existing !== objectUrl && typeof URL !== 'undefined') {
        try {
          URL.revokeObjectURL(existing);
        } catch {
          // Ignore
        }
      }
      this.ttsAudioCache.delete(key);
    } else if (this.ttsAudioCache.size >= MAX_CLIENT_TTS_CACHE) {
      const oldestKey = this.ttsAudioCache.keys().next().value;
      if (oldestKey !== undefined) {
        const oldestUrl = this.ttsAudioCache.get(oldestKey);
        this.ttsAudioCache.delete(oldestKey);
        if (oldestUrl && typeof URL !== 'undefined') {
          try {
            URL.revokeObjectURL(oldestUrl);
          } catch {
            // Ignore
          }
        }
      }
    }
    this.ttsAudioCache.set(key, objectUrl);
  }

  private armAutoplayUnlockListeners(): void {
    if (typeof window === 'undefined' || this.autoplayUnlockBound) return;
    this.autoplayUnlockBound = () => {
      this.disarmAutoplayUnlockListeners();
      this.unlockFromGesture();
    };
    window.addEventListener('pointerdown', this.autoplayUnlockBound, { capture: true, once: true });
    window.addEventListener('keydown', this.autoplayUnlockBound, { capture: true, once: true });
  }

  private disarmAutoplayUnlockListeners(): void {
    if (typeof window === 'undefined' || !this.autoplayUnlockBound) return;
    window.removeEventListener('pointerdown', this.autoplayUnlockBound, { capture: true });
    window.removeEventListener('keydown', this.autoplayUnlockBound, { capture: true });
    this.autoplayUnlockBound = null;
  }

  private flushPendingAutoplayVoice(): void {
    const pending = this.pendingAutoplayVoice;
    if (!pending) return;
    this.pendingAutoplayVoice = null;
    this.disarmAutoplayUnlockListeners();

    if (
      pending.seq !== this.voiceRequestSeq ||
      this.muted ||
      !this.voiceCoachEnabled ||
      this.classroomSilentMode
    ) {
      return;
    }

    if (pending.objectUrl) {
      this.playCachedAudioUrl(pending.objectUrl, pending.seq, pending.text, true);
    } else {
      this.speakWithWebSpeech(pending.text);
    }
  }

  private playCachedAudioUrl(
    objectUrl: string,
    seq: number,
    fallbackText: string,
    fromGesture = false
  ): void {
    if (
      seq !== this.voiceRequestSeq ||
      this.muted ||
      !this.voiceCoachEnabled ||
      this.classroomSilentMode
    ) {
      return;
    }

    try {
      const audio = new Audio(objectUrl);
      audio.volume = 0.85;
      this.activeTtsAudio = audio;
      audio.onended = () => {
        if (this.activeTtsAudio === audio) {
          this.activeTtsAudio = null;
        }
      };
      audio.onerror = () => {
        if (this.activeTtsAudio === audio) {
          this.activeTtsAudio = null;
        }
        if (seq === this.voiceRequestSeq) {
          this.speakWithWebSpeech(fallbackText);
        }
      };
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => {
          if (this.activeTtsAudio === audio) {
            this.activeTtsAudio = null;
          }
          if (seq !== this.voiceRequestSeq) return;

          const errName =
            err && typeof err === 'object' && 'name' in err
              ? String((err as { name?: unknown }).name)
              : '';
          if (!fromGesture && errName === 'NotAllowedError') {
            // Browser blocked autoplay before first gesture — queue and play on first click/key!
            this.pendingAutoplayVoice = { objectUrl, text: fallbackText, seq };
            this.armAutoplayUnlockListeners();
            return;
          }
          this.speakWithWebSpeech(fallbackText);
        });
      }
    } catch {
      this.speakWithWebSpeech(fallbackText);
    }
  }

  private selectWizardFallbackVoice(): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices || voices.length === 0) return null;

      // Prefer deep British male voices for a Gandalf / Dumbledore vibe
      const britishMale = voices.find(
        (v) =>
          /^en[-_]GB/i.test(v.lang) &&
          /(daniel|arthur|oliver|george|malcolm|male|ryan|brian)/i.test(v.name)
      );
      if (britishMale) return britishMale;

      const anyBritish = voices.find((v) => /^en[-_]GB/i.test(v.lang));
      if (anyBritish) return anyBritish;

      const englishMale = voices.find(
        (v) =>
          /^en/i.test(v.lang) &&
          /(daniel|arthur|alex|fred|tom|david|mark|male)/i.test(v.name)
      );
      if (englishMale) return englishMale;

      return voices.find((v) => /^en/i.test(v.lang)) || null;
    } catch {
      return null;
    }
  }

  private speakWithWebSpeech(clean: string): void {
    if (
      this.muted ||
      !this.voiceCoachEnabled ||
      this.classroomSilentMode ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      return;
    }
    playtest.log('voice', { text: clean, source: 'browser speech (fallback)' });
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      const voice = this.selectWizardFallbackVoice();
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = 'en-GB';
      }
      utter.rate = 0.94;
      utter.pitch = 0.85;
      utter.volume = 0.82;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore synthesis availability errors
    }
  }

  private normalizeManifestKey(text: string): string {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  setOfflineMode(mode: 'auto' | 'simulator' | 'live', staticOffline: boolean, serverKeyConfigured: boolean): void {
    this.castMode = mode;
    this.staticOffline = staticOffline;
    this.serverKeyConfigured = serverKeyConfigured;
  }

  private loadVoiceManifest(): Promise<Record<string, string>> {
    if (this.voiceManifest) {
      return Promise.resolve(this.voiceManifest);
    }
    if (this.voiceManifestPromise) {
      return this.voiceManifestPromise;
    }
    if (typeof window === 'undefined' || typeof fetch !== 'function') {
      this.voiceManifest = {};
      return Promise.resolve(this.voiceManifest);
    }

    this.voiceManifestPromise = fetch(assetUrl('audio/wizard/manifest.json'))
      .then(async (res) => {
        if (!res.ok) return {};
        const data = await res.json();
        if (!data || typeof data !== 'object') return {};
        return Object.fromEntries(
          Object.entries(data as Record<string, string>).map(([k, v]) => [
            k,
            typeof v === 'string' && v.startsWith('/') ? assetUrl(v) : v,
          ])
        );
      })
      .catch(() => ({}))
      .then((map) => {
        this.voiceManifest = map;
        return map;
      });

    return this.voiceManifestPromise;
  }

  private fetchDynamicTts(clean: string, cacheKey: string, seq: number): void {
    const byokKey = this.getByokApiKey();
    const stayLocal =
      this.staticOffline ||
      this.castMode === 'simulator' ||
      (this.castMode === 'auto' && !this.serverKeyConfigured && !byokKey);
    if (stayLocal) {
      this.speakWithWebSpeech(clean);
      return;
    }

    const controller = new AbortController();
    this.activeTtsAbort = controller;
    const timeoutId = window.setTimeout(() => {
      controller.abort();
    }, TTS_FETCH_TIMEOUT_MS);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-cast-mode': this.castMode,
    };
    if (byokKey) {
      headers['x-gemini-api-key'] = byokKey;
    }

    fetch('/api/tts', {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: clean }),
      signal: controller.signal,
    })
      .then(async (res) => {
        window.clearTimeout(timeoutId);
        if (this.activeTtsAbort === controller) {
          this.activeTtsAbort = null;
        }
        if (seq !== this.voiceRequestSeq) return;

        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.toLowerCase().startsWith('audio/')) {
          const blob = await res.blob();
          if (seq !== this.voiceRequestSeq || blob.size === 0) return;
          const objectUrl = URL.createObjectURL(blob);
          this.cacheClientAudioUrl(cacheKey, objectUrl);
          this.playCachedAudioUrl(objectUrl, seq, clean);
          return;
        }

        // Clean fallback (HTTP 204 or JSON { fallback: true })
        this.speakWithWebSpeech(clean);
      })
      .catch(() => {
        window.clearTimeout(timeoutId);
        if (this.activeTtsAbort === controller) {
          this.activeTtsAbort = null;
        }
        // Only fall back if this request is still current (not cancelled by user opening mic)
        if (seq === this.voiceRequestSeq) {
          this.speakWithWebSpeech(clean);
        }
      });
  }

  /**
   * Speak Archmage guidance using pre-recorded `/audio/wizard/` clips when available (0 tokens!),
   * otherwise via Gemini TTS (`POST /api/tts`, cached client-side), falling back seamlessly to
   * Web Speech synthesis if unavailable or timed out.
   * Instantly silenced when `cancelVoiceCoach()` is called.
   */
  /** The line now playing, for the play-test recorder's "cut off" note. */
  private playtestVoiceText = '';
  /** Instructions and hints are not cut off by a newer line: that line waits for them. */
  private currentProtected = false;
  private queuedLines: Array<{ text: string; protect: boolean }> = [];

  /** Plays a line that waited for a protected one, once the voice is free. Call every frame. */
  pumpVoiceQueue(): void {
    if (this.queuedLines.length === 0 || this.isVoiceBusy()) return;
    const next = this.queuedLines.shift()!;
    this.speakHint(next.text, true, next.protect);
  }

  speakHint(text: string, priority = false, protect = false): void {
    if (
      this.muted ||
      !this.voiceCoachEnabled ||
      this.classroomSilentMode ||
      typeof window === 'undefined'
    ) {
      playtest.log('voice', { text, source: 'skipped (voice off, muted or silent mode)' });
      return;
    }

    const clean = text
      .replace(/[^\w\s.,!?'"\-:;()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 420);
    if (!clean) return;

    // Never cut off an instruction or hint mid-sentence: the newer line waits (newest wins)
    const now = Date.now();
    const decision = voiceDecision({
      text: clean,
      priority,
      protect,
      now,
      busy: this.isVoiceBusy(),
      currentProtected: this.currentProtected,
      currentText: this.playtestVoiceText,
      lastText: this.lastSpokenText,
      lastAt: this.lastSpokenAt,
    });
    if (decision === 'queue') {
      this.queuedLines = enqueueVoiceLine(this.queuedLines, { text: clean, protect });
      playtest.log('voice', { text: clean, source: 'queued (waits for the current line)' });
      return;
    }
    if (decision === 'skip-busy') return;
    if (decision === 'skip-recent') {
      playtest.log('voice', { text: clean, source: 'skipped (another line < 7 s ago)' });
      return;
    }
    if (decision === 'skip-repeat') {
      playtest.log('voice', { text: clean, source: 'skipped (same line < 12 s ago)' });
      return;
    }

    this.lastSpokenAt = now;
    this.lastSpokenText = clean;

    // Immediately stop any previous line (pre-recorded audio, Gemini TTS, or Web Speech)
    this.cancelVoiceCoach();
    this.playtestVoiceText = clean;
    this.currentProtected = protect;
    const seq = this.voiceRequestSeq;

    const manifestKey = this.normalizeManifestKey(clean);
    if (this.voiceManifest) {
      const staticUrl = this.voiceManifest[manifestKey];
      if (staticUrl) {
        playtest.log('voice', { text: clean, source: 'pre-recorded' });
        this.playCachedAudioUrl(staticUrl, seq, clean);
        return;
      }
    }

    const cacheKey = clean.toLowerCase();
    const cachedUrl = this.ttsAudioCache.get(cacheKey);
    if (cachedUrl) {
      playtest.log('voice', { text: clean, source: 'gemini-tts (cached in browser)' });
      // Refresh LRU position
      this.ttsAudioCache.delete(cacheKey);
      this.ttsAudioCache.set(cacheKey, cachedUrl);
      this.playCachedAudioUrl(cachedUrl, seq, clean);
      return;
    }

    if (!this.voiceManifest) {
      void this.loadVoiceManifest().then((manifest) => {
        if (seq !== this.voiceRequestSeq) return;
        const staticUrl = manifest[manifestKey];
        if (staticUrl) {
          playtest.log('voice', { text: clean, source: 'pre-recorded' });
          this.playCachedAudioUrl(staticUrl, seq, clean);
          return;
        }
        playtest.log('voice', { text: clean, source: 'gemini-tts (requested)' });
        this.fetchDynamicTts(clean, cacheKey, seq);
      });
      return;
    }

    playtest.log('voice', { text: clean, source: 'gemini-tts (requested)' });
    this.fetchDynamicTts(clean, cacheKey, seq);
  }

  /** True while a voice line is loading or playing (pre-recorded, Gemini TTS, or Web Speech). */
  isVoiceBusy(): boolean {
    if (this.muted || !this.voiceCoachEnabled) return false;
    if (this.activeTtsAbort || this.pendingAutoplayVoice) return true;
    const a = this.activeTtsAudio;
    if (a && !a.paused && !a.ended) return true;
    return typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking;
  }

  cancelVoiceCoach(): void {
    if (playtest.enabled && this.isVoiceBusy()) {
      playtest.log('voice-cut', { text: this.playtestVoiceText, note: 'stopped before it finished' });
    }
    this.voiceRequestSeq += 1;
    this.pendingAutoplayVoice = null;
    this.queuedLines = [];
    this.currentProtected = false;
    this.disarmAutoplayUnlockListeners();

    if (this.activeTtsAbort) {
      try {
        this.activeTtsAbort.abort();
      } catch {
        // Ignore
      }
      this.activeTtsAbort = null;
    }

    if (this.activeTtsAudio) {
      try {
        this.activeTtsAudio.pause();
        this.activeTtsAudio.currentTime = 0;
      } catch {
        // Ignore
      }
      this.activeTtsAudio = null;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.12,
    delay = 0,
    endFreq?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Filtered transient whoosh/punch for crisp arcade spell impact */
  private playNoiseBurst(duration = 0.09, cutoffHz = 1800, volume = 0.08, delay = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const sampleCount = Math.max(128, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cutoffHz;
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    const now = ctx.currentTime + delay;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  /** Instant 0ms cue confirming the mic stream is hot and ready for the first word */
  playMicReady(): void {
    this.playTone(659.25, 0.07, 'sine', 0.08, 0);
    this.playTone(987.77, 0.1, 'triangle', 0.09, 0.045);
  }

  /** Ascending pentatonic chime as each AI Habit Rune locks in live */
  playRuneLock(runeIndex: 0 | 1 | 2 | 3): void {
    const scale = [523.25, 587.33, 783.99, 1046.5];
    const freq = scale[runeIndex] ?? 523.25;
    this.playTone(freq, 0.16, 'triangle', 0.085, 0);
    this.playTone(freq * 1.5, 0.12, 'sine', 0.035, 0.02);
  }

  /** Triumphant chord when a Familiar awakens in the Zone 2 Dojo */
  playHelperTrained(): void {
    const chord = [440, 554.37, 659.25, 880, 1108.73];
    chord.forEach((f, idx) => {
      this.playTone(f, 0.34, 'triangle', 0.09, idx * 0.045);
    });
    this.playNoiseBurst(0.08, 2400, 0.05, 0.02);
  }

  /** Punchy Critical Clarity burst + major-9th arpeggio (>= 0.85) */
  playCrit(): void {
    this.playNoiseBurst(0.11, 2200, 0.09, 0);
    this.playTone(130.81, 0.18, 'triangle', 0.14, 0, 65);
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((f, i) => {
      this.playTone(f, 0.34, 'triangle', 0.11, i * 0.038);
      this.playTone(f * 2, 0.22, 'sine', 0.04, i * 0.038 + 0.015);
    });
  }

  /** Crisp whoosh + rising chime for Solid Spell (0.55 - 0.84) */
  playSolid(): void {
    this.playNoiseBurst(0.07, 1500, 0.06, 0);
    this.playTone(340, 0.14, 'sine', 0.08, 0, 660);
    this.playTone(587.33, 0.22, 'triangle', 0.09, 0.045);
    this.playTone(783.99, 0.24, 'sine', 0.07, 0.095);
  }

  /** Playful cartoon boing for Miscast (< 0.55) */
  playMiscast(): void {
    this.playTone(280, 0.14, 'triangle', 0.12, 0, 165);
    this.playTone(175, 0.18, 'sine', 0.11, 0.1, 310);
    this.playTone(240, 0.16, 'triangle', 0.08, 0.21, 150);
  }

  /** Warm harp chime for Summoning Shrine / Pedestal / Zone unlock */
  playShrine(): void {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((f, i) => {
      this.playTone(f, 0.4, 'sine', 0.085, i * 0.06);
    });
  }

  /** Short sparkle whoosh for Arcane Hop (Shift dash) */
  playHop(): void {
    this.playNoiseBurst(0.06, 2600, 0.045, 0);
    this.playTone(420, 0.12, 'sine', 0.06, 0, 780);
  }

  /** Crisp shield deflect ping when Ward Golem intercepts a hazard */
  playShieldBlock(): void {
    this.playTone(520, 0.12, 'triangle', 0.1, 0, 880);
    this.playTone(1046.5, 0.15, 'sine', 0.055, 0.03);
  }

  /** Silly rubber-duck squeak when hitting a Mirage Decoy */
  playMirageSqueak(): void {
    this.playTone(780, 0.08, 'sine', 0.09, 0, 1080);
    this.playTone(960, 0.1, 'sine', 0.08, 0.07, 620);
  }

  /** Gentle boop when player loses 1 Resolve Heart */
  playResolveBump(): void {
    this.playTone(240, 0.16, 'triangle', 0.1, 0, 140);
  }

  /** Celebratory fanfare when Hallucination Hydra is tamed */
  playVictory(): void {
    this.playNoiseBurst(0.12, 2600, 0.07, 0);
    const melody = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51];
    melody.forEach((f, i) => {
      this.playTone(f, 0.36, 'triangle', 0.1, i * 0.085);
    });
  }
}
