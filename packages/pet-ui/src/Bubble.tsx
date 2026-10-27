import type { Emotion } from '@mahoro/protocol';

export interface BubbleProps {
  text: string;
  streaming?: boolean;
  emotion?: Emotion;
  visible?: boolean;
}

export function Bubble({
  text,
  streaming = false,
  emotion = 'neutral',
  visible = true,
}: BubbleProps) {
  if (!visible || (!text && !streaming)) return null;
  return (
    <div className={`speech-bubble emotion-${emotion}`} role="status" aria-live="polite">
      {text || '…'}
      {streaming && <span className="typing-dots" aria-label="typing" />}
    </div>
  );
}
