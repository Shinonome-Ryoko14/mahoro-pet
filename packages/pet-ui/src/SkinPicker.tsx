import type { SkinRef } from '@mahoro/protocol';

import { Icon } from './Art';
export function outfitName(skin: SkinRef) {
  const names: Record<string, string> = {
    casual_spring: '春日私服',
    school_winter_hs_2nd: '冬季校服',
    child_casual_spring: '幼年时光',
  };
  return names[skin.id] ?? skin.displayName.replace(/^Mahoro - /, '');
}
export interface SkinPickerProps {
  skins: SkinRef[];
  activeSkinId: string;
  onChange: (skinId: string) => void;
  disabled?: boolean;
}

export function SkinPicker({ skins, activeSkinId, onChange, disabled = false }: SkinPickerProps) {
  return (
    <div className="skin-picker" role="group" aria-label="换装">
      <Icon name="coat" />
      {skins.map((skin) => (
        <button
          key={skin.id}
          type="button"
          className={skin.id === activeSkinId ? 'active' : ''}
          onClick={() => onChange(skin.id)}
          disabled={disabled}
          aria-pressed={skin.id === activeSkinId}
          title={skin.displayName}
        >
          {outfitName(skin)}
        </button>
      ))}
    </div>
  );
}
