import { findSfxAsset, type SfxAsset } from './assets';
import type { MusicConfig } from './schema';

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private musicOsc: OscillatorNode | null = null;
  private musicGain: GainNode | null = null;
  private destination: MediaStreamAudioDestinationNode | null = null;

  ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  getStreamDestination(): MediaStreamAudioDestinationNode | null {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (!this.destination) {
      this.destination = ctx.createMediaStreamDestination();
    }
    return this.destination;
  }

  playSfxByRef(ref: string, gainDb = 0) {
    const asset = findSfxAsset(ref);
    if (!asset) {
      this.playSynthKind('pop', gainDb);
      return;
    }
    this.playSynthKind(asset.synthKind, gainDb);
  }

  playSynthKind(kind: SfxAsset['synthKind'], gainDb = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const linearGain = Math.min(0.95, Math.max(0.05, Math.pow(10, gainDb / 20) * 0.45));
    const master = ctx.createGain();
    master.gain.setValueAtTime(linearGain, now);
    master.connect(ctx.destination);
    if (this.destination) {
      master.connect(this.destination);
    }

    switch (kind) {
      case 'beep': {
        // Exact 1 kHz calibration tone for A/V sync test
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1000, now);
        master.gain.setValueAtTime(linearGain, now);
        master.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(master);
        osc.start(now);
        osc.stop(now + 0.13);
        break;
      }
      case 'whoosh': {
        const bufferSize = Math.floor(ctx.sampleRate * 0.38);
        const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(320, now);
        filter.frequency.exponentialRampToValueAtTime(1800, now + 0.2);
        filter.frequency.exponentialRampToValueAtTime(420, now + 0.36);
        noise.connect(filter);
        filter.connect(master);
        noise.start(now);
        break;
      }
      case 'pop': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.1);
        master.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(master);
        osc.start(now);
        osc.stop(now + 0.13);
        break;
      }
      case 'chime': {
        [523.25, 659.25, 783.99].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + i * 0.045);
          g.gain.setValueAtTime(0.32, now + i * 0.045);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.55 + i * 0.06);
          osc.connect(g);
          g.connect(master);
          osc.start(now + i * 0.045);
          osc.stop(now + 0.65 + i * 0.06);
        });
        break;
      }
      case 'click': {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1100, now);
        osc.frequency.exponentialRampToValueAtTime(320, now + 0.03);
        master.gain.setValueAtTime(linearGain * 0.5, now);
        master.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.connect(master);
        osc.start(now);
        osc.stop(now + 0.05);
        break;
      }
      case 'riser': {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(220, now);
        filter.frequency.exponentialRampToValueAtTime(2200, now + 0.72);
        osc.frequency.setValueAtTime(120, now);
        osc.frequency.exponentialRampToValueAtTime(480, now + 0.72);
        master.gain.setValueAtTime(0.02, now);
        master.gain.linearRampToValueAtTime(linearGain * 0.45, now + 0.62);
        master.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
        osc.connect(filter);
        filter.connect(master);
        osc.start(now);
        osc.stop(now + 0.82);
        break;
      }
      case 'hit': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.35);
        master.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
        osc.connect(master);
        osc.start(now);
        osc.stop(now + 0.42);
        break;
      }
    }
  }

  startMusicBed(music: MusicConfig | undefined, isSpeaking: boolean) {
    if (!music) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.stopMusicBed();
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, ctx.currentTime);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, ctx.currentTime);

    const baseLinear = Math.min(0.14, Math.max(0.01, Math.pow(10, music.gain_db / 20) * 0.4));
    const ducked = music.duck && isSpeaking ? baseLinear * 0.35 : baseLinear;
    gain.gain.setValueAtTime(ducked, ctx.currentTime);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    if (this.destination) gain.connect(this.destination);
    osc.start();

    this.musicOsc = osc;
    this.musicGain = gain;
  }

  updateMusicDuck(music: MusicConfig | undefined, isSpeaking: boolean) {
    if (!this.ctx || !this.musicGain || !music) return;
    const baseLinear = Math.min(0.14, Math.max(0.01, Math.pow(10, music.gain_db / 20) * 0.4));
    const target = music.duck && isSpeaking ? baseLinear * 0.28 : baseLinear;
    this.musicGain.gain.setTargetAtTime(
      target,
      this.ctx.currentTime,
      music.duck && isSpeaking ? (music.duck_attack_ms ?? 20) / 1000 : (music.duck_release_ms ?? 300) / 1000
    );
  }

  stopMusicBed() {
    if (this.musicOsc) {
      try {
        this.musicOsc.stop();
        this.musicOsc.disconnect();
      } catch {
        // Already stopped
      }
      this.musicOsc = null;
      this.musicGain = null;
    }
  }

  speakLine(text: string, speed = 1.0) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = Math.max(0.6, Math.min(1.8, speed));
    window.speechSynthesis.speak(utter);
  }

  stopSpeech() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }
}

export const studioAudio = new StudioAudioEngine();
