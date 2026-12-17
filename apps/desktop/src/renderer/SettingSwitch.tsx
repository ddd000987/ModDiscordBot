import { useTranslation } from 'react-i18next';
import { Icon } from './Icon.tsx';

const icons = { launchAtLogin: 'connect', autoConnect: 'auto', checkUpdates: 'refresh' } as const;

interface SettingSwitchProps {
  name: keyof typeof icons;
  checked: boolean;
  onChange: (checked: boolean) => Promise<void>;
}

export function SettingSwitch({ name, checked, onChange }: SettingSwitchProps) {
  const { t } = useTranslation();
  return (
    <label className="setting-row">
      <span className="tile"><Icon name={icons[name]} /></span>
      <span className="setting-info">
        <span className="setting-label">{t(`general.startup.${name}`)}</span>
        <span className="muted">{t(`general.startup.${name}Desc`)}</span>
      </span>
      <span className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={(event) => void onChange(event.target.checked)}
        />
        <span className="switch-track" />
      </span>
    </label>
  );
}
