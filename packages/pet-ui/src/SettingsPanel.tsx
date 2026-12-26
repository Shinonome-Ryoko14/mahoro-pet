import { useEffect, type ReactNode } from 'react';

export interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function SettingsPanel({ open, onClose, children }: SettingsPanelProps) {
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="settings-backdrop" onClick={onClose} role="presentation">
      <section
        className="settings-panel"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-label="偏好设置"
      >
        <header>
          <h2>偏好设置</h2>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close settings"
          >
            ×
          </button>
        </header>
        <div className="settings-body">{children}</div>
      </section>
    </div>
  );
}
