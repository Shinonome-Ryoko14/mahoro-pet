/**
 * Minimal, dependency-free MOC3 reader.
 *
 * We only need metadata (version, canvas, counts, parameter table) for pack generation and
 * validation. Rendering is always done by the official Cubism Core. The section layout follows
 * the Cubism 3/4/5 format: a 64-byte header, a 160-entry u32 section offset table at 0x40, then
 * count info (`offsets[0]`) and canvas info (`offsets[1]`).
 *
 * Parameter IDs live in the `parameter.ids` section as NUL-terminated 64-byte strings. The exact
 * SOT index has been stable across v3-v5, but we detect it defensively instead of hard-coding it.
 */
import { readFile } from 'node:fs/promises';

export interface MocParameter {
  id: string;
  min: number;
  max: number;
  default: number;
}

export interface MocInfo {
  version: number;
  versionLabel: string;
  canvas: { width: number; height: number };
  counts: {
    parts: number;
    deformers: number;
    artMeshes: number;
    parameters: number;
  };
  parameters: MocParameter[];
  endianness: 'little' | 'big';
}

const HEADER_SIZE = 64;
const SOT_START = 0x40;
const SOT_COUNT = 160;
const COUNT_INFO_MAX = 23;
const PARAM_COUNT_INDEX = 5;
const STRIDE = 64;

const MOC_VERSION_LABELS: Record<number, string> = {
  1: '3.0-3.2',
  2: '3.3',
  3: '4.0-4.1',
  4: '4.2',
  5: '5.0+',
  6: '5.3+',
};

function isPrintableId(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  for (const byte of bytes) {
    if (byte === 0) continue;
    if (byte < 0x20 || byte > 0x7e) return false;
  }
  return true;
}

function readCString(bytes: Uint8Array, start: number, length: number): string {
  const slice = bytes.subarray(start, start + length);
  const zero = slice.indexOf(0);
  const end = zero === -1 ? slice.length : zero;
  return new TextDecoder().decode(slice.subarray(0, end));
}

function scoreParameterIds(bytes: Uint8Array, offset: number, count: number): number {
  if (offset <= 0 || offset + count * STRIDE > bytes.length) return -1;
  const sample = Math.min(count, 16);
  let score = 0;
  for (let i = 0; i < sample; i += 1) {
    const start = offset + i * STRIDE;
    const id = readCString(bytes, start, STRIDE);
    if (!id || !isPrintableId(bytes.subarray(start, start + STRIDE))) return -1;
    if (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(id)) score += 1;
  }
  return score === sample ? score : -1;
}

export function parseMoc3(buffer: ArrayBuffer): MocInfo {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < HEADER_SIZE + SOT_COUNT * 4) {
    throw new Error('moc3 file is too small');
  }
  const magic = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);
  if (magic !== 'MOC3') {
    throw new Error(`invalid moc3 magic: ${JSON.stringify(magic)}`);
  }
  const version = bytes[4] ?? 0;
  const endianByte = bytes[5] ?? 0;
  const littleEndian = endianByte === 0;
  const view = new DataView(buffer);
  const u32 = (offset: number) => view.getUint32(offset, littleEndian);
  const i32 = (offset: number) => view.getInt32(offset, littleEndian);
  const f32 = (offset: number) => view.getFloat32(offset, littleEndian);

  const offsets: number[] = [];
  for (let i = 0; i < SOT_COUNT; i += 1) {
    offsets.push(u32(SOT_START + i * 4));
  }

  const countInfoOffset = offsets[0] ?? 0;
  if (countInfoOffset + COUNT_INFO_MAX * 4 > bytes.length) {
    throw new Error('moc3 count info offset is out of range');
  }
  const counts = Array.from({ length: COUNT_INFO_MAX }, (_, i) => i32(countInfoOffset + i * 4));
  const parameterCount = Math.max(0, counts[PARAM_COUNT_INDEX] ?? 0);

  const canvasOffset = offsets[1] ?? 0;
  if (canvasOffset + 20 > bytes.length) {
    throw new Error('moc3 canvas info offset is out of range');
  }
  const canvas = {
    width: f32(canvasOffset + 12),
    height: f32(canvasOffset + 16),
  };

  // Locate the parameter ID table. Expected around SOT index 50 for v3-v5, but verify.
  let bestIndex = -1;
  let bestScore = 0;
  for (let index = 42; index < 62 && index < offsets.length; index += 1) {
    const offset = offsets[index] ?? 0;
    const score = scoreParameterIds(bytes, offset, parameterCount);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }

  const parameters: MocParameter[] = [];
  if (bestIndex !== -1 && parameterCount > 0) {
    const idsOffset = offsets[bestIndex] ?? 0;
    const bounds = [1, 2, 3].map((delta) => offsets[bestIndex + delta] ?? 0);
    const boundsValid = bounds.every((offset) => offset + parameterCount * 4 <= bytes.length);
    for (let i = 0; i < parameterCount; i += 1) {
      const id = readCString(bytes, idsOffset + i * STRIDE, STRIDE);
      parameters.push({
        id,
        max: boundsValid ? f32((bounds[0] ?? 0) + i * 4) : 0,
        min: boundsValid ? f32((bounds[1] ?? 0) + i * 4) : 0,
        default: boundsValid ? f32((bounds[2] ?? 0) + i * 4) : 0,
      });
    }
  }

  return {
    version,
    versionLabel: MOC_VERSION_LABELS[version] ?? `unknown (${version})`,
    canvas,
    counts: {
      parts: counts[0] ?? 0,
      deformers: counts[1] ?? 0,
      artMeshes: counts[4] ?? 0,
      parameters: parameterCount,
    },
    parameters,
    endianness: littleEndian ? 'little' : 'big',
  };
}

export async function readMoc3(filePath: string): Promise<MocInfo> {
  const data = await readFile(filePath);
  const buffer = data.buffer.slice(
    data.byteOffset,
    data.byteOffset + data.byteLength,
  ) as ArrayBuffer;
  return parseMoc3(buffer);
}
