import { z } from 'zod';
import { idSchema, languageCodeSchema } from './common.ts';

/** storyboard.json: the creative concept and script that project.json is built from. */
export const storyboardSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  projectId: idSchema,
  objective: z.string().min(1),
  audience: z.string().min(1),
  platforms: z.array(z.enum(['instagram', 'facebook'])).min(1),
  language: languageCodeSchema,
  concept: z.object({
    title: z.string().min(1),
    idea: z.string().min(1),
    hook: z.string().min(1),
    visualStyle: z.string().default(''),
    pacing: z.enum(['calm', 'balanced', 'dynamic']).default('balanced'),
  }),
  scenes: z
    .array(
      z.object({
        id: idSchema,
        purpose: z.string(),
        visual: z.string(),
        onScreenText: z.string().default(''),
        voiceover: z.string().default(''),
        duration: z.number().positive(),
        assets: z.array(z.string()).default([]),
        /** Planned recording id when the scene needs a website/app capture. */
        recording: z.string().optional(),
      }),
    )
    .min(1),
  /** Every product claim used in the script, with the source that supports it. */
  claims: z.array(z.object({ claim: z.string(), source: z.string().min(3) })).default([]),
  /** Assets that are needed but not yet available. */
  missingAssets: z.array(z.string()).default([]),
});
export type Storyboard = z.infer<typeof storyboardSchema>;
