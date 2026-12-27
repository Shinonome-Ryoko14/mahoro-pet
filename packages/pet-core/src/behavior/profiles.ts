import type { Emotion } from '@mahoro/protocol';

export type Form = 'adult' | 'child';
export type Touch = 'head' | 'cheek' | 'hand' | 'body';

interface Profile {
  blink: [number, number, number, number];
  breath: number;
  gaze: number;
  glanceRange: number;
  idleDelay: number;
  sleepMs: number;
  followMs: number;
  responseMs: number;
  recoveryMs: number;
  afterTalkMs: number;
  touch: Record<Touch, Emotion[]>;
}

export const profiles: Record<Form, Profile> = {
  adult: {
    blink: [4, 0.09, 0.065, 0.16],
    breath: 1.35,
    gaze: 9,
    glanceRange: 0.85,
    idleDelay: 1,
    sleepMs: 300000,
    followMs: 1200,
    responseMs: 1400,
    recoveryMs: 850,
    afterTalkMs: 2600,
    touch: {
      head: ['surprised', 'shy', 'happy'],
      cheek: ['shy', 'surprised'],
      hand: ['happy', 'love'],
      body: ['thinking', 'surprised'],
    },
  },
  child: {
    blink: [3.1, 0.07, 0.07, 0.13],
    breath: 1.64,
    gaze: 11.4,
    glanceRange: 1.1,
    idleDelay: 0.78,
    sleepMs: 225000,
    followMs: 1650,
    responseMs: 1130,
    recoveryMs: 680,
    afterTalkMs: 2170,
    touch: {
      head: ['happy', 'shy'],
      cheek: ['surprised', 'shy'],
      hand: ['happy', 'surprised'],
      body: ['surprised', 'thinking'],
    },
  },
};

// Leave custom pack hit testing available for models with their own layout.
export function touchRegion(
  x: number,
  y: number,
  top: number,
  bottom: number,
  form: Form,
): Touch | null {
  const height = bottom - top;
  if (height <= 0 || y < top || y > bottom) return null;
  const h = (y - top) / height;
  const side = Math.abs(x) / height;
  const face = form === 'child' ? 0.204 : 0.163;
  if (h < face && side < 0.115) return h < face * 0.55 ? 'head' : 'cheek';
  if (h > 0.22 && h < 0.62 && side > 0.085 && side < 0.29) return 'hand';
  return side < 0.18 ? 'body' : null;
}
