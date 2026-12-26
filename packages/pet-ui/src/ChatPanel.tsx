import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@mahoro/protocol';

import { Icon, Stationery } from './Art';
export interface ChatPanelProps {
  status?: string;
  streamingText?: string;
  onClose?: () => void;
  onStop?: () => void;
  messages: ChatMessage[];
  busy: boolean;
  disabled?: boolean;
  onSend: (text: string) => void;
}

export function ChatPanel({
  status,
  streamingText,
  onClose,
  onStop,
  messages,
  busy,
  disabled = false,
  onSend,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, streamingText]);

  const submit = () => {
    const text = draft.trim();
    if (!text || busy || disabled) return;
    setDraft('');
    onSend(text);
  };

  return (
    <aside className="chat-panel" aria-label="聊天记录">
      <header className="chat-panel-header">
        <Icon name="mail" />
        <strong>日常来信</strong>
        <span
          className={`service-state ${status === '离线' ? 'offline' : status === '模拟对话' ? 'mock' : ''}`}
        >
          {status}
        </span>
        <button type="button" className="icon-button" aria-label="收起对话" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="chat-messages" ref={listRef}>
        {messages.length === 0 && (
          <div className="chat-empty">
            <Stationery />
            <strong>今天，过得怎么样？</strong>
            <span>想聊什么都可以，我在听。</span>
          </div>
        )}
        {messages.map((message, index) => (
          <div
            key={`${message.createdAt ?? 'm'}-${index}`}
            className={`chat-message role-${message.role}`}
          >
            <span className="chat-role">{message.role === 'user' ? '我' : 'Mahoro'}</span>
            <p>{message.content}</p>
          </div>
        ))}
        {busy && (
          <div className="chat-message role-assistant">
            <p className="thinking">{streamingText || '正在想…'}</p>
          </div>
        )}
      </div>
      {!messages.length && (
        <div className="suggestions">
          {['我回来了', '今天有点累', '聊聊甜点吧'].map((text) => (
            <button
              key={text}
              type="button"
              onClick={() => {
                setDraft(text);
                inputRef.current?.focus();
              }}
            >
              {text}
            </button>
          ))}
        </div>
      )}
      <form
        className="chat-input"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <textarea
          ref={inputRef}
          aria-label="写给 Mahoro"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (!event.nativeEvent.isComposing && event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
          }}
          placeholder={disabled ? '等我一下…' : '写给 Mahoro…'}
          rows={1}
          maxLength={2000}
          disabled={disabled}
        />
        {busy ? (
          <button type="button" aria-label="停止回复" onClick={onStop}>
            <Icon name="stop" />
          </button>
        ) : (
          <button aria-label="发送" type="submit" disabled={disabled || draft.trim().length === 0}>
            <Icon name="send" />
          </button>
        )}
      </form>
    </aside>
  );
}
