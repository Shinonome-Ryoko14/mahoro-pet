import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@mahoro/protocol';

export interface ChatPanelProps {
  messages: ChatMessage[];
  busy: boolean;
  disabled?: boolean;
  onSend: (text: string) => void;
}

export function ChatPanel({ messages, busy, disabled = false, onSend }: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const submit = () => {
    const text = draft.trim();
    if (!text || busy || disabled) return;
    setDraft('');
    onSend(text);
  };

  return (
    <aside className="chat-panel" aria-label="Chat">
      <header className="chat-panel-header">
        <span className="dot" />
        <span>Conversation</span>
      </header>
      <div className="chat-messages" ref={listRef}>
        {messages.length === 0 && (
          <p className="chat-empty">
            Say hello. The character remembers this session and can use her persona knowledge base.
          </p>
        )}
        {messages.map((message, index) => (
          <div
            key={`${message.createdAt ?? 'm'}-${index}`}
            className={`chat-message role-${message.role}`}
          >
            <span className="chat-role">{message.role === 'user' ? 'You' : 'Mahoro'}</span>
            <p>{message.content}</p>
          </div>
        ))}
        {busy && (
          <div className="chat-message role-assistant">
            <p className="thinking">…</p>
          </div>
        )}
      </div>
      <form
        className="chat-input"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
          }}
          placeholder={disabled ? 'Waiting for the model…' : 'Type a message…'}
          rows={1}
          maxLength={2000}
          disabled={disabled}
        />
        <button type="submit" disabled={busy || disabled || draft.trim().length === 0}>
          Send
        </button>
      </form>
    </aside>
  );
}
