import type { ChatRequest, ChatStreamEvent } from '@mahoro/protocol';
import { parseSseChunk } from '@mahoro/protocol';

const AI_BASE = (import.meta.env.VITE_AI_BASE_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, '');

export class ChatServiceError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ChatServiceError';
  }
}

export interface ChatServiceStatus {
  online: boolean;
  provider?: string;
  model?: string;
  mock?: boolean;
}

export async function checkAiService(signal?: AbortSignal): Promise<ChatServiceStatus> {
  try {
    const response = await fetch(`${AI_BASE}/api/health`, { signal });
    if (!response.ok) return { online: false };
    const data = (await response.json()) as { provider?: string; model?: string; mock?: boolean };
    return { online: true, ...data };
  } catch {
    return { online: false };
  }
}

/**
 * Consume the AI service's SSE stream. Yields validated events; throws ChatServiceError when the
 * service is unreachable or returns a non-2xx response.
 */
export async function* streamChat(
  request: ChatRequest,
  signal?: AbortSignal,
): AsyncGenerator<ChatStreamEvent, void, void> {
  let response: Response;
  try {
    response = await fetch(`${AI_BASE}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ChatServiceError(`AI service unreachable at ${AI_BASE}`);
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new ChatServiceError(
      `AI service returned ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`,
      response.status,
    );
  }
  if (!response.body) throw new ChatServiceError('AI service returned an empty stream');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const boundary = buffer.lastIndexOf('\n\n');
      if (boundary === -1) continue;
      const block = buffer.slice(0, boundary + 2);
      buffer = buffer.slice(boundary + 2);
      for (const event of parseSseChunk(block)) yield event;
    }
    if (buffer.trim().length > 0) {
      for (const event of parseSseChunk(buffer)) yield event;
    }
  } finally {
    reader.releaseLock();
  }
}

export interface MemoryFact {
  kind: string;
  id: number;
  text: string;
  sessionId: string;
}

async function requestSession(path: string, method = 'GET') {
  const response = await fetch(AI_BASE + path, { method });
  if (!response.ok) throw new ChatServiceError('Session service unavailable', response.status);
  return response;
}

export async function clearConversation(characterId: string, sessionId: string) {
  await requestSession(
    '/api/conversation?' + new URLSearchParams({ characterId, sessionId }),
    'DELETE',
  );
}

export async function listFacts(characterId: string): Promise<MemoryFact[]> {
  const response = await requestSession('/api/memories?' + new URLSearchParams({ characterId }));
  return response.json() as Promise<MemoryFact[]>;
}

export async function deleteFact(id: number) {
  await requestSession('/api/memories/' + id, 'DELETE');
}
