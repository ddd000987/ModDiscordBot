/**
 * Messages between the host (Electron main process, or the dev script) and the bot process.
 * Both sides exchange plain JSON-serializable objects.
 */
import type { BotState } from '@moddiscordbot/sdk';

export type HostMessage =
  /** Log in with this token. */
  | { type: 'start'; token: string }
  /** Log out; the process keeps running. */
  | { type: 'stop' }
  /** Log out, unload every plugin, then exit with code 0. */
  | { type: 'shutdown' }
  /** Ask for an invite URL; answered with `invite`. */
  | { type: 'invite' };

export type PluginState = 'active' | 'pending' | 'failed' | 'disabled';

export interface PluginInfo {
  id: string;
  version: string;
  state: PluginState;
  /** Why the plugin failed or is pending (missing dependency, load error...). */
  error?: string;
}

export type BotMessage =
  /** Sent once all plugins are loaded and the bot can accept `start`. */
  | { type: 'ready'; plugins: PluginInfo[]; configError?: string }
  | { type: 'state'; state: BotState }
  | { type: 'plugins'; plugins: PluginInfo[] }
  | { type: 'invite'; url: string | null }
  | { type: 'log'; level: 'debug' | 'info' | 'warn' | 'error'; scope: string; message: string };
