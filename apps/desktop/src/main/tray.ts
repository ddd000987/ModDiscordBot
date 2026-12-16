import fs from 'node:fs';
import path from 'node:path';
import { app, Menu, nativeImage, Tray, type NativeImage } from 'electron';
import type { BotStatus } from '@moddiscordbot/sdk';
import { translate } from './i18n.ts';

export interface TrayControllerOptions {
  onOpenSettings: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onRestart: () => void;
  onQuit: () => void;
}

export interface TrayState {
  status: BotStatus;
  hasToken: boolean;
  language: string;
  pluginUpdatesCount?: number;
}

function resolveTrayIconsDir(): string {
  const candidates = [
    path.join(process.resourcesPath, 'tray'),
    path.join(app.getAppPath(), 'resources', 'tray'),
    path.resolve(import.meta.dirname, '..', '..', 'resources', 'tray'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'stopped.png'))) {
      return dir;
    }
  }
  return candidates[1];
}

export class TrayController {
  private readonly tray: Tray;
  private readonly options: TrayControllerOptions;
  private readonly iconsDir: string;
  private readonly iconCache = new Map<BotStatus, NativeImage>();
  private state: TrayState;

  constructor(initial: TrayState, options: TrayControllerOptions) {
    this.options = options;
    this.state = initial;
    this.iconsDir = resolveTrayIconsDir();
    this.tray = new Tray(this.getIcon(this.effectiveIconStatus(initial)));
    this.tray.on('click', () => {
      this.options.onOpenSettings();
    });
    this.refresh();
  }

  update(patch: Partial<TrayState>): void {
    this.state = { ...this.state, ...patch };
    this.refresh();
  }

  destroy(): void {
    this.tray.destroy();
  }

  private effectiveIconStatus(state: TrayState): BotStatus {
    if (!state.hasToken && state.status === 'stopped') {
      return 'stopped';
    }
    return state.status;
  }

  private getIcon(status: BotStatus): NativeImage {
    const cached = this.iconCache.get(status);
    if (cached) return cached;
    const iconPath = path.join(this.iconsDir, `${status}.png`);
    const image = nativeImage.createFromPath(iconPath);
    this.iconCache.set(status, image);
    return image;
  }

  private refresh(): void {
    const { status, hasToken, language } = this.state;
    const t = (key: string, vars?: Record<string, string | number>) =>
      translate(language, key, vars);

    this.tray.setImage(this.getIcon(this.effectiveIconStatus(this.state)));
    const statusLabel = t(`status.${status}`);
    const baseTooltip = t('tray.tooltip', { status: statusLabel });
    const updatesCount = this.state.pluginUpdatesCount ?? 0;
    const tooltip =
      updatesCount > 0
        ? `${baseTooltip}\n${t('tray.updatesAvailable', { count: updatesCount })}`
        : baseTooltip;
    this.tray.setToolTip(tooltip);

    const isConnectedOrConnecting = status === 'online' || status === 'connecting';

    const menu = Menu.buildFromTemplate([
      {
        label: t('tray.openSettings'),
        click: () => this.options.onOpenSettings(),
      },
      { type: 'separator' },
      isConnectedOrConnecting
        ? {
            label: t('tray.disconnect'),
            click: () => this.options.onDisconnect(),
          }
        : {
            label: t('tray.connect'),
            enabled: hasToken,
            click: () => this.options.onConnect(),
          },
      { type: 'separator' },
      {
        label: t('tray.restart'),
        click: () => this.options.onRestart(),
      },
      {
        label: t('tray.quit'),
        click: () => this.options.onQuit(),
      },
    ]);

    this.tray.setContextMenu(menu);
  }
}
