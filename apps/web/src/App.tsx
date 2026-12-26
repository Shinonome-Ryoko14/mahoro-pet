import { useCallback, useEffect, useRef, useState } from 'react';
import type { WheelEvent as ReactWheelEvent } from 'react';
import type { Character, ChatMessage, Emotion } from '@mahoro/protocol';
import type { BehaviorState } from '@mahoro/pet-core';
import {
  Blossom,
  Icon,
  Bubble,
  ChatPanel,
  ContextMenu,
  PetStage,
  SettingsPanel,
  SkinPicker,
} from '@mahoro/pet-ui';
import type { PetStageHandle } from '@mahoro/pet-ui';
import {
  checkAiService,
  ChatServiceError,
  streamChat,
  type ChatServiceStatus,
} from './api/ai-client.js';
import { loadCharacter, loadPack, type LoadedPack } from './lib/character.js';
import {
  clampScale,
  DESKTOP_SCALE_RANGE,
  readStoredScale,
  readStoredSkin,
  WEB_SCALE_RANGE,
  writeStoredScale,
  writeStoredSkin,
} from './lib/preferences.js';

import { MotionLab } from './MotionLab';
import { SessionSettings } from './SessionSettings';

const AI_POLL_MS = 30_000;

function nowIso(): string {
  return new Date().toISOString();
}

function loadStoredMessages(characterId: string): ChatMessage[] {
  try {
    const raw = localStorage.getItem(`mahoro.messages.${characterId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatMessage[];
    return Array.isArray(parsed) ? parsed.slice(-80) : [];
  } catch {
    return [];
  }
}

export function App() {
  const bridge = typeof window !== 'undefined' ? window.mahoroDesktop : undefined;
  const isElectron = Boolean(bridge);
  const scaleRange = isElectron ? DESKTOP_SCALE_RANGE : WEB_SCALE_RANGE;

  const [character, setCharacter] = useState<Character | null>(null);
  const [skinId, setSkinId] = useState<string>('');
  const [loaded, setLoaded] = useState<LoadedPack | null>(null);
  const [modelReady, setModelReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [bubble, setBubble] = useState<{ text: string; streaming: boolean; emotion: Emotion }>({
    text: '',
    streaming: false,
    emotion: 'neutral',
  });
  const [ai, setAi] = useState<ChatServiceStatus>({ online: false });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showChat, setShowChat] = useState(() => !window.mahoroDesktop);
  const [toolbarOpen, setToolbarOpen] = useState(() => !window.mahoroDesktop);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [scale, setScale] = useState(() => readStoredScale(localStorage, scaleRange));
  const [preferencesHydrated, setPreferencesHydrated] = useState(() => !bridge);
  const [clickThrough, setClickThrough] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [labOpen, setLabOpen] = useState(false);
  const [debug, setDebug] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [state, setState] = useState<BehaviorState>('idle');
  const [progress, setProgress] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const petRef = useRef<PetStageHandle>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mouthTimerRef = useRef<number | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);
  const [sessionId, setSessionId] = useState('');
  const [fallback, setFallback] = useState(false);
  const lastAppliedScale = useRef(scale);
  const wheelLockRef = useRef(0);

  // Load the character manifest once.
  useEffect(() => {
    let cancelled = false;
    loadCharacter('mahoro')
      .then((manifest) => {
        if (cancelled) return;
        const sessionKey = 'mahoro.session.' + manifest.id;
        const id = localStorage.getItem(sessionKey) || 'mahoro-' + crypto.randomUUID();
        localStorage.setItem(sessionKey, id);
        setSessionId(id);
        setCharacter(manifest);
        const saved = readStoredSkin(localStorage, manifest.id);
        const exists = manifest.skins.some((skin) => skin.id === saved);
        const fallback = manifest.skins.find((skin) => skin.default) ?? manifest.skins[0];
        setSkinId(exists && saved ? saved : (fallback?.id ?? ''));
        setMessages(loadStoredMessages(manifest.id));
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load the selected pack.
  useEffect(() => {
    if (!character || !skinId) return;
    let cancelled = false;
    const abort = new AbortController();
    setLabOpen(false);
    setModelReady(false);
    setProgress(0);
    setWarnings([]);
    loadPack(character, skinId, abort.signal)
      .then((value) => {
        if (!cancelled) setLoaded(value);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [character, skinId]);

  // AI health polling.
  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    const poll = async () => {
      const status = await checkAiService();
      if (!cancelled) setAi(status);
      if (!cancelled) timer = window.setTimeout(poll, AI_POLL_MS);
    };
    void poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  // Persist messages (per character) and settings.
  useEffect(() => {
    if (!character) return;
    localStorage.setItem(`mahoro.messages.${character.id}`, JSON.stringify(messages.slice(-80)));
  }, [character, messages]);

  useEffect(() => {
    if (character && skinId) writeStoredSkin(localStorage, character.id, skinId);
  }, [character, skinId]);

  // Persist the UI scale for both the browser preview and the desktop shell. Wait until the
  // desktop settings have been read, otherwise the initial value could overwrite the saved one.
  useEffect(() => {
    if (!preferencesHydrated) return;
    writeStoredScale(localStorage, scale, scaleRange);
    void bridge?.saveSetting('scale', scale);
  }, [bridge, preferencesHydrated, scale, scaleRange]);

  // Sync window flags and the saved scale from the desktop main process. Restoring the scale
  // updates `lastAppliedScale` first so the window is not resized again on startup.
  useEffect(() => {
    if (!bridge) return;
    let cancelled = false;
    void Promise.all([
      bridge.loadSetting<boolean>('clickThrough'),
      bridge.loadSetting<boolean>('alwaysOnTop'),
      bridge.loadSetting<number>('scale'),
    ])
      .then(([savedClickThrough, savedAlwaysOnTop, savedScale]) => {
        if (cancelled) return;
        if (typeof savedClickThrough === 'boolean') setClickThrough(savedClickThrough);
        if (typeof savedAlwaysOnTop === 'boolean') setAlwaysOnTop(savedAlwaysOnTop);
        if (typeof savedScale === 'number' && Number.isFinite(savedScale)) {
          const restored = clampScale(savedScale, DESKTOP_SCALE_RANGE);
          lastAppliedScale.current = restored;
          setScale(restored);
        }
        setPreferencesHydrated(true);
      })
      .catch(() => {
        if (!cancelled) setPreferencesHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, [bridge]);

  // In the desktop shell, scaling means resizing the window (not CSS transform). The pet's
  // feet stay anchored while the window grows around it.
  useEffect(() => {
    if (!bridge) return;
    if (lastAppliedScale.current === scale) return;
    lastAppliedScale.current = scale;
    const timer = window.setTimeout(() => {
      bridge.send({
        type: 'window.setSize',
        width: Math.round(460 * scale),
        height: Math.round(820 * scale),
        anchor: 'bottom-center',
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [bridge, scale]);

  // In the desktop shell, follow the global cursor (30Hz). Falls back to the local pointer on
  // Wayland, where the bridge returns null.
  useEffect(() => {
    if (!bridge) return;
    let timer = 0;
    let cancelled = false;
    let lastMove = performance.now();
    let lastX = NaN,
      lastY = NaN;
    const poll = async () => {
      if (cancelled) return;
      if (!document.hidden) {
        const cursor = await bridge.getGlobalMouse().catch(() => null);
        const canvas = document.querySelector<HTMLCanvasElement>('.pet-canvas');
        if (cursor && canvas && !cancelled) {
          if (cursor.x !== lastX || cursor.y !== lastY) {
            lastX = cursor.x;
            lastY = cursor.y;
            lastMove = performance.now();
          }
          const rect = canvas.getBoundingClientRect();
          const centerX = window.screenX + rect.left + rect.width / 2;
          const centerY = window.screenY + rect.top + rect.height / 2;
          const nx = (cursor.x - centerX) / (window.screen.width * 0.35);
          const ny = -(cursor.y - centerY) / (window.screen.height * 0.35);
          petRef.current?.setGlobalPointer(nx, ny);
        }
      }
      if (!cancelled)
        timer = window.setTimeout(
          poll,
          document.hidden ? 500 : performance.now() - lastMove > 2000 ? 100 : 33,
        );
    };
    void poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [bridge]);

  // Debug hook used by the headless smoke test and the settings panel.
  useEffect(() => {
    window.__mahoroDebug = () => petRef.current?.getDebug() ?? null;
    return () => {
      delete window.__mahoroDebug;
    };
  }, []);

  // Desktop bridge: platform class + tray events.
  useEffect(() => {
    if (!bridge) return;
    document.body.classList.add('electron');
    bridge.send({ type: 'window.setAlwaysOnTop', enabled: alwaysOnTop });
    const unsubscribe = bridge.onEvent((event) => {
      if (event.type === 'tray.clickThroughChanged') {
        setClickThrough(event.enabled);
      }
      if (event.type === 'shortcut.stopSpeaking') stopSpeaking();
      if (event.type === 'tray.openSettings') {
        setSettingsOpen(true);
        setToolbarOpen(true);
      }
      if (event.type === 'tray.toggleChat') setShowChat((value) => !value);
      if (event.type === 'window.reset') setScale(1);
      if (event.type === 'tray.toggleVisibility') {
        bridge.send({ type: 'window.show' });
      }
    });
    return () => {
      unsubscribe();
      document.body.classList.remove('electron');
    };
  }, [bridge, alwaysOnTop]);

  useEffect(() => {
    return () => {
      if (mouthTimerRef.current) window.clearInterval(mouthTimerRef.current);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(null), 3500);
  }, []);

  const startMouthAnimation = useCallback(() => {
    if (mouthTimerRef.current) window.clearInterval(mouthTimerRef.current);
    const started = performance.now();
    mouthTimerRef.current = window.setInterval(() => {
      const t = (performance.now() - started) / 1000;
      const value = 0.12 + 0.5 * Math.abs(Math.sin(t * 11)) * (0.6 + 0.4 * Math.sin(t * 0.7));
      petRef.current?.setMouthOpen(Math.min(0.85, value));
    }, 70);
  }, []);

  const stopMouthAnimation = useCallback(() => {
    if (mouthTimerRef.current) window.clearInterval(mouthTimerRef.current);
    mouthTimerRef.current = null;
    petRef.current?.setMouthOpen(0);
  }, []);

  const stopSpeaking = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    stopMouthAnimation();
    petRef.current?.stopSpeaking();
    setBusy(false);
    setBubble((current) => ({ ...current, streaming: false }));
  }, [stopMouthAnimation]);

  const armBubbleTimeout = useCallback(() => {
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => {
      setBubble((current) => (current.streaming ? current : { ...current, text: '' }));
    }, 15000);
  }, []);

  const sendMessage = useCallback(
    async (text: string) => {
      if (!character || busy) return;
      const userMessage: ChatMessage = { role: 'user', content: text, createdAt: nowIso() };
      setMessages([...messages, userMessage]);
      setBusy(true);
      setBubble({ text: '', streaming: true, emotion: 'neutral' });
      setFallback(false);
      let speaking = false;
      let controlled = false;
      let completed = false;

      const controller = new AbortController();
      abortRef.current = controller;
      let assistant = '';
      let finalEmotion: Emotion = 'neutral';

      try {
        const stream = streamChat(
          {
            characterId: character.id,
            sessionId,
            message: text,
            ...(skinId ? { skinId } : {}),
            history: messages.slice(-20),
          },
          controller.signal,
        );
        for await (const event of stream) {
          if (controller.signal.aborted) return;
          if (event.type === 'meta') {
            controlled = true;
            setFallback(Boolean(event.fallback));
            finalEmotion = event.emotion;
            setBubble((current) => ({ ...current, emotion: event.emotion }));
            petRef.current?.applyControl(event.emotion, event.gesture, event.intensity);
          } else if (event.type === 'delta') {
            if (!speaking && event.text.trim()) {
              speaking = true;
              petRef.current?.startSpeaking();
              startMouthAnimation();
            }
            assistant += event.text;
            setBubble((current) => ({ ...current, text: current.text + event.text }));
          } else if (event.type === 'done') {
            completed = true;
            assistant = event.text || assistant;
            finalEmotion = event.emotion;
            setBubble({ text: assistant, streaming: false, emotion: event.emotion });
            if (!controlled)
              petRef.current?.applyControl(event.emotion, event.gesture, event.intensity);
          } else if (event.type === 'error') {
            throw new ChatServiceError(event.message);
          }
        }

        if (controller.signal.aborted) return;
        const reply = assistant.trim();
        if (!completed) throw new ChatServiceError('回复中断');
        if (!reply) throw new ChatServiceError('empty reply from model');
        setMessages((current) => [
          ...current,
          { role: 'assistant', content: reply, createdAt: nowIso() },
        ]);
        setBubble({ text: reply, streaming: false, emotion: finalEmotion });
        armBubbleTimeout();
      } catch (error) {
        if (controller.signal.aborted) return;
        if ((error as Error).name === 'AbortError') {
          setBubble((current) => ({ ...current, streaming: false }));
        } else {
          const detail =
            error instanceof ChatServiceError
              ? `${error.message}。请先运行 \`pnpm dev:ai\`，或在 .env 中配置 DeepSeek。`
              : `聊天服务出错：${(error as Error).message}`;
          setAi({ online: false });
          setBubble({ text: detail, streaming: false, emotion: 'sad' });

          showToast('对话服务暂不可用');
        }
      } finally {
        if (abortRef.current === controller) {
          stopMouthAnimation();
          petRef.current?.stopSpeaking();
          setBusy(false);
          abortRef.current = null;
          setBubble((current) => ({ ...current, streaming: false }));
        }
      }
    },
    [
      armBubbleTimeout,
      busy,
      character,
      messages,
      sessionId,
      showToast,
      skinId,
      startMouthAnimation,
      stopMouthAnimation,
    ],
  );

  const handlePetWheel = (event: ReactWheelEvent<HTMLElement>) => {
    if (!character || character.skins.length < 2) return;
    const delta = event.deltaY || event.deltaX;
    if (!delta) return;
    const direction = delta > 0 ? 1 : -1;
    const now = Date.now();
    if (now - wheelLockRef.current < 320) return;
    wheelLockRef.current = now;
    const index = Math.max(
      0,
      character.skins.findIndex((skin) => skin.id === skinId),
    );
    const next =
      character.skins[(index + direction + character.skins.length) % character.skins.length];
    if (!next) return;
    setSkinId(next.id);
    showToast('已换装');
  };

  const handleModelReady = useCallback(() => {
    setModelReady(true);
    const greeting = character?.greeting;
    if (mouthTimerRef.current) petRef.current?.startSpeaking();
    if (greeting && messages.length === 0) {
      setBubble({ text: greeting, streaming: false, emotion: 'happy' });
      petRef.current?.applyControl('happy', 'smile', 0.6);
      armBubbleTimeout();
    }
  }, [armBubbleTimeout, character, messages.length]);

  const toggleClickThrough = useCallback(
    (enabled: boolean) => {
      if (!bridge) {
        showToast('Click-through is only available in the desktop shell');
        return;
      }
      bridge.send({ type: 'window.setClickThrough', enabled });
      setClickThrough(enabled);
    },
    [bridge, showToast],
  );

  const toggleAlwaysOnTop = useCallback(
    (enabled: boolean) => {
      setAlwaysOnTop(enabled);
      bridge?.send({ type: 'window.setAlwaysOnTop', enabled });
    },
    [bridge],
  );

  const newChat = () => {
    if (!character || busy) return;
    const id = 'mahoro-' + crypto.randomUUID();
    localStorage.setItem('mahoro.session.' + character.id, id);
    setSessionId(id);
    localStorage.removeItem('mahoro.messages.' + character.id);
    setMessages([]);
    setFallback(false);
    setBubble({ text: '', streaming: false, emotion: 'neutral' });
  };

  if (loadError) {
    return (
      <div className="fatal">
        <h1>Mahoro could not start</h1>
        <p>{loadError}</p>
        <p>
          Did you run <code>pnpm import:models</code>? The character packs live in{' '}
          <code>characters/</code> and are not committed.
        </p>
      </div>
    );
  }

  const preview = labOpen && modelReady ? petRef.current?.preview() : null;
  const aiLabel = ai.online ? (ai.mock ? '模拟对话' : `AI ${ai.provider ?? 'online'}`) : '离线';

  return (
    <div
      className={`app ${isElectron ? 'is-electron' : ''} ${showChat && !preview ? '' : 'chat-hidden'} ${preview ? 'previewing' : ''} ${
        toolbarOpen ? 'toolbar-open' : 'toolbar-closed'
      }`}
    >
      <div className="wallpaper" aria-hidden="true" />
      <header className="topbar">
        <div className="brand">
          <Blossom />
          <div>
            <strong>Mahoro</strong>
          </div>
        </div>
        <div className="topbar-actions">
          <span className={`ai-status ${ai.online ? (ai.mock ? 'mock' : 'online') : 'offline'}`}>
            {aiLabel}
          </span>
          {character && (
            <SkinPicker
              skins={character.skins}
              activeSkinId={skinId}
              onChange={setSkinId}
              disabled={!modelReady && Boolean(loaded)}
            />
          )}
          <button
            type="button"
            className="icon-button"
            onClick={() => setShowChat((value) => !value)}
            aria-label={showChat ? 'Hide chat' : 'Show chat'}
            aria-pressed={showChat}
            title={showChat ? '收起对话' : '打开对话'}
          >
            <Icon name="chat" />
          </button>
          <button
            type="button"
            className="icon-button"
            title="偏好设置"
            aria-label="偏好设置"
            onClick={() => setSettingsOpen(true)}
          >
            <Icon name="settings" />
          </button>
        </div>
      </header>

      {isElectron && (
        <button
          type="button"
          className="floating-menu-button"
          onClick={() => setToolbarOpen((value) => !value)}
          onContextMenu={(event) => {
            event.preventDefault();
            setContextMenu({ x: event.clientX, y: event.clientY });
          }}
          title={toolbarOpen ? '收起菜单' : '展开菜单'}
          aria-label={toolbarOpen ? 'Hide menu' : 'Show menu'}
        >
          {toolbarOpen ? <Icon name="close" /> : <Blossom />}
        </button>
      )}

      <main className="layout">
        <section
          className="pet-column"
          onContextMenu={(event) => {
            event.preventDefault();
            setContextMenu({ x: event.clientX, y: event.clientY });
          }}
          onWheel={handlePetWheel}
        >
          {loaded ? (
            <PetStage
              bubble={
                <div className="bubble-slot">
                  {fallback && bubble.text && (
                    <small role="status">AI 连接失败 · 本次为模拟回复</small>
                  )}
                  <Bubble
                    text={bubble.text}
                    streaming={bubble.streaming}
                    emotion={bubble.emotion}
                    visible={Boolean(bubble.text || bubble.streaming)}
                  />
                </div>
              }
              ref={petRef}
              pack={loaded.pack}
              packBaseUrl={loaded.baseUrl}
              shaderPath={`${import.meta.env.BASE_URL}shaders/`}
              scale={isElectron ? 1 : scale}
              onStateChange={setState}
              onProgress={(_message, value) => setProgress(value)}
              onWarnings={setWarnings}
              onError={(message) => setLoadError(message)}
              onReady={handleModelReady}
              onDragWindow={
                bridge ? (dx, dy) => bridge.send({ type: 'window.dragBy', dx, dy }) : undefined
              }
            />
          ) : (
            <div className="pet-placeholder">
              <div className="spinner" />
              <p>loading skin…</p>
            </div>
          )}
          {!modelReady && loaded && (
            <div className="progress-line" aria-label="model load progress">
              <span style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          )}
          {modelReady && (
            <p className="hint">
              <Icon name="leaf" />
              轻触互动 · 滚轮换装 · 右键菜单
            </p>
          )}
        </section>

        <ChatPanel
          status={aiLabel}
          onClose={() => setShowChat(false)}
          onStop={stopSpeaking}
          streamingText={bubble.streaming ? bubble.text : ''}
          messages={messages}
          busy={busy}
          disabled={!modelReady}
          onSend={(text) => void sendMessage(text)}
        />
      </main>

      {busy && !showChat && (
        <button type="button" className="stop-button" onClick={stopSpeaking}>
          停止回复
        </button>
      )}

      {toast && <div className="toast">{toast}</div>}

      <ContextMenu
        open={contextMenu !== null}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        skins={character?.skins ?? []}
        activeSkinId={skinId}
        showChat={showChat}
        clickThrough={clickThrough}
        alwaysOnTop={alwaysOnTop}
        isElectron={isElectron}
        onSelectSkin={(nextSkin) => {
          setSkinId(nextSkin);
          const skin = character?.skins.find((entry) => entry.id === nextSkin);
          if (skin) showToast('已换装');
        }}
        onToggleChat={() => setShowChat((value) => !value)}
        onOpenSettings={() => {
          setSettingsOpen(true);
          setToolbarOpen(true);
        }}
        onToggleClickThrough={() => toggleClickThrough(!clickThrough)}
        onToggleAlwaysOnTop={() => toggleAlwaysOnTop(!alwaysOnTop)}
        onResetWindow={() => {
          setScale(1);
          bridge?.send({ type: 'window.reset' });
        }}
        onHide={() => bridge?.send({ type: 'window.hide' })}
        onQuit={() => bridge?.send({ type: 'app.quit' })}
        onClose={() => setContextMenu(null)}
      />

      {preview && <MotionLab model={preview} close={() => setLabOpen(false)} />}
      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)}>
        <section className="setting-group">
          <h3>外观与窗口</h3>
          <label className="setting-row">
            <span>角色大小</span>
            <input
              type="range"
              min={scaleRange.min}
              max={scaleRange.max}
              step={0.05}
              value={scale}
              onChange={(event) => setScale(Number(event.target.value))}
            />
            <output>{scale.toFixed(2)}×</output>
          </label>
          <button
            type="button"
            className="ghost-button"
            onClick={() => {
              setScale(1);
              bridge?.send({ type: 'window.reset' });
            }}
            disabled={!isElectron}
          >
            重置窗口位置
          </button>
          <label className="setting-row">
            <span>始终置顶</span>
            <input
              type="checkbox"
              checked={alwaysOnTop}
              onChange={(event) => toggleAlwaysOnTop(event.target.checked)}
              disabled={!isElectron}
            />
          </label>
          <label className="setting-row">
            <span>鼠标穿透</span>
            <input
              type="checkbox"
              checked={clickThrough}
              onChange={(event) => toggleClickThrough(event.target.checked)}
              disabled={!isElectron}
            />
          </label>
          {!isElectron && <p className="setting-note">桌面版支持置顶与鼠标穿透。</p>}
        </section>

        <section className="setting-group">
          <h3>动作与表情</h3>
          <button
            type="button"
            className="ghost-button"
            disabled={!modelReady}
            onClick={() => {
              setSettingsOpen(false);
              setLabOpen(true);
            }}
          >
            打开动作实验室
          </button>
          <label className="setting-row">
            <span>显示模型参数</span>
            <input
              type="checkbox"
              checked={debug}
              onChange={(event) => setDebug(event.target.checked)}
            />
          </label>

          {debug && (
            <p className="setting-note">
              服装 {skinId || '—'} · 状态 {state} · 会话 {sessionId.slice(-8)}
            </p>
          )}
        </section>

        {character && (
          <SessionSettings
            characterId={character.id}
            sessionId={sessionId}
            busy={busy}
            onNew={newChat}
          />
        )}
        {warnings.length > 0 && (
          <section className="setting-group">
            <h3>模型提示</h3>
            <ul className="warning-list">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </section>
        )}

        {debug && loaded && (
          <section className="setting-group">
            <h3>模型详情</h3>
            <dl className="debug-grid">
              <dt>id</dt>
              <dd>{loaded.pack.id}</dd>
              <dt>canvas</dt>
              <dd>
                {loaded.pack.canvas.width}×{loaded.pack.canvas.height}
              </dd>
              <dt>actions</dt>
              <dd>{Object.keys(loaded.pack.actions).join(', ')}</dd>
              <dt>emotions</dt>
              <dd>{Object.keys(loaded.pack.expressions).join(', ')}</dd>
              <dt>parameters</dt>
              <dd>
                {Object.entries(loaded.pack.parameters)
                  .map(([slot, id]) => `${slot}=${id}`)
                  .join(', ')}
              </dd>
              <dt>capabilities</dt>
              <dd>{loaded.capabilities ? 'generated' : 'missing'}</dd>
            </dl>
          </section>
        )}

        <section className="setting-group">
          <h3>运行环境</h3>
          <dl className="debug-grid">
            <dt>客户端</dt>
            <dd>{isElectron ? '桌面版' : '网页预览'}</dd>
            <dt>鼠标穿透</dt>
            <dd>{isElectron ? (clickThrough ? '开启' : '关闭') : '不适用'}</dd>
            <dt>AI</dt>
            <dd>{ai.online ? `${ai.provider ?? '?'} / ${ai.model ?? '?'}` : '离线'}</dd>
          </dl>
        </section>
      </SettingsPanel>
    </div>
  );
}
