import type { Capabilities, Character, Pack } from '@mahoro/protocol';
import { parseCapabilities, parseCharacter, parsePack } from '@mahoro/protocol';

const BASE = import.meta.env.BASE_URL;

function joinUrl(...parts: string[]): string {
  return parts
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
}

/** `characters/<characterId>/` absolute URL, resolved against Vite's base / current document. */
export function characterBaseUrl(characterId = 'mahoro'): string {
  return new URL(`${joinUrl(BASE, 'characters', characterId)}/`, document.baseURI).href;
}

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status} while loading ${url}`);
  return response.json() as Promise<unknown>;
}

export async function loadCharacter(characterId = 'mahoro'): Promise<Character> {
  const url = new URL('character.json', characterBaseUrl(characterId)).href;
  return parseCharacter(await fetchJson(url));
}

export interface LoadedPack {
  pack: Pack;
  capabilities: Capabilities | null;
  baseUrl: string;
  packUrl: string;
}

export async function loadPack(
  character: Character,
  skinId: string,
  signal?: AbortSignal,
): Promise<LoadedPack> {
  const skin = character.skins.find((entry) => entry.id === skinId) ?? character.skins[0];
  if (!skin) throw new Error(`character ${character.id} has no skins`);
  const baseUrl = characterBaseUrl(character.id);
  const packUrl = new URL(skin.path, baseUrl).href;
  const pack = parsePack(await fetchJson(packUrl, signal));
  // Legacy model exports predate behavior profiles.
  if (character.id === 'mahoro') {
    pack.behaviorProfile ??= ['child_casual_spring', 'strawberry_knit', 'child_maid'].includes(
      skin.id,
    )
      ? 'child'
      : 'adult';
  }
  let capabilities: Capabilities | null = null;
  try {
    const capabilitiesUrl = new URL('capabilities.json', packUrl).href;
    capabilities = parseCapabilities(await fetchJson(capabilitiesUrl, signal));
  } catch {
    capabilities = null;
  }
  return {
    pack,
    capabilities,
    baseUrl: new URL('.', packUrl).href,
    packUrl,
  };
}
