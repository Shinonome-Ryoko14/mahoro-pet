import type { SkinRef } from '@mahoro/protocol';

export interface SkinPickerProps {
  skins: SkinRef[];
  activeSkinId: string;
  onChange: (skinId: string) => void;
  disabled?: boolean;
}

export function SkinPicker({ skins, activeSkinId, onChange, disabled = false }: SkinPickerProps) {
  return (
    <div className="skin-picker" role="group" aria-label="Skin">
      {skins.map((skin) => (
        <button
          key={skin.id}
          type="button"
          className={skin.id === activeSkinId ? 'active' : ''}
          onClick={() => onChange(skin.id)}
          disabled={disabled}
          title={skin.displayName}
        >
          {skin.displayName.replace(/^Mahoro - /, '')}
        </button>
      ))}
    </div>
  );
}
