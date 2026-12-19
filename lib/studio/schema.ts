import { z } from 'zod';
import { parseDocument, isMap, isPair, isSeq } from 'yaml';

export const FormatPresetNameSchema = z.enum(['short', 'reel', 'long']);
export type FormatPresetName = z.infer<typeof FormatPresetNameSchema>;

export interface FormatPresetSpec {
  name: FormatPresetName;
  label: string;
  aspect: string;
  width: number;
  height: number;
  defaultFps: 30 | 60;
  defaultCaptionStyle: CaptionStyle;
  defaultMaxWords: number;
  maxCharsPerLine: number;
  loudnessLufs: number;
  truePeakDbtp: number;
  lra: number;
  safeZone: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
}

export const FORMAT_PRESETS: Record<FormatPresetName, FormatPresetSpec> = {
  short: {
    name: 'short',
    label: 'YouTube Short',
    aspect: '9:16',
    width: 1080,
    height: 1920,
    defaultFps: 30,
    defaultCaptionStyle: 'karaoke-pop',
    defaultMaxWords: 3,
    maxCharsPerLine: 20,
    loudnessLufs: -14,
    truePeakDbtp: -1,
    lra: 11,
    safeZone: { top: 0.11, bottom: 0.22, left: 0.07, right: 0.16 },
  },
  reel: {
    name: 'reel',
    label: 'Instagram Reel',
    aspect: '9:16',
    width: 1080,
    height: 1920,
    defaultFps: 30,
    defaultCaptionStyle: 'karaoke-pop',
    defaultMaxWords: 3,
    maxCharsPerLine: 20,
    loudnessLufs: -14,
    truePeakDbtp: -1,
    lra: 11,
    safeZone: { top: 0.12, bottom: 0.24, left: 0.06, right: 0.14 },
  },
  long: {
    name: 'long',
    label: 'Long Form',
    aspect: '16:9',
    width: 1920,
    height: 1080,
    defaultFps: 30,
    defaultCaptionStyle: 'classic',
    defaultMaxWords: 10,
    maxCharsPerLine: 32,
    loudnessLufs: -14,
    truePeakDbtp: -1,
    lra: 11,
    safeZone: { top: 0.06, bottom: 0.09, left: 0.08, right: 0.08 },
  },
};

export const VoiceEngineSchema = z.enum([
  'kokoro',
  'piper',
  'voicebox',
  'zonos',
  'finalvoice',
]);
export type VoiceEngine = z.infer<typeof VoiceEngineSchema>;

export const VoiceConfigSchema = z.object({
  engine: VoiceEngineSchema.default('kokoro'),
  id: z.string().min(1).default('af_heart'),
  speed: z.number().min(0.6).max(1.8).default(1.0),
  language: z.enum(['en', 'tl', 'taglish']).default('en').optional(),
});
export type VoiceConfig = z.infer<typeof VoiceConfigSchema>;

export const MusicConfigSchema = z.object({
  file: z.string().min(1),
  gain_db: z.number().min(-48).max(6).default(-18),
  duck: z.boolean().default(true),
  duck_ratio: z.number().min(1).max(20).default(8).optional(),
  duck_attack_ms: z.number().min(1).max(200).default(20).optional(),
  duck_release_ms: z.number().min(20).max(1000).default(300).optional(),
  fade_out_s: z.number().min(0).max(6).default(1.5).optional(),
});
export type MusicConfig = z.infer<typeof MusicConfigSchema>;

export const CaptionStyleSchema = z.enum(['karaoke-pop', 'boxed', 'classic']);
export type CaptionStyle = z.infer<typeof CaptionStyleSchema>;

export const CaptionPositionSchema = z.enum(['lower-third', 'center', 'bottom']);
export type CaptionPosition = z.infer<typeof CaptionPositionSchema>;

export const CaptionsConfigSchema = z.object({
  style: CaptionStyleSchema.default('karaoke-pop'),
  max_words: z.number().int().min(1).max(16).default(3),
  position: CaptionPositionSchema.default('lower-third'),
  dim_spoken: z.boolean().default(false).optional(),
});
export type CaptionsConfig = z.infer<typeof CaptionsConfigSchema>;

export const SfxEntrySchema = z.object({
  at: z.union([z.string().min(1), z.number().min(0)]),
  file: z.string().min(1),
  gain_db: z.number().min(-36).max(12).default(0).optional(),
});
export type SfxEntry = z.infer<typeof SfxEntrySchema>;

export const SceneTemplateSchema = z.enum([
  'title',
  'stickman-explain',
  'image-kenburns',
  'bullets',
  'chart',
  'quote',
  'lower-third',
  'flash-sync',
]);
export type SceneTemplate = z.infer<typeof SceneTemplateSchema>;

export const SceneSpecSchema = z.object({
  id: z.string().min(1).optional(),
  template: SceneTemplateSchema,
  props: z.record(z.string(), z.unknown()).default({}),
  narration: z.string().min(1, 'Scene narration cannot be empty'),
  sfx: z.array(SfxEntrySchema).default([]),
  voice: VoiceConfigSchema.partial().optional(),
  pad_after_ms: z.number().min(0).max(2000).optional(),
});
export type SceneSpec = z.infer<typeof SceneSpecSchema>;

export const EpisodeSpecSchema = z.object({
  title: z.string().min(1).optional(),
  format: FormatPresetNameSchema.default('short'),
  fps: z.union([z.literal(30), z.literal(60)]).default(30),
  seed: z.number().int().default(42).optional(),
  scene_pad_ms: z.number().min(0).max(1500).default(250).optional(),
  voice: VoiceConfigSchema.default({ engine: 'kokoro', id: 'af_heart', speed: 1.0 }),
  music: MusicConfigSchema.optional(),
  captions: CaptionsConfigSchema.default({
    style: 'karaoke-pop',
    max_words: 3,
    position: 'lower-third',
  }),
  scenes: z.array(SceneSpecSchema).min(1, 'At least one scene is required'),
});
export type EpisodeSpec = z.infer<typeof EpisodeSpecSchema>;

export interface YamlDiagnostic {
  line: number;
  col: number;
  path: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface TimelineWord {
  index: number;
  text: string;
  start: number;
  end: number;
  scene: number;
  sceneId: string;
  line: number;
  localStart: number;
  localEnd: number;
  timingSource: 'engine' | 'whisper-dtw' | 'interpolated';
}

export interface TimelineCue {
  id: string;
  time: number;
  localTime: number;
  scene: number;
  sceneId: string;
  wordIndex: number;
}

export interface TimelineSfx {
  id: string;
  file: string;
  time: number;
  localTime: number;
  gainDb: number;
  scene: number;
  sceneId: string;
  anchor: string | number;
  warning?: string;
}

export interface TimelineScene {
  index: number;
  id: string;
  template: SceneTemplate;
  props: Record<string, unknown>;
  start: number;
  end: number;
  duration: number;
  narrationRaw: string;
  narrationClean: string;
  narrationWav: string;
  contentHash: string;
  cacheHit: boolean;
  voice: VoiceConfig;
  wordStartIndex: number;
  wordEndIndex: number;
  cues: TimelineCue[];
}

export interface TimelineData {
  version: string;
  title: string;
  format: FormatPresetName;
  width: number;
  height: number;
  fps: 30 | 60;
  seed: number;
  duration: number;
  frameCount: number;
  scenePadMs: number;
  voice: VoiceConfig;
  music?: MusicConfig;
  captions: CaptionsConfig;
  scenes: TimelineScene[];
  words: TimelineWord[];
  cues: TimelineCue[];
  sfx: TimelineSfx[];
  warnings: string[];
  generatedAt: string;
}

/**
 * Resolve a YAML AST line number (1-indexed) for a Zod issue path.
 */
function findLineForPath(
  doc: ReturnType<typeof parseDocument>,
  path: Array<string | number>,
  source: string
): { line: number; col: number } {
  const lineStarts: number[] = [0];
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\n') lineStarts.push(i + 1);
  }
  const offsetToLineCol = (offset: number) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lineStarts[mid] <= offset) lo = mid + 1;
      else hi = mid - 1;
    }
    const lineIdx = Math.max(0, lo - 1);
    return { line: lineIdx + 1, col: Math.max(1, offset - lineStarts[lineIdx] + 1) };
  };

  let node: unknown = doc.contents;
  let lastRange: [number, number, number] | undefined = doc.contents?.range ?? undefined;

  for (const seg of path) {
    if (isMap(node)) {
      const pair = node.items.find(
        (item) => isPair(item) && String((item.key as { value?: unknown })?.value ?? '') === String(seg)
      );
      if (pair) {
        const keyRange = (pair.key as { range?: [number, number, number] })?.range;
        const valNode = pair.value as { range?: [number, number, number] } | null;
        lastRange = valNode?.range ?? keyRange ?? lastRange;
        node = pair.value;
      } else {
        break;
      }
    } else if (isSeq(node) && typeof seg === 'number') {
      const item = node.items[seg] as { range?: [number, number, number] } | undefined;
      if (item) {
        lastRange = item.range ?? lastRange;
        node = item;
      } else {
        break;
      }
    } else {
      break;
    }
  }

  return offsetToLineCol(lastRange ? lastRange[0] : 0);
}

export function parseEpisodeYaml(yamlText: string): {
  spec: EpisodeSpec | null;
  diagnostics: YamlDiagnostic[];
} {
  const diagnostics: YamlDiagnostic[] = [];
  if (!yamlText.trim()) {
    return {
      spec: null,
      diagnostics: [
        {
          line: 1,
          col: 1,
          path: '',
          message: 'Episode YAML is empty.',
          severity: 'error',
        },
      ],
    };
  }

  const doc = parseDocument(yamlText, { keepSourceTokens: false });

  for (const err of doc.errors) {
    const pos = err.linePos?.[0] ?? { line: 1, col: 1 };
    diagnostics.push({
      line: pos.line,
      col: pos.col,
      path: 'yaml',
      message: err.message.split('\n')[0],
      severity: 'error',
    });
  }
  for (const warn of doc.warnings) {
    const pos = warn.linePos?.[0] ?? { line: 1, col: 1 };
    diagnostics.push({
      line: pos.line,
      col: pos.col,
      path: 'yaml',
      message: warn.message.split('\n')[0],
      severity: 'warning',
    });
  }

  if (diagnostics.some((d) => d.severity === 'error')) {
    return { spec: null, diagnostics };
  }

  const raw = doc.toJS();
  const parsed = EpisodeSpecSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const pathArr = issue.path.filter(
        (seg): seg is string | number => typeof seg === 'string' || typeof seg === 'number'
      );
      const loc = findLineForPath(doc, pathArr, yamlText);
      diagnostics.push({
        line: loc.line,
        col: loc.col,
        path: pathArr.join('.') || 'root',
        message: issue.message,
        severity: 'error',
      });
    }
    return { spec: null, diagnostics };
  }

  return { spec: parsed.data, diagnostics };
}
