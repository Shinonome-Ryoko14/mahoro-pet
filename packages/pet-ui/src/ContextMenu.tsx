import { outfitName } from './SkinPicker';
import { useEffect } from 'react';
import type { SkinRef } from '@mahoro/protocol';

export interface ContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  skins: SkinRef[];
  activeSkinId: string;
  showChat: boolean;
  clickThrough: boolean;
  alwaysOnTop: boolean;
  isElectron: boolean;
  onSelectSkin: (skinId: string) => void;
  onToggleChat: () => void;
  onOpenSettings: () => void;
  onToggleClickThrough: () => void;
  onToggleAlwaysOnTop: () => void;
  onResetWindow: () => void;
  onHide: () => void;
  onQuit: () => void;
  onClose: () => void;
}

export function ContextMenu(props: ContextMenuProps) {
  const { open, onClose } = props;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const left = Math.max(8, Math.min(props.x, window.innerWidth - 250));
  const top = Math.max(8, Math.min(props.y, window.innerHeight - 420));
  const run = (action: () => void) => {
    action();
    onClose();
  };

  return (
    <div className="context-menu-layer" onPointerDown={onClose} role="presentation">
      <div
        className="context-menu"
        style={{ left, top }}
        onPointerDown={(event) => event.stopPropagation()}
        role="menu"
        aria-label="Pet menu"
      >
        <div className="context-menu-section">
          <span className="context-menu-label">换装</span>
          {props.skins.map((skin) => (
            <button
              key={skin.id}
              type="button"
              className={`context-menu-item ${skin.id === props.activeSkinId ? 'checked' : ''}`}
              onClick={() => run(() => props.onSelectSkin(skin.id))}
              title={skin.displayName}
              role="menuitemradio"
              aria-checked={skin.id === props.activeSkinId}
            >
              <span className="context-menu-check">
                {skin.id === props.activeSkinId ? '✓' : ''}
              </span>
              {outfitName(skin)}
            </button>
          ))}
        </div>

        <div className="context-menu-divider" />

        <button type="button" className="context-menu-item" onClick={() => run(props.onToggleChat)}>
          <span className="context-menu-check">{props.showChat ? '✓' : ''}</span>
          显示对话
        </button>
        <button
          type="button"
          className="context-menu-item"
          onClick={() => run(props.onOpenSettings)}
        >
          <span className="context-menu-check" />
          偏好设置
        </button>

        <div className="context-menu-divider" />

        <button
          type="button"
          className="context-menu-item"
          onClick={() => run(props.onToggleClickThrough)}
          disabled={!props.isElectron}
        >
          <span className="context-menu-check">{props.clickThrough ? '✓' : ''}</span>
          鼠标穿透
        </button>
        <button
          type="button"
          className="context-menu-item"
          onClick={() => run(props.onToggleAlwaysOnTop)}
          disabled={!props.isElectron}
        >
          <span className="context-menu-check">{props.alwaysOnTop ? '✓' : ''}</span>
          始终置顶
        </button>
        <button
          type="button"
          className="context-menu-item"
          onClick={() => run(props.onResetWindow)}
          disabled={!props.isElectron}
        >
          <span className="context-menu-check" />
          重置窗口
        </button>

        <div className="context-menu-divider" />

        <button
          type="button"
          className="context-menu-item"
          onClick={() => run(props.onHide)}
          disabled={!props.isElectron}
        >
          <span className="context-menu-check" />
          隐藏
        </button>
        <button
          type="button"
          className="context-menu-item danger"
          onClick={() => run(props.onQuit)}
          disabled={!props.isElectron}
        >
          <span className="context-menu-check" />
          退出
        </button>
      </div>
    </div>
  );
}
