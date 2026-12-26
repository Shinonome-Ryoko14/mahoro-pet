import { z } from 'zod';
import { EMOTIONS, GESTURES } from './pack.js';

export const ChatRoleSchema = z.enum(['system', 'user', 'assistant']);

export type ChatRole = z.infer<typeof ChatRoleSchema>;

export const ChatMessageSchema = z
  .object({
    role: ChatRoleSchema,
    content: z.string(),
    createdAt: z.string().datetime().optional(),
  })
  .strict();

export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const ChatRequestSchema = z
  .object({
    characterId: z.string().min(1),
    sessionId: z.string().min(1),
    message: z.string().min(1).max(8000),
    /** Optional skin id; the AI service may use it as a hint for scene context. */
    skinId: z.string().optional(),
    /** Recent turns supplied by the client. The service trims to its own budget. */
    history: z.array(ChatMessageSchema).max(50).default([]),
  })
  .strict();

export type ChatRequest = z.infer<typeof ChatRequestSchema>;

/**
 * Structured control payload. In non-streaming mode the provider returns this JSON;
 * in streaming mode the same fields are encoded as leading XML-like tags.
 */
export const ControlFrameSchema = z
  .object({
    reply: z.string(),
    emotion: z.enum(EMOTIONS).default('neutral'),
    gesture: z.enum(GESTURES).default('none'),
    intensity: z.number().min(0).max(1).default(0.6),
    memory_write: z.string().max(500).optional(),
    need_retrieval: z.boolean().optional(),
  })
  .strict();

export type ControlFrame = z.infer<typeof ControlFrameSchema>;

export const ChatStreamEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('meta'),
    emotion: z.enum(EMOTIONS),
    gesture: z.enum(GESTURES),
    intensity: z.number().min(0).max(1),
    /** The service's own id for this turn, useful for feedback/citation inspection. */
    turnId: z.string(),
    fallback: z.boolean().optional(),
    /** Retrieved knowledge snippets used for this answer (ids only, no raw text). */
    citations: z.array(z.string()).default([]),
  }),
  z.object({ type: z.literal('delta'), text: z.string() }),
  z.object({
    type: z.literal('done'),
    text: z.string(),
    emotion: z.enum(EMOTIONS),
    gesture: z.enum(GESTURES),
    intensity: z.number().min(0).max(1),
  }),
  z.object({ type: z.literal('error'), message: z.string(), code: z.string().optional() }),
]);

export type ChatStreamEvent = z.infer<typeof ChatStreamEventSchema>;

const TAG_PATTERN = /<(emotion|gesture|action|intensity)>([^<]*)<\/\1>/g;

export interface ParsedControl {
  /** Text with all control tags removed. */
  text: string;
  emotion?: string;
  gesture?: string;
  intensity?: number;
}

function parseIntegerOrFloat(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const value = Number(raw.trim());
  if (!Number.isFinite(value)) return undefined;
  return Math.min(1, Math.max(0, value));
}

/**
 * Parse the leading control tags emitted by the LLM, e.g.
 * `<emotion>happy</emotion><gesture>smile</gesture>今天也想和你一起工作呢。`
 *
 * Unknown values are dropped; the caller decides whether to fall back. Tags are removed from the
 * visible text, so the chat bubble never shows control markup.
 */
export function parseControlFrame(input: string): ParsedControl {
  const tags = new Map<string, string>();
  const text = input.replace(TAG_PATTERN, (_match, key: string, value: string) => {
    tags.set(key, value.trim());
    return '';
  });

  const emotion = tags.get('emotion');
  const gesture = tags.get('gesture') ?? tags.get('action');
  return {
    text: text.trim(),
    ...(emotion ? { emotion } : {}),
    ...(gesture ? { gesture } : {}),
    ...(tags.has('intensity') ? { intensity: parseIntegerOrFloat(tags.get('intensity')) } : {}),
  };
}

/**
 * Incremental control-tag parser for streaming output. Control tags may arrive split across
 * chunks. Call `push()` per delta and read `visibleText`; call `finish()` for the final metadata.
 *
 * The protocol puts control tags at the start of the reply. Leading complete tags are consumed
 * one by one; an incomplete opening tag or an unclosed control value is held until more data
 * arrives. Once visible text begins, remaining control markup is stripped defensively.
 */
export class ControlStreamParser {
  private buffer = '';
  private control = new Map<string, string>();
  private visible = '';

  /** Reset for a new assistant turn. */
  reset(): void {
    this.buffer = '';
    this.control.clear();
    this.visible = '';
  }

  /**
   * Feed a chunk. Returns the newly visible text (tags stripped, partial tags buffered).
   */
  push(chunk: string): string {
    this.buffer += chunk;

    // Consume leading control tags, one at a time.
    for (;;) {
      const match = /^<([a-zA-Z]+)>/.exec(this.buffer);
      if (!match) break;
      const key = match[1] ?? '';
      if (!['emotion', 'gesture', 'action', 'intensity'].includes(key)) break;
      const close = `</${key}>`;
      const closeIndex = this.buffer.indexOf(close, match[0].length);
      if (closeIndex === -1) return ''; // value still streaming
      const value = this.buffer.slice(match[0].length, closeIndex).trim();
      this.control.set(key, value);
      this.buffer = this.buffer.slice(closeIndex + close.length);
    }

    // A partial opening tag at the start must not be shown.
    if (this.buffer.startsWith('<') && !this.buffer.includes('>')) return '';

    const clean = parseControlFrame(this.buffer).text;
    const delta = clean.startsWith(this.visible) ? clean.slice(this.visible.length) : clean;
    this.visible = clean;
    return delta;
  }

  /** Flush remaining buffered text and return the accumulated control data. */
  finish(): ParsedControl {
    const clean = parseControlFrame(this.buffer).text;
    this.visible = clean;
    this.buffer = '';
    const emotion = this.control.get('emotion');
    const gesture = this.control.get('gesture') ?? this.control.get('action');
    const intensity = parseIntegerOrFloat(this.control.get('intensity'));
    return {
      text: clean,
      ...(emotion ? { emotion } : {}),
      ...(gesture ? { gesture } : {}),
      ...(intensity !== undefined ? { intensity } : {}),
    };
  }

  get visibleText(): string {
    return this.visible;
  }
}

/** SSE `data:` line encoder. */
export function encodeSseEvent(event: ChatStreamEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/** Parse an SSE body into events. Throws on malformed JSON so stream bugs are loud. */
export function parseSseChunk(chunk: string): ChatStreamEvent[] {
  const events: ChatStreamEvent[] = [];
  for (const block of chunk.split('\n\n')) {
    for (const line of block.split('\n')) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      events.push(ChatStreamEventSchema.parse(JSON.parse(payload)));
    }
  }
  return events;
}

/** Validate a provider's structured output before it reaches the renderer. */
export function validateControlFrame(input: unknown): ControlFrame {
  return ControlFrameSchema.parse(input);
}

export function normalizeEmotion(raw: string | undefined) {
  if (raw && (EMOTIONS as readonly string[]).includes(raw)) {
    return raw as (typeof EMOTIONS)[number];
  }
  return 'neutral' as const;
}

export function normalizeGesture(raw: string | undefined) {
  if (raw && (GESTURES as readonly string[]).includes(raw)) {
    return raw as (typeof GESTURES)[number];
  }
  return 'none' as const;
}
