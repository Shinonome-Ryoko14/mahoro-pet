import type { ReactNode } from 'react';

export interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function SettingsPanel({ open, onClose, children }: SettingsPanelProps) {
  if (!open) return null;
  return (
    <div className="settings-backdrop" onClick={onClose} role="presentation">
      <section
        className="settings-panel"
        onClick={(event) => event.stopPropagation()}
        aria-label="Settings"
      >
        <header>
          <h2>Settings</h2>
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
