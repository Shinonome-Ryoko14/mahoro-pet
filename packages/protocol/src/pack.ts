import { z } from 'zod';

/**
 * Standard parameter slots. Business code only ever addresses these slots; the concrete
 * Cubism parameter IDs live in `pack.json`.
 */
export const PARAMETER_SLOTS = [
  'eyeX',
  'eyeY',
  'headX',
  'headY',
  'headZ',
  'bodyX',
  'bodyY',
  'bodyZ',
  'mouthOpen',
  'mouthForm',
  'breath',
] as const;

export type ParameterSlot = (typeof PARAMETER_SLOTS)[number];

/**
 * Standard action slots. A pack maps each slot to one or more motion group names.
 * Missing slots are allowed: the runtime degrades to idle or a static pose.
 */
export const ACTION_SLOTS = [
  'idle',
  'talk',
  'tap_head',
  'tap_body',
  'drag',
  'sleep',
  'wake',
  'greet',
  'comfort',
  'nod',
  'shake_head',
  'wave',
  'think',
  'laugh',
] as const;

export type ActionSlot = (typeof ACTION_SLOTS)[number];

/** Canonical emotions. Packs map each emotion to expression names (or []). */
export const EMOTIONS = [
  'neutral',
  'happy',
  'sad',
  'angry',
  'surprised',
  'shy',
  'thinking',
  'upset',
  'cry',
  'panic',
  'serious',
  'love',
  'sleepy',
] as const;

export type Emotion = (typeof EMOTIONS)[number];

/** Semantic gestures suggested by the LLM. Mapped to pack action slots by the behavior layer. */
export const GESTURES = [
  'none',
  'smile',
  'nod',
  'shake_head',
  'think',
  'look_around',
  'comfort',
  'wave',
  'shy',
  'surprised',
  'angry',
  'cry',
  'laugh',
] as const;

export type Gesture = (typeof GESTURES)[number];

const NonEmptyString = z.string().min(1);
const MotionList = z.array(NonEmptyString);
const ExpressionList = z.array(NonEmptyString);

export const CanvasSchema = z
  .object({
    width: z.number().positive(),
    height: z.number().positive(),
  })
  .strict();

export type Canvas = z.infer<typeof CanvasSchema>;

export const AnchorSchema = z.tuple([z.number(), z.number()]);

export const HitAreaSchema = z
  .object({
    id: z.enum(['head', 'body']),
    /** Normalized rectangle inside the model canvas: [x, y, width, height], 0..1. */
    rect: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  })
  .strict();

export type HitArea = z.infer<typeof HitAreaSchema>;

export const IdleConfigSchema = z
  .object({
    minDelayMs: z.number().int().positive().default(6000),
    maxDelayMs: z.number().int().positive().default(15000),
    /** Probability of also playing a random expression on each idle tick. */
    expressionChance: z.number().min(0).max(1).default(0.35),
  })
  .strict();

export type IdleConfig = z.infer<typeof IdleConfigSchema>;

const ActionMapSchema = z.record(z.enum(ACTION_SLOTS), MotionList);

const ExpressionMapSchema = z.record(z.enum(EMOTIONS), ExpressionList);

const ParameterMapSchema = z.record(z.enum(PARAMETER_SLOTS), NonEmptyString);

/**
 * `pack.json` — the contract between a skin and the runtime.
 * See docs/model-pack.md for the full specification.
 */
export const PackSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: NonEmptyString,
    characterId: NonEmptyString,
    displayName: NonEmptyString,
    /** Path to the `.model3.json`, relative to this pack file. */
    model: NonEmptyString,
    behaviorProfile: z.enum(['adult', 'child']).optional(),
    renderer: z.literal('cubism5').default('cubism5'),
    canvas: CanvasSchema,
    scale: z.number().positive().default(1),
    anchor: AnchorSchema.default([0.5, 1]),
    actions: ActionMapSchema.default({}),
    /** Existing motion groups used as occasional idle variety, not tied to a semantic slot. */
    ambientMotions: z.array(NonEmptyString).default([]),
    expressions: ExpressionMapSchema.default({}),
    parameters: ParameterMapSchema.default({}),
    hitAreas: z.array(HitAreaSchema).default([]),
    idle: IdleConfigSchema.default({}),
    /** Optional provenance / license note shown in the settings UI. */
    source: z.string().optional(),
  })
  .strict()
  .superRefine((pack, ctx) => {
    if (!pack.actions.idle && Object.keys(pack.actions).length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['actions'],
        message: 'pack must define at least one action (preferably "idle")',
      });
    }
    if (pack.idle.maxDelayMs < pack.idle.minDelayMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['idle'],
        message: 'maxDelayMs must be >= minDelayMs',
      });
    }
  });

export type Pack = z.infer<typeof PackSchema>;

export const FeatureFlagsSchema = z
  .object({
    eyeFollow: z.boolean(),
    headFollow: z.boolean(),
    bodyFollow: z.boolean(),
    mouth: z.boolean(),
    physics: z.boolean(),
    expressions: z.boolean(),
    pose: z.boolean(),
    breath: z.boolean(),
  })
  .strict();

export type FeatureFlags = z.infer<typeof FeatureFlagsSchema>;

/**
 * `capabilities.json` — generated at import time by `model-tools`.
 * The runtime still verifies parameters at load time; this file is a cache and a diagnostic aid.
 */
export const CapabilitiesSchema = z
  .object({
    schemaVersion: z.literal(1),
    moc3Version: z.number().int().nonnegative(),
    canvas: CanvasSchema,
    counts: z
      .object({
        parts: z.number().int().nonnegative(),
        deformers: z.number().int().nonnegative(),
        artMeshes: z.number().int().nonnegative(),
        parameters: z.number().int().nonnegative(),
      })
      .strict(),
    parameters: z.array(NonEmptyString),
    parameterBounds: z
      .record(
        z.string(),
        z.object({
          min: z.number(),
          max: z.number(),
          default: z.number(),
        }),
      )
      .default({}),
    motions: z.record(z.string(), z.number().int().nonnegative()),
    expressions: z.array(NonEmptyString),
    features: FeatureFlagsSchema,
    warnings: z.array(z.string()).default([]),
    generatedAt: z.string().datetime(),
  })
  .strict();

export type Capabilities = z.infer<typeof CapabilitiesSchema>;

export const PersonaSchema = z
  .object({
    name: NonEmptyString,
    nickname: z.string().optional(),
    age: z.string().optional(),
    description: NonEmptyString,
    traits: z.array(NonEmptyString).default([]),
    speechStyle: z.string().default(''),
    likes: z.array(NonEmptyString).default([]),
    dislikes: z.array(NonEmptyString).default([]),
    boundaries: z.array(NonEmptyString).default([]),
  })
  .strict();

export type Persona = z.infer<typeof PersonaSchema>;

export const SkinRefSchema = z
  .object({
    id: NonEmptyString,
    path: NonEmptyString,
    displayName: NonEmptyString,
    default: z.boolean().default(false),
  })
  .strict();

export type SkinRef = z.infer<typeof SkinRefSchema>;

/** `character.json` — identity, persona, memory namespace and skin list. */
export const CharacterSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: NonEmptyString,
    displayName: NonEmptyString,
    persona: PersonaSchema,
    skins: z.array(SkinRefSchema).min(1),
    memoryNamespace: NonEmptyString,
    /** Optional greeting shown when the character is loaded for the first time. */
    greeting: z.string().optional(),
  })
  .strict()
  .superRefine((character, ctx) => {
    if (character.skins.filter((skin) => skin.default).length > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['skins'],
        message: 'at most one skin may be marked as default',
      });
    }
  });

export type Character = z.infer<typeof CharacterSchema>;

export function parsePack(input: unknown): Pack {
  return PackSchema.parse(input);
}

export function safeParsePack(input: unknown) {
  return PackSchema.safeParse(input);
}

export function parseCharacter(input: unknown): Character {
  return CharacterSchema.parse(input);
}

export function parseCapabilities(input: unknown): Capabilities {
  return CapabilitiesSchema.parse(input);
}
