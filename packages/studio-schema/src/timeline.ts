import { z } from 'zod';
import {
  CaptionsConfigSchema,
  FormatPresetNameSchema,
  MusicConfigSchema,
  SceneTemplateSchema,
  VoiceConfigSchema,
} from './episode';

export const TimelineWordSchema = z.object({
  index: z.number().int().min(0),
  text: z.string().min(1),
  start: z.number().min(0),
  end: z.number().min(0),
  scene: z.number().int().min(0),
  sceneId: z.string().min(1),
  line: z.number().int().min(0),
  localStart: z.number().min(0),
  localEnd: z.number().min(0),
  timingSource: z.enum(['engine', 'whisper-dtw', 'interpolated']),
});
export type TimelineWord = z.infer<typeof TimelineWordSchema>;

export const TimelineCueSchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z0-9_-]+$/),
  time: z.number().min(0),
  localTime: z.number().min(0),
  scene: z.number().int().min(0),
  sceneId: z.string().min(1),
  wordIndex: z.number().int().min(0),
});
export type TimelineCue = z.infer<typeof TimelineCueSchema>;

export const TimelineSfxSchema = z.object({
  id: z.string().min(1),
  file: z.string().min(1),
  time: z.number().min(0),
  localTime: z.number().min(0),
  gainDb: z.number(),
  scene: z.number().int().min(0),
  sceneId: z.string().min(1),
  anchor: z.union([z.string(), z.number()]),
  warning: z.string().optional(),
});
export type TimelineSfx = z.infer<typeof TimelineSfxSchema>;

export const TimelineSceneSchema = z.object({
  index: z.number().int().min(0),
  id: z.string().min(1),
  template: SceneTemplateSchema,
  props: z.record(z.string(), z.unknown()),
  start: z.number().min(0),
  end: z.number().min(0),
  duration: z.number().positive('Scene duration must be > 0'),
  narrationRaw: z.string(),
  narrationClean: z.string(),
  narrationWav: z.string().min(1),
  contentHash: z.string().min(8),
  cacheHit: z.boolean(),
  voice: VoiceConfigSchema,
  wordStartIndex: z.number().int().min(0),
  wordEndIndex: z.number().int().min(0),
  cues: z.array(TimelineCueSchema),
});
export type TimelineScene = z.infer<typeof TimelineSceneSchema>;

export const TimelineSchema = z
  .object({
    version: z.string().min(1),
    title: z.string().min(1),
    format: FormatPresetNameSchema,
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    fps: z.union([z.literal(30), z.literal(60)]),
    seed: z.number().int(),
    duration: z.number().positive('Timeline duration must be > 0'),
    frameCount: z.number().int().positive(),
    scenePadMs: z.number().min(0),
    voice: VoiceConfigSchema,
    music: MusicConfigSchema.optional(),
    captions: CaptionsConfigSchema,
    scenes: z.array(TimelineSceneSchema).min(1),
    words: z.array(TimelineWordSchema),
    cues: z.array(TimelineCueSchema),
    sfx: z.array(TimelineSfxSchema),
    warnings: z.array(z.string()),
    generatedAt: z.string().min(1),
  })
  .superRefine((tl, ctx) => {
    for (let i = 0; i < tl.scenes.length; i++) {
      const s = tl.scenes[i];
      if (s.end < s.start) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['scenes', i, 'end'],
          message: `Scene "${s.id}" end (${s.end}s) is earlier than start (${s.start}s).`,
        });
      }
      if (i > 0 && s.start < tl.scenes[i - 1].end - 1e-3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['scenes', i, 'start'],
          message: `Scene "${s.id}" overlaps previous scene "${tl.scenes[i - 1].id}".`,
        });
      }
    }
    for (let i = 0; i < tl.words.length; i++) {
      const w = tl.words[i];
      if (w.end < w.start) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['words', i, 'end'],
          message: `Word "${w.text}" end (${w.end}s) precedes start (${w.start}s).`,
        });
      }
    }
  });
export type TimelineData = z.infer<typeof TimelineSchema>;
