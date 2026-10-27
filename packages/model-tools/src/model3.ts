import { z } from 'zod';

/** The subset of `.model3.json` this project relies on. */
export const MotionEntrySchema = z
  .object({
    File: z.string().min(1),
    FadeInTime: z.number().optional(),
    FadeOutTime: z.number().optional(),
    Sound: z.string().optional(),
  })
  .passthrough();

export const Model3Schema = z
  .object({
    Version: z.number(),
    FileReferences: z
      .object({
        Moc: z.string().min(1),
        Textures: z.array(z.string()).default([]),
        Physics: z.string().optional(),
        Pose: z.string().optional(),
        DisplayInfo: z.string().optional(),
        UserData: z.string().optional(),
        Motions: z.record(z.string(), z.array(MotionEntrySchema)).default({}),
        Expressions: z
          .array(z.object({ Name: z.string(), File: z.string() }).passthrough())
          .default([]),
      })
      .passthrough(),
    Groups: z
      .array(
        z
          .object({ Target: z.string(), Name: z.string(), Ids: z.array(z.string()).default([]) })
          .passthrough(),
      )
      .default([]),
    HitAreas: z.array(z.object({ Id: z.string(), Name: z.string() }).passthrough()).default([]),
    Layout: z.record(z.string(), z.number()).optional(),
  })
  .passthrough();

export type Model3 = z.infer<typeof Model3Schema>;
export type MotionEntry = z.infer<typeof MotionEntrySchema>;

export const Motion3Schema = z
  .object({
    Version: z.number().optional(),
    Meta: z
      .object({
        Duration: z.number().default(0),
        Loop: z.boolean().default(false),
        Fps: z.number().optional(),
      })
      .passthrough()
      .default({ Duration: 0, Loop: false }),
    Curves: z
      .array(
        z.object({
          Target: z.string(),
          Id: z.string(),
          Segments: z.array(z.number()).default([]),
        }),
      )
      .default([]),
  })
  .passthrough();

export type Motion3 = z.infer<typeof Motion3Schema>;

export const Expression3Schema = z
  .object({
    Type: z.string().optional(),
    Parameters: z
      .array(
        z.object({
          Id: z.string(),
          Value: z.number(),
          Blend: z.string().optional(),
        }),
      )
      .default([]),
  })
  .passthrough();

export type Expression3 = z.infer<typeof Expression3Schema>;

export const Physics3Schema = z
  .object({
    Meta: z.object({ PhysicsSettingCount: z.number().optional() }).passthrough().optional(),
    PhysicsSettings: z.array(z.unknown()).default([]),
  })
  .passthrough();

export type Physics3 = z.infer<typeof Physics3Schema>;
