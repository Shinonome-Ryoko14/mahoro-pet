import type {
  ActionSlot,
  Capabilities,
  Emotion,
  FeatureFlags,
  Pack,
  ParameterSlot,
} from '@mahoro/protocol';
import { motionBaseName, motionVariant, type ModelScan } from './scan.js';

const PARAMETER_CANDIDATES: Record<ParameterSlot, string[]> = {
  eyeX: ['ParamEyeBallX'],
  eyeY: ['ParamEyeBallY'],
  headX: ['ParamAngleX'],
  headY: ['ParamAngleY'],
  headZ: ['ParamAngleZ'],
  bodyX: ['ParamBodyAngleX'],
  bodyY: ['ParamBodyAngleY'],
  bodyZ: ['ParamBodyAngleZ'],
  mouthOpen: ['ParamMouthOpenY', 'ParamMouthOpen'],
  mouthForm: ['ParamMouthForm'],
  breath: ['ParamBreath'],
};

interface ActionRule {
  slot: ActionSlot;
  /** Base motion names, in priority order. Matching is exact after stripping the C/L/R suffix. */
  bases: string[];
  /** Fallback substring matches. */
  contains?: string[];
}

const ACTION_RULES: ActionRule[] = [
  { slot: 'idle', bases: ['idle01', 'idle02', 'idle03', 'idle04'], contains: ['idle'] },
  { slot: 'talk', bases: ['talk01', 'talk', 'idle01'], contains: ['talk', 'smile01', 'nod01'] },
  {
    slot: 'tap_head',
    bases: ['surprised01', 'question01', 'shy01', 'panic01'],
    contains: ['surprised', 'question'],
  },
  { slot: 'tap_body', bases: ['nod01', 'smile01', 'kime01'], contains: ['nod', 'smile'] },
  {
    slot: 'drag',
    bases: ['nervous01', 'surprised01', 'panic01'],
    contains: ['nervous', 'surprised'],
  },
  { slot: 'sleep', bases: ['idle03', 'idle04', 'idle02'], contains: ['sleep', 'idle03'] },
  {
    slot: 'wake',
    bases: ['surprised01', 'question01', 'idle01'],
    contains: ['surprised', 'question'],
  },
  { slot: 'greet', bases: ['bye01', 'smile01', 'nod01'], contains: ['bye', 'wave', 'greet'] },
  { slot: 'comfort', bases: ['smile01', 'nod01'], contains: ['smile', 'nod'] },
  { slot: 'nod', bases: ['nod01', 'nod02'], contains: ['nod'] },
  { slot: 'shake_head', bases: ['denial01', 'denial02'], contains: ['denial'] },
  { slot: 'wave', bases: ['bye01'], contains: ['bye', 'wave'] },
  { slot: 'think', bases: ['thinking01', 'question01'], contains: ['thinking', 'question'] },
  { slot: 'laugh', bases: ['smile02', 'kime01', 'smile01'], contains: ['smile02', 'kime'] },
];

/**
 * Expression preferences. Closed-mouth variants are listed first for ambient emotions: many of
 * the supplied expressions set ParamMouthOpenY=1, which reads as an unnatural "O" mouth when it
 * stays latched during idle. Strong reactions (angry/surprised/panic) may keep open mouths.
 */
const EMOTION_RULES: Record<Emotion, RegExp[]> = {
  neutral: [/^exp_idle0?1/i, /^exp_idle0?3/i],
  happy: [/^exp_smile0?[1357]/i, /^exp_smile0?[2468]/i, /^exp_bsmile/i, /kirakira/i],
  sad: [/cry0?[1-3]/i, /pale0?[1-2]/i, /sad0?[1-5]/i],
  angry: [/angry0?[1-4]/i, /upset/i],
  surprised: [/surprised0?[1-2]/i, /panic0?1/i],
  shy: [/shy0?1/i, /heart0?1/i],
  thinking: [/^exp_serious0?[1-3]/i, /^exp_thinking0?1/i, /^exp_question0?1/i, /^exp_idle0?1/i],
  upset: [/upset0?1/i, /sad0?1/i],
  cry: [/cry0?[1-3]/i],
  panic: [/panic0?[1-2]/i, /pale0?1/i, /shadow0?1/i],
  serious: [/serious0?[1-3]/i, /shadow0?1/i],
  love: [/^exp_smile0?3/i, /heart0?1/i, /kirakira0?1/i],
  sleepy: [/^exp_idle0?2/i, /^exp_idle0?3/i, /^exp_pale0?1/i],
};

function pickGroups(scan: ModelScan, rule: ActionRule): string[] {
  const byBase = new Map<string, string[]>();
  for (const group of scan.motionGroups) {
    const base = motionBaseName(group.name).replace(/^mtn_/, '');
    const list = byBase.get(base) ?? [];
    list.push(group.name);
    byBase.set(base, list);
  }

  const ordered: string[] = [];
  for (const base of rule.bases) {
    const matches = byBase.get(base);
    if (matches) ordered.push(...sortVariants(matches));
  }
  if (ordered.length === 0 && rule.contains) {
    const seen = new Set<string>();
    for (const needle of rule.contains) {
      for (const group of scan.motionGroups) {
        if (group.name.toLowerCase().includes(needle.toLowerCase()) && !seen.has(group.name)) {
          seen.add(group.name);
          ordered.push(group.name);
        }
      }
      if (ordered.length > 0) break;
    }
  }
  return [...new Set(ordered)];
}

function sortVariants(groups: string[]): string[] {
  const rank = { C: 0, L: 1, R: 2 } as const;
  return [...groups].sort((a, b) => {
    const ra = rank[motionVariant(a) ?? 'C'];
    const rb = rank[motionVariant(b) ?? 'C'];
    return ra - rb;
  });
}

function pickExpressions(scan: ModelScan, emotion: Emotion): string[] {
  const selected: string[] = [];
  for (const pattern of EMOTION_RULES[emotion]) {
    for (const expression of scan.expressions) {
      if (pattern.test(expression.name) && !selected.includes(expression.name)) {
        selected.push(expression.name);
      }
    }
    if (selected.length >= 3) break;
  }
  return selected.slice(0, 3);
}

/** Curated existing motions that are safe to play as idle variety. */
const AMBIENT_BASE_NAMES = [
  'look01',
  'check01',
  'bye01',
  'kime01',
  'smile01',
  'nod02',
  'question01',
];

function pickAmbientMotions(scan: ModelScan, used: Set<string>): string[] {
  const selected: string[] = [];
  for (const base of AMBIENT_BASE_NAMES) {
    for (const group of scan.motionGroups) {
      if (motionBaseName(group.name).replace(/^mtn_/, '') === base && !used.has(group.name)) {
        selected.push(group.name);
      }
    }
  }
  return [...new Set(selected)].slice(0, 12);
}

export interface GenerateOptions {
  characterId: string;
  skinId: string;
  displayName: string;
  /** Relative path from pack.json to model3.json. Defaults to `runtime/<file>`. */
  modelPath?: string;
  scale?: number;
  source?: string;
}

function buildParameters(scan: ModelScan): Pack['parameters'] {
  const available = new Set(scan.moc.parameters.map((parameter) => parameter.id));
  const mapping: Pack['parameters'] = {};
  for (const [slot, candidates] of Object.entries(PARAMETER_CANDIDATES) as [
    ParameterSlot,
    string[],
  ][]) {
    const found = candidates.find((candidate) => available.has(candidate));
    if (found) mapping[slot] = found;
  }
  return mapping;
}

function buildFeatures(scan: ModelScan, parameters: Pack['parameters']): FeatureFlags {
  return {
    eyeFollow: Boolean(parameters.eyeX && parameters.eyeY),
    headFollow: Boolean(parameters.headX && parameters.headY),
    bodyFollow: Boolean(parameters.bodyX),
    mouth: Boolean(parameters.mouthOpen),
    physics: Boolean(scan.physics),
    expressions: scan.expressions.length > 0,
    pose: Boolean(scan.pose),
    breath: Boolean(parameters.breath),
  };
}

export function generatePack(
  scan: ModelScan,
  options: GenerateOptions,
): {
  pack: Pack;
  capabilities: Capabilities;
} {
  const actions: Pack['actions'] = {};
  for (const rule of ACTION_RULES) {
    const groups = pickGroups(scan, rule);
    if (groups.length > 0) actions[rule.slot] = groups;
  }
  if (!actions.idle) {
    const firstGroup = scan.motionGroups[0];
    if (firstGroup) actions.idle = [firstGroup.name];
  }

  const expressions: Pack['expressions'] = {};
  for (const emotion of Object.keys(EMOTION_RULES) as Emotion[]) {
    const selected = pickExpressions(scan, emotion);
    if (selected.length > 0) expressions[emotion] = selected;
  }

  const parameters = buildParameters(scan);
  const usedMotions = new Set(Object.values(actions).flat());
  const ambientMotions = pickAmbientMotions(scan, usedMotions);
  const modelPath =
    options.modelPath ?? `runtime/${scan.modelFile.split('/').pop() ?? scan.modelFile}`;

  const pack: Pack = {
    schemaVersion: 1,
    id: `${options.characterId}.${options.skinId}`,
    characterId: options.characterId,
    displayName: options.displayName,
    model: modelPath,
    renderer: 'cubism5',
    canvas: scan.moc.canvas,
    scale: options.scale ?? 1,
    anchor: [0.5, 1],
    actions,
    ambientMotions,
    expressions,
    parameters,
    hitAreas: [
      { id: 'head', rect: [0.2, 0.02, 0.6, 0.32] },
      { id: 'body', rect: [0.12, 0.32, 0.76, 0.66] },
    ],
    idle: { minDelayMs: 6000, maxDelayMs: 15000, expressionChance: 0.22 },
    ...(options.source ? { source: options.source } : {}),
  };

  const warnings = scan.warnings.map((warning) => `${warning.code}: ${warning.message}`);
  if (!actions.talk) warnings.push('actions.talk missing; talk will fall back to idle');
  if (!expressions.neutral) warnings.push('expressions.neutral missing; neutral face will be used');

  const capabilities: Capabilities = {
    schemaVersion: 1,
    moc3Version: scan.moc.version,
    canvas: scan.moc.canvas,
    counts: scan.moc.counts,
    parameters: scan.moc.parameters.map((parameter) => parameter.id),
    parameterBounds: Object.fromEntries(
      scan.moc.parameters.map((parameter) => [
        parameter.id,
        { min: parameter.min, max: parameter.max, default: parameter.default },
      ]),
    ),
    motions: Object.fromEntries(scan.motionGroups.map((group) => [group.name, group.files.length])),
    expressions: scan.expressions.map((expression) => expression.name),
    features: buildFeatures(scan, parameters),
    warnings,
    generatedAt: new Date().toISOString(),
  };

  return { pack, capabilities };
}

export function generateCharacter(
  characterId: string,
  displayName: string,
  skins: { id: string; displayName: string; default?: boolean }[],
) {
  return {
    schemaVersion: 1 as const,
    id: characterId,
    displayName,
    persona: {
      name: displayName,
      nickname: displayName,
      age: '',
      description: 'A gentle, curious companion who lives on your desktop.',
      traits: ['gentle', 'curious', 'attentive'],
      speechStyle:
        'Warm, concise, slightly playful. Uses short sentences and occasional soft particles.',
      likes: ['sweets', 'quiet afternoons', 'helping you focus'],
      dislikes: ['being ignored for too long', 'loud arguments'],
      boundaries: ['does not invent memories', 'admits uncertainty', 'never claims to be human'],
    },
    skins: skins.map((skin) => ({
      id: skin.id,
      path: `skins/${skin.id}/pack.json`,
      displayName: skin.displayName,
      default: Boolean(skin.default),
    })),
    memoryNamespace: characterId,
    greeting: `Hi, I'm ${displayName}. Let's get some work done together.`,
  };
}
