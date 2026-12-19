import { z } from 'zod';

export const FormatPresetNameSchema = z.enum(['short', 'reel', 'long']);
export type FormatPresetName = z.infer<typeof FormatPresetNameSchema>;

export const VoiceEngineSchema = z.enum([
  'kokoro',
  'piper',
  'voicebox',
  'zonos',
  'finalvoice',
]);
export type VoiceEngine = z.infer<typeof VoiceEngineSchema>;

export const VoiceConfigSchema = z
  .object({
    engine: VoiceEngineSchema.default('kokoro'),
    id: z.string().min(1, 'Voice id cannot be empty').max(120).default('af_heart'),
    speed: z
      .number()
      .min(0.6, 'Voice speed must be >= 0.6')
      .max(1.8, 'Voice speed must be <= 1.8')
      .default(1.0),
    language: z.enum(['en', 'tl', 'taglish']).default('en').optional(),
  })
  .strict();
export type VoiceConfig = z.infer<typeof VoiceConfigSchema>;

export const MusicConfigSchema = z
  .object({
    file: z.string().min(1, 'Music file path is required').max(260),
    gain_db: z
      .number()
      .min(-48, 'Music gain_db must be >= -48')
      .max(6, 'Music gain_db must be <= 6')
      .default(-18),
    duck: z.boolean().default(true),
    duck_ratio: z.number().min(1).max(20).default(8).optional(),
    duck_attack_ms: z.number().min(1).max(200).default(20).optional(),
    duck_release_ms: z.number().min(20).max(1000).default(300).optional(),
    fade_out_s: z.number().min(0).max(6).default(1.5).optional(),
  })
  .strict();
export type MusicConfig = z.infer<typeof MusicConfigSchema>;

export const CaptionStyleSchema = z.enum(['karaoke-pop', 'boxed', 'classic']);
export type CaptionStyle = z.infer<typeof CaptionStyleSchema>;

export const CaptionPositionSchema = z.enum(['lower-third', 'center', 'bottom']);
export type CaptionPosition = z.infer<typeof CaptionPositionSchema>;

export const CaptionsConfigSchema = z
  .object({
    style: CaptionStyleSchema.default('karaoke-pop'),
    max_words: z
      .number()
      .int('max_words must be an integer')
      .min(1, 'max_words must be at least 1')
      .max(16, 'max_words cannot exceed 16')
      .default(3),
    position: CaptionPositionSchema.default('lower-third'),
    dim_spoken: z.boolean().default(false).optional(),
  })
  .strict();
export type CaptionsConfig = z.infer<typeof CaptionsConfigSchema>;

export const SfxEntrySchema = z
  .object({
    at: z.union([
      z.string().min(1, 'SFX anchor cannot be empty').max(120),
      z.number().min(0, 'SFX offset seconds cannot be negative'),
    ]),
    file: z.string().min(1, 'SFX file/id is required').max(260),
    gain_db: z
      .number()
      .min(-36, 'SFX gain_db must be >= -36')
      .max(12, 'SFX gain_db must be <= 12')
      .default(0)
      .optional(),
  })
  .strict();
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

export const SceneSpecSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .max(80)
      .regex(/^[a-zA-Z0-9_-]+$/, 'Scene id must use letters, digits, _ or -')
      .optional(),
    template: SceneTemplateSchema,
    props: z.record(z.string(), z.unknown()).default({}),
    narration: z.string().min(1, 'Scene narration cannot be empty').max(4000),
    sfx: z.array(SfxEntrySchema).max(32).default([]),
    voice: VoiceConfigSchema.partial().optional(),
    pad_after_ms: z.number().min(0).max(2000).optional(),
  })
  .strict();
export type SceneSpec = z.infer<typeof SceneSpecSchema>;

export const EpisodeSpecSchema = z
  .object({
    title: z.string().min(1).max(160).optional(),
    format: FormatPresetNameSchema.default('short'),
    fps: z.union([z.literal(30), z.literal(60)]).default(30),
    seed: z.number().int().default(42).optional(),
    scene_pad_ms: z.number().min(0).max(1500).default(250).optional(),
    voice: VoiceConfigSchema.default({
      engine: 'kokoro',
      id: 'af_heart',
      speed: 1.0,
    }),
    music: MusicConfigSchema.optional(),
    captions: CaptionsConfigSchema.default({
      style: 'karaoke-pop',
      max_words: 3,
      position: 'lower-third',
    }),
    scenes: z
      .array(SceneSpecSchema)
      .min(1, 'Episode must contain at least one scene')
      .max(200, 'Episode cannot exceed 200 scenes'),
  })
  .strict()
  .superRefine((episode, ctx) => {
    const seenIds = new Set<string>();
    episode.scenes.forEach((scene, idx) => {
      if (scene.id) {
        if (seenIds.has(scene.id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['scenes', idx, 'id'],
            message: `Duplicate scene id "${scene.id}". Each scene id must be unique.`,
          });
        }
        seenIds.add(scene.id);
      }
      // Validate cue references inside SFX anchors
      const cueMatches = new Set(
        Array.from(scene.narration.matchAll(/\[cue:([a-zA-Z0-9_-]+)\]/g)).map(
          (m) => m[1]
        )
      );
      scene.sfx.forEach((sfx, sfxIdx) => {
        if (typeof sfx.at === 'string' && sfx.at.startsWith('cue:')) {
          const ref = sfx.at.slice(4);
          if (!cueMatches.has(ref)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['scenes', idx, 'sfx', sfxIdx, 'at'],
              message: `SFX references [cue:${ref}] which does not appear in this scene's narration.`,
            });
          }
        }
      });
    });
  });
export type EpisodeSpec = z.infer<typeof EpisodeSpecSchema>;
