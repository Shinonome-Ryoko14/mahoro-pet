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
    <label className="skin-picker">
      <Icon name="coat" />
      <select
        aria-label="换装"
        disabled={disabled}
        value={activeSkinId}
        onChange={(event) => onChange(event.target.value)}
      >
        {skins.map((skin) => (
          <option key={skin.id} value={skin.id}>
            {outfitName(skin)}
          </option>
        ))}
      </select>
    </label>
  );
}
