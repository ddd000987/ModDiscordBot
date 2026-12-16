import electronUpdater from 'electron-updater';
import type { AppUpdateStatus } from '../shared/types.ts';

const { autoUpdater } = electronUpdater;

export const GITHUB_UPDATE_OWNER = 'ddd000987';
export const GITHUB_UPDATE_REPO = 'ModDiscordBot';

export interface AppUpdaterOptions {
  isPackaged: boolean;
  onStatusChange: (status: AppUpdateStatus) => void;
  onUpdateAvailable?: (version: string) => void;
  beforeQuitAndInstall: () => Promise<void>;
}

export class AppUpdaterController {
  private readonly options: AppUpdaterOptions;
  private status: AppUpdateStatus = { state: 'idle' };
  private availableVersion = '';
  private initialized = false;
  private installing = false;

  constructor(options: AppUpdaterOptions) {
    this.options = options;
    if (options.isPackaged) {
      this.setupAutoUpdater();
    }
  }

  getStatus(): AppUpdateStatus {
    return this.status;
  }

  async checkForUpdates(): Promise<AppUpdateStatus> {
    if (!this.options.isPackaged) {
      this.setStatus({ state: 'unsupported' });
      return this.status;
    }

    this.setStatus({ state: 'checking' });
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.setStatus({ state: 'error', message });
    }
    return this.status;
  }

  async downloadAndInstall(): Promise<AppUpdateStatus> {
    if (!this.options.isPackaged) {
      this.setStatus({ state: 'unsupported' });
      return this.status;
    }
    if (this.installing) {
      return this.status;
    }

    this.setStatus({
      state: 'downloading',
      version: this.availableVersion,
      percent: 0,
    });
    try {
      await autoUpdater.downloadUpdate();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.setStatus({ state: 'error', message });
    }
    return this.status;
  }

  private setupAutoUpdater(): void {
    if (this.initialized) return;
    this.initialized = true;

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: GITHUB_UPDATE_OWNER,
      repo: GITHUB_UPDATE_REPO,
    });

    autoUpdater.on('checking-for-update', () => {
      this.setStatus({ state: 'checking' });
    });

    autoUpdater.on('update-available', (info) => {
      this.availableVersion = info.version;
      this.setStatus({ state: 'available', version: info.version });
      this.options.onUpdateAvailable?.(info.version);
    });

    autoUpdater.on('update-not-available', () => {
      this.availableVersion = '';
      this.setStatus({ state: 'up-to-date' });
    });

    autoUpdater.on('download-progress', (progress) => {
      this.setStatus({
        state: 'downloading',
        version: this.availableVersion,
        percent: Math.max(0, Math.min(100, Math.round(progress.percent))),
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      this.availableVersion = info.version;
      this.setStatus({ state: 'downloaded', version: info.version });
      if (this.installing) return;
      this.installing = true;
      void (async () => {
        try {
          await this.options.beforeQuitAndInstall();
          autoUpdater.quitAndInstall(true, true);
        } catch (err) {
          this.installing = false;
          const message = err instanceof Error ? err.message : String(err);
          this.setStatus({ state: 'error', message });
        }
      })();
    });

    autoUpdater.on('error', (err) => {
      const message = err instanceof Error ? err.message : String(err);
      this.setStatus({ state: 'error', message });
    });
  }

  private setStatus(next: AppUpdateStatus): void {
    this.status = next;
    this.options.onStatusChange(next);
  }
}
