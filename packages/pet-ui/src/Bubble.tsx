import { useEffect, useRef } from 'react';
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
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = content.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [text, visible]);
  if (!visible || (!text && !streaming)) return null;
  return (
    <div className={`speech-bubble emotion-${emotion}`} role="status" aria-live="polite">
      <div className="bubble-copy" ref={content} onWheel={(event) => event.stopPropagation()}>
        {text || '…'}
        {streaming && <span className="typing-dots" aria-label="输入中" />}
      </div>
    </div>
  );
}
