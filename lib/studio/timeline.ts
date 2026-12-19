import {
  FORMAT_PRESETS,
  type EpisodeSpec,
  type TimelineCue,
  type TimelineData,
  type TimelineScene,
  type TimelineSfx,
  type TimelineWord,
  type VoiceConfig,
} from './schema';
import { parseNarrationCues, resolveSfxAnchor } from './cues';

/**
 * Deterministic 32-bit PRNG (Mulberry32) used across all Motion Canvas templates.
 * Never use Math.random() inside scene rendering.
 */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fast deterministic FNV-1a hex hash for TTS content-hash caching.
 */
export function hashContent(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h2 << 6) + (h2 >> 2));
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

export function computeSceneCacheKey(
  cleanText: string,
  voice: VoiceConfig,
  engineVersion = '1.0.0'
): string {
  return hashContent(
    JSON.stringify({
      text: cleanText,
      engine: voice.engine,
      id: voice.id,
      speed: Number(voice.speed.toFixed(2)),
      language: voice.language ?? 'en',
      engineVersion,
    })
  );
}

/**
 * Convert float seconds to frame index only at render time so changing fps never shifts timing.
 */
export function secondsToFrame(seconds: number, fps: 30 | 60): number {
  return Math.max(0, Math.round(seconds * fps));
}

export function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const hundredths = Math.floor((clamped % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(
    hundredths
  ).padStart(2, '0')}`;
}

/**
 * Estimates realistic word duration in seconds (supports English and Filipino/Taglish syllable density).
 */
export function estimateWordDuration(word: string, speed: number): number {
  const cleaned = word.replace(/[^a-zA-Z0-9']/g, '');
  if (!cleaned) return 0.14 / speed;

  // Approximate syllable count via vowel clusters
  const vowelGroups = cleaned.toLowerCase().match(/[aeiouy]+/g);
  const syllables = Math.max(1, vowelGroups ? vowelGroups.length : 1);

  const base = 0.13 + syllables * 0.115 + Math.min(cleaned.length, 10) * 0.012;
  const punctuationTail = /[.!?]$/.test(word) ? 0.08 : /[,;:]$/.test(word) ? 0.04 : 0;

  return Math.max(0.14, (base + punctuationTail) / Math.max(0.6, speed));
}

export function buildTimeline(
  spec: EpisodeSpec,
  previousCacheKeys: ReadonlySet<string> = new Set(),
  generatedAt = new Date().toISOString()
): TimelineData {
  const preset = FORMAT_PRESETS[spec.format];
  const scenePadMs = spec.scene_pad_ms ?? 250;
  const defaultPadS = scenePadMs / 1000;
  const seed = spec.seed ?? 42;

  const scenes: TimelineScene[] = [];
  const words: TimelineWord[] = [];
  const cues: TimelineCue[] = [];
  const sfx: TimelineSfx[] = [];
  const warnings: string[] = [];

  let cursor = 0;

  for (let sIdx = 0; sIdx < spec.scenes.length; sIdx++) {
    const sceneSpec = spec.scenes[sIdx];
    const sceneId = sceneSpec.id ?? `scene-${String(sIdx + 1).padStart(2, '0')}`;
    const mergedVoice: VoiceConfig = {
      ...spec.voice,
      ...(sceneSpec.voice ?? {}),
    };

    const parsed = parseNarrationCues(sceneSpec.narration);
    warnings.push(...parsed.warnings.map((w) => `[${sceneId}] ${w}`));

    const contentHash = computeSceneCacheKey(parsed.cleanText, mergedVoice);
    const cacheHit = previousCacheKeys.has(contentHash);
    const timingSource: TimelineWord['timingSource'] =
      mergedVoice.engine === 'kokoro' ? 'engine' : 'whisper-dtw';

    const sceneStart = Number(cursor.toFixed(4));
    const leadInS = 0.12;
    let localCursor = leadInS;

    const wordStartIndex = words.length;
    const localWordStarts: number[] = [];

    for (let i = 0; i < parsed.tokens.length; i++) {
      const pause = parsed.tokenPausesBefore[i] ?? 0;
      localCursor += pause;
      const wStartLocal = Number(localCursor.toFixed(4));
      const dur = estimateWordDuration(parsed.tokens[i], mergedVoice.speed);
      const wEndLocal = Number((wStartLocal + dur).toFixed(4));
      localWordStarts.push(wStartLocal);

      words.push({
        index: words.length,
        text: parsed.tokens[i],
        start: Number((sceneStart + wStartLocal).toFixed(4)),
        end: Number((sceneStart + wEndLocal).toFixed(4)),
        scene: sIdx,
        sceneId,
        line: parsed.tokenLines[i] ?? 0,
        localStart: wStartLocal,
        localEnd: wEndLocal,
        timingSource,
      });

      localCursor = wEndLocal + 0.035;
    }

    const tailOutS = 0.22;
    const sceneDuration = Number(Math.max(1.2, localCursor + tailOutS).toFixed(4));
    const sceneEnd = Number((sceneStart + sceneDuration).toFixed(4));
    const wordEndIndex = words.length;

    const sceneCues: TimelineCue[] = [];
    for (const c of parsed.cues) {
      const localTime =
        c.wordIndex < localWordStarts.length
          ? localWordStarts[c.wordIndex]
          : Math.max(0, Number((sceneDuration - tailOutS).toFixed(4)));
      const resolvedCue: TimelineCue = {
        id: c.id,
        time: Number((sceneStart + localTime).toFixed(4)),
        localTime,
        scene: sIdx,
        sceneId,
        wordIndex: wordStartIndex + Math.min(c.wordIndex, parsed.tokens.length),
      };
      sceneCues.push(resolvedCue);
      cues.push(resolvedCue);
    }

    for (let k = 0; k < sceneSpec.sfx.length; k++) {
      const entry = sceneSpec.sfx[k];
      const resolved = resolveSfxAnchor(entry.at, sceneDuration, sceneCues);
      if (resolved.warning) {
        warnings.push(`[${sceneId}] ${resolved.warning}`);
      }
      sfx.push({
        id: `${sceneId}-sfx-${k + 1}`,
        file: entry.file,
        time: Number((sceneStart + resolved.localTime).toFixed(4)),
        localTime: Number(resolved.localTime.toFixed(4)),
        gainDb: entry.gain_db ?? 0,
        scene: sIdx,
        sceneId,
        anchor: entry.at,
        warning: resolved.warning,
      });
    }

    scenes.push({
      index: sIdx,
      id: sceneId,
      template: sceneSpec.template,
      props: sceneSpec.props,
      start: sceneStart,
      end: sceneEnd,
      duration: sceneDuration,
      narrationRaw: sceneSpec.narration,
      narrationClean: parsed.cleanText,
      narrationWav: `build/tts/${sceneId}-${contentHash.slice(0, 8)}.wav`,
      contentHash,
      cacheHit,
      voice: mergedVoice,
      wordStartIndex,
      wordEndIndex,
      cues: sceneCues,
    });

    const padAfter =
      sIdx < spec.scenes.length - 1
        ? (sceneSpec.pad_after_ms !== undefined ? sceneSpec.pad_after_ms / 1000 : defaultPadS)
        : 0;
    cursor = sceneEnd + padAfter;
  }

  const totalDuration = Number(cursor.toFixed(4));
  const title =
    spec.title ??
    (typeof spec.scenes[0]?.props?.title === 'string'
      ? spec.scenes[0].props.title
      : 'Untitled Episode');

  return {
    version: '1.0.0',
    title,
    format: spec.format,
    width: preset.width,
    height: preset.height,
    fps: spec.fps,
    seed,
    duration: totalDuration,
    frameCount: secondsToFrame(totalDuration, spec.fps),
    scenePadMs,
    voice: spec.voice,
    music: spec.music,
    captions: spec.captions,
    scenes,
    words,
    cues,
    sfx,
    warnings,
    generatedAt,
  };
}

/**
 * Generates deterministic pseudo-waveform amplitude bars (0..1) for a scene's timeline view.
 */
export function generateWaveformBars(scene: TimelineScene, barCount: number): number[] {
  const rand = createSeededRandom(parseInt(scene.contentHash.slice(0, 8), 16) || 17);
  const bars: number[] = new Array(barCount).fill(0.06);
  return bars;
}

export function generateSceneWaveform(
  scene: TimelineScene,
  allWords: TimelineWord[],
  barCount: number
): number[] {
  const rand = createSeededRandom(parseInt(scene.contentHash.slice(0, 8), 16) || 17);
  const sceneWords = allWords.slice(scene.wordStartIndex, scene.wordEndIndex);
  const bars: number[] = [];

  for (let i = 0; i < barCount; i++) {
    const t = (i / Math.max(1, barCount - 1)) * scene.duration;
    let activeWord: TimelineWord | undefined;
    for (const w of sceneWords) {
      if (t >= w.localStart && t <= w.localEnd) {
        activeWord = w;
        break;
      }
    }
    if (!activeWord) {
      bars.push(0.04 + rand() * 0.04);
    } else {
      const progress =
        (t - activeWord.localStart) / Math.max(0.01, activeWord.localEnd - activeWord.localStart);
      const envelope = Math.sin(Math.min(1, Math.max(0, progress)) * Math.PI);
      bars.push(Math.min(1, 0.22 + envelope * 0.58 + rand() * 0.2));
    }
  }
  return bars;
}
