import { soundscapeUrl } from '../config';
import type { SoundscapeManifest, StorySoundscape } from '../types';

export interface SoundscapeSettings {
  enabled: boolean;
  ambVol: number; // 0..1 user multiplier
  musVol: number; // 0..1 user multiplier
  sfxVol: number; // 0..1 user multiplier
}

/**
 * Web Audio API live soundscape engine that layers loopable ambient beds,
 * gentle acoustic musical underscores, and sentence-timestamped punctual SFX underneath
 * the synchronized story narration with smooth fade-ins and automatic voice-friendly ducking.
 */
export class SoundscapeEngine {
  private ctx: AudioContext | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private loadingPromises = new Map<string, Promise<AudioBuffer | null>>();

  private ambSource: AudioBufferSourceNode | null = null;
  private ambGain: GainNode | null = null;
  private musSource: AudioBufferSourceNode | null = null;
  private musGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private activeCue: StorySoundscape | null = null;
  private preparedStoryId: string | null = null;
  private manifest: SoundscapeManifest | null = null;
  private firedSfxIndices = new Set<number>();
  private isPlaying = false;
  private duckedForExercise = false;

  private settings: SoundscapeSettings = {
    enabled: true,
    ambVol: 0.75,
    musVol: 0.65,
    sfxVol: 0.85,
  };

  setManifest(m: SoundscapeManifest | null) {
    this.manifest = m;
    if (m && this.preparedStoryId && !this.activeCue) {
      this.activeCue = m.stories?.[this.preparedStoryId] ?? null;
    }
  }

  setSettings(next: SoundscapeSettings) {
    this.settings = { ...next };
    this.applyGains();
    if (!next.enabled && this.isPlaying) {
      this.stopBeds();
    } else if (next.enabled && this.isPlaying && !this.ambSource) {
      this.startBeds();
    }
  }

  setExerciseDuck(duck: boolean) {
    this.duckedForExercise = duck;
    this.applyGains();
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.ambGain = this.ctx.createGain();
      this.musGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.ambGain.gain.value = 0;
      this.musGain.gain.value = 0;
      this.sfxGain.gain.value = 0;
      this.ambGain.connect(this.ctx.destination);
      this.musGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private async loadAsset(assetId: string): Promise<AudioBuffer | null> {
    if (this.bufferCache.has(assetId)) return this.bufferCache.get(assetId)!;
    if (this.loadingPromises.has(assetId)) return this.loadingPromises.get(assetId)!;
    const entry = this.manifest?.assets?.[assetId];
    if (!entry) return null;

    const p = (async () => {
      try {
        const ctx = this.ensureContext();
        if (!ctx) return null;
        const res = await fetch(soundscapeUrl(entry.file), { mode: 'cors' });
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.bufferCache.set(assetId, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loadingPromises.delete(assetId);
      }
    })();

    this.loadingPromises.set(assetId, p);
    return p;
  }

  async prepareStory(storyId: string) {
    this.stopAll();
    this.preparedStoryId = storyId;
    this.firedSfxIndices.clear();
    this.activeCue = this.manifest?.stories?.[storyId] ?? null;
    if (!this.activeCue || !this.settings.enabled) return;
    // Warm cache lazily once AudioContext exists on play
  }

  async start() {
    this.isPlaying = true;
    if (!this.settings.enabled || !this.activeCue) return;
    await this.startBeds();
  }

  private async startBeds() {
    const cue = this.activeCue;
    if (!cue || !this.settings.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Preload SFX buffers in background
    for (const s of cue.sfx) {
      this.loadAsset(s.id);
    }

    const [ambBuf, musBuf] = await Promise.all([
      this.loadAsset(cue.amb),
      this.loadAsset(cue.mus),
    ]);

    if (!this.isPlaying || !this.settings.enabled) return;
    this.stopBeds();

    if (ambBuf && this.ambGain) {
      const src = ctx.createBufferSource();
      src.buffer = ambBuf;
      src.loop = true;
      src.connect(this.ambGain);
      src.start();
      this.ambSource = src;
    }

    if (musBuf && this.musGain) {
      const src = ctx.createBufferSource();
      src.buffer = musBuf;
      src.loop = true;
      src.connect(this.musGain);
      src.start();
      this.musSource = src;
    }

    this.applyGains(1.2);
  }

  pause() {
    this.isPlaying = false;
    this.fadeOutAndStopBeds(0.45);
  }

  onSeek(currentTime: number) {
    if (!this.activeCue) return;
    this.firedSfxIndices.clear();
    this.activeCue.sfx.forEach((ev, idx) => {
      if (ev.t < currentTime - 0.25) {
        this.firedSfxIndices.add(idx);
      }
    });
  }

  tick(currentTime: number) {
    if (!this.isPlaying || !this.settings.enabled || this.duckedForExercise || !this.activeCue) return;
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain) return;

    this.activeCue.sfx.forEach((ev, idx) => {
      if (this.firedSfxIndices.has(idx)) return;
      if (currentTime >= ev.t && currentTime <= ev.t + 1.1) {
        this.firedSfxIndices.add(idx);
        const buf = this.bufferCache.get(ev.id);
        if (buf) {
          this.playOneShot(buf, ev.vol);
        } else {
          this.loadAsset(ev.id).then((b) => {
            if (b && this.isPlaying && this.settings.enabled && !this.duckedForExercise) {
              this.playOneShot(b, ev.vol);
            }
          });
        }
      }
    });
  }

  private playOneShot(buffer: AudioBuffer, cueVol: number) {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = Math.min(1, cueVol);
    src.connect(g);
    g.connect(this.sfxGain);
    src.start();
  }

  private applyGains(rampSeconds = 0.25) {
    const ctx = this.ctx;
    if (!ctx || !this.ambGain || !this.musGain || !this.sfxGain) return;
    const now = ctx.currentTime;
    const cue = this.activeCue;
    const active = this.settings.enabled && !this.duckedForExercise && this.isPlaying && !!cue;

    const targetAmb = active ? (cue!.ambVol ?? 0.16) * this.settings.ambVol : 0;
    const targetMus = active ? (cue!.musVol ?? 0.14) * this.settings.musVol : 0;
    const targetSfx = this.settings.enabled && !this.duckedForExercise ? this.settings.sfxVol * 0.55 : 0;

    this.ambGain.gain.cancelScheduledValues(now);
    this.ambGain.gain.setTargetAtTime(targetAmb, now, rampSeconds / 3);
    this.musGain.gain.cancelScheduledValues(now);
    this.musGain.gain.setTargetAtTime(targetMus, now, rampSeconds / 3);
    this.sfxGain.gain.cancelScheduledValues(now);
    this.sfxGain.gain.setTargetAtTime(targetSfx, now, 0.08);
  }

  private fadeOutAndStopBeds(dur: number) {
    const ctx = this.ctx;
    if (ctx && this.ambGain && this.musGain) {
      const now = ctx.currentTime;
      this.ambGain.gain.cancelScheduledValues(now);
      this.ambGain.gain.setTargetAtTime(0, now, dur / 3);
      this.musGain.gain.cancelScheduledValues(now);
      this.musGain.gain.setTargetAtTime(0, now, dur / 3);
    }
    const oldAmb = this.ambSource;
    const oldMus = this.musSource;
    this.ambSource = null;
    this.musSource = null;
    setTimeout(() => {
      try { oldAmb?.stop(); } catch {}
      try { oldMus?.stop(); } catch {}
    }, Math.round(dur * 1000) + 120);
  }

  private stopBeds() {
    try { this.ambSource?.stop(); } catch {}
    try { this.musSource?.stop(); } catch {}
    this.ambSource = null;
    this.musSource = null;
  }

  stopAll() {
    this.isPlaying = false;
    this.stopBeds();
    this.firedSfxIndices.clear();
  }
}

export const soundscapeEngine = new SoundscapeEngine();
