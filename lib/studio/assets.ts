import type { VoiceEngine } from './schema';

export interface SfxAsset {
  id: string;
  file: string;
  label: string;
  tags: string[];
  duration: number;
  license: string;
  source: string;
  synthKind: 'whoosh' | 'pop' | 'chime' | 'click' | 'beep' | 'riser' | 'hit';
}

export interface MusicAsset {
  id: string;
  file: string;
  label: string;
  bpm: number;
  duration: number;
  mood: string;
  license: string;
  source: string;
}

export interface VoiceAsset {
  id: string;
  engine: VoiceEngine;
  label: string;
  language: 'en' | 'tl' | 'taglish';
  timings: 'engine' | 'whisper-dtw';
  license: string;
  notes: string;
  basePitchHz: number;
  defaultSpeed: number;
}

export const SFX_MANIFEST: SfxAsset[] = [
  {
    id: 'whoosh-01',
    file: 'sfx/whoosh-01.wav',
    label: 'Soft Whoosh',
    tags: ['transition', 'title', 'swipe'],
    duration: 0.42,
    license: 'CC0 1.0',
    source: 'Kenney Interface & Impact Audio Pack',
    synthKind: 'whoosh',
  },
  {
    id: 'pop-02',
    file: 'sfx/pop-02.wav',
    label: 'Crisp Pop',
    tags: ['cue', 'callout', 'bullet'],
    duration: 0.16,
    license: 'CC0 1.0',
    source: 'Kenney UI Audio Pack',
    synthKind: 'pop',
  },
  {
    id: 'chime-01',
    file: 'sfx/chime-01.wav',
    label: 'Warm Chime',
    tags: ['insight', 'reveal', 'quote'],
    duration: 0.65,
    license: 'CC0 1.0',
    source: 'Freesound CC0 Curated Pack',
    synthKind: 'chime',
  },
  {
    id: 'click-01',
    file: 'sfx/click-01.wav',
    label: 'Tactile Click',
    tags: ['ui', 'tick', 'chart'],
    duration: 0.08,
    license: 'CC0 1.0',
    source: 'Kenney UI Audio Pack',
    synthKind: 'click',
  },
  {
    id: 'beep-1khz',
    file: 'sfx/beep-1khz.wav',
    label: '1 kHz Sync Beep',
    tags: ['sync', 'calibration', 'test'],
    duration: 0.12,
    license: 'CC0 1.0',
    source: 'Studio Calibration Signal Generator',
    synthKind: 'beep',
  },
  {
    id: 'riser-01',
    file: 'sfx/riser-01.wav',
    label: 'Short Riser',
    tags: ['build', 'reveal', 'outro'],
    duration: 0.9,
    license: 'Royalty-Free (Sonniss)',
    source: 'Sonniss GDC Game Audio Bundle',
    synthKind: 'riser',
  },
  {
    id: 'hit-unlicensed',
    file: 'sfx/hit-temp.wav',
    label: 'Temp Sub Hit (Missing License)',
    tags: ['draft', 'unverified'],
    duration: 0.5,
    license: '',
    source: 'Pending license verification',
    synthKind: 'hit',
  },
];

export const MUSIC_MANIFEST: MusicAsset[] = [
  {
    id: 'lofi-01',
    file: 'music/lofi-01.mp3',
    label: 'Warm Tape Study Loop',
    bpm: 84,
    duration: 120,
    mood: 'Calm explainer',
    license: 'CC0 1.0',
    source: 'Local Studio Music Manifest',
  },
  {
    id: 'ambient-pulse',
    file: 'music/ambient-pulse.mp3',
    label: 'Minimal Synth Pulse',
    bpm: 96,
    duration: 180,
    mood: 'Science & engineering',
    license: 'Royalty-Free (CC-BY 4.0)',
    source: 'Local Studio Music Manifest',
  },
  {
    id: 'news-bed',
    file: 'music/news-bed.mp3',
    label: 'Clean Documentary Bed',
    bpm: 108,
    duration: 150,
    mood: 'Long-form narration',
    license: 'CC0 1.0',
    source: 'Sonniss GDC Audio Archive',
  },
];

export const VOICE_CATALOG: VoiceAsset[] = [
  {
    id: 'af_heart',
    engine: 'kokoro',
    label: 'Heart (English, Warm)',
    language: 'en',
    timings: 'engine',
    license: 'Apache-2.0',
    notes: 'Default local Kokoro voice with native phoneme duration timestamps (±1 frame).',
    basePitchHz: 195,
    defaultSpeed: 1.0,
  },
  {
    id: 'am_adam',
    engine: 'kokoro',
    label: 'Adam (English, Crisp)',
    language: 'en',
    timings: 'engine',
    license: 'Apache-2.0',
    notes: 'Documentary pacing with native Kokoro duration timings.',
    basePitchHz: 132,
    defaultSpeed: 1.0,
  },
  {
    id: 'en_US-lessac-medium',
    engine: 'piper',
    label: 'Lessac Medium (Piper)',
    language: 'en',
    timings: 'whisper-dtw',
    license: 'MIT / Public Domain dataset',
    notes: 'Fast CPU fallback; word timings aligned via whisper.cpp DTW.',
    basePitchHz: 170,
    defaultSpeed: 1.0,
  },
  {
    id: 'tl_master_clone',
    engine: 'voicebox',
    label: 'Voicebox Taglish Studio',
    language: 'taglish',
    timings: 'whisper-dtw',
    license: 'Internal / Speaker Consent',
    notes: 'HTTP adapter for Filipino/Taglish narration; aligned via whisper.cpp --dtw.',
    basePitchHz: 158,
    defaultSpeed: 1.02,
  },
  {
    id: 'tl_zonos_bright',
    engine: 'zonos',
    label: 'ZONOS Tagalog Expressive',
    language: 'tl',
    timings: 'whisper-dtw',
    license: 'Apache-2.0 / Custom voice',
    notes: 'HTTP adapter for expressive Tagalog prosody; aligned via whisper.cpp.',
    basePitchHz: 182,
    defaultSpeed: 1.0,
  },
  {
    id: 'tl_finalvoice_host',
    engine: 'finalvoice',
    label: 'FinalVoice Host',
    language: 'taglish',
    timings: 'whisper-dtw',
    license: 'Internal / Speaker Consent',
    notes: 'HTTP adapter option for conversational Filipino reels.',
    basePitchHz: 148,
    defaultSpeed: 1.0,
  },
];

export function findSfxAsset(ref: string): SfxAsset | undefined {
  const normalized = ref.replace(/^sfx\//, '').replace(/\.(wav|mp3|ogg)$/i, '');
  return SFX_MANIFEST.find(
    (a) =>
      a.id === ref ||
      a.id === normalized ||
      a.file === ref ||
      a.file.replace(/\.(wav|mp3|ogg)$/i, '') === ref
  );
}

export function findMusicAsset(ref: string): MusicAsset | undefined {
  const normalized = ref.replace(/^music\//, '').replace(/\.(wav|mp3|ogg)$/i, '');
  return MUSIC_MANIFEST.find(
    (a) => a.id === ref || a.id === normalized || a.file === ref
  );
}
