import { useEffect, useState } from 'react';
import { clearConversation, deleteFact, listFacts, type MemoryFact } from './api/ai-client';

interface Props {
  characterId: string;
  sessionId: string;
  busy: boolean;
  onNew: () => void;
}

export function SessionSettings({ characterId, sessionId, busy, onNew }: Props) {
  const [facts, setFacts] = useState<MemoryFact[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (busy) return;
    let active = true;
    setError('');
    void listFacts(characterId)
      .then((rows) => {
        if (active) setFacts(rows);
      })
      .catch(() => {
        if (active) setError('无法读取记忆，请检查 AI 服务。');
      });
    return () => {
      active = false;
    };
  }, [characterId, busy, refresh, sessionId]);

  async function remove(fact?: MemoryFact) {
    if (
      !window.confirm(
        fact
          ? '永久删除这条记忆？原聊天记录将保留。'
          : '删除当前对话的本地和服务端消息？长期记忆将保留。',
      )
    )
      return;
    setPending(true);
    try {
      if (fact) {
        await deleteFact(fact.id);
        setFacts((rows) => rows.filter((row) => row.id !== fact.id));
      } else {
        await clearConversation(characterId, sessionId);
        onNew();
      }
      setError('');
    } catch {
      setError('操作未确认，请检查 AI 服务后重试。');
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="setting-group">
      <h3>会话与记忆</h3>
      <div className="session-actions">
        <button type="button" className="ghost-button" disabled={busy || pending} onClick={onNew}>
          新建会话
        </button>
        <button
          type="button"
          className="danger-button"
          disabled={busy || pending}
          onClick={() => void remove()}
        >
          清空当前对话
        </button>
      </div>
      <p className="setting-note">
        新建会保留已保存的旧对话。清空仅删除本次对话。长期记忆跨会话保留，可单独删除。
      </p>
      {facts.map((fact) => (
        <div key={fact.id} className="setting-row memory-row">
          <span>
            {fact.kind === 'durable' || fact.sessionId === 'global' ? '长期' : '旧会话'} ·{' '}
            {fact.text}
          </span>
          <button
            type="button"
            className="ghost-button"
            disabled={pending || busy}
            onClick={() => void remove(fact)}
          >
            删除
          </button>
        </div>
      ))}
      {error ? (
        <p role="alert">
          {error}{' '}
          <button className="ghost-button" onClick={() => setRefresh((n) => n + 1)}>
            重试
          </button>
        </p>
      ) : (
        !facts.length && <p className="setting-note">暂无已保存记忆</p>
      )}
    </section>
  );
}
