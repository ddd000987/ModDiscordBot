import type { BotState } from '@moddiscordbot/sdk';
import type { PluginInfo } from './protocol.ts';

/** Runtime API exposed by the headless bot to an interactive console. */
export interface HeadlessConsoleApi {
  getState(): BotState;
  getInviteUrl(): string | null;
  getPlugins(): PluginInfo[];
  shutdown(): Promise<void>;
}

export type HeadlessConsoleStarter = (api: HeadlessConsoleApi) => void;

let registeredStarter: HeadlessConsoleStarter | null = null;

/**
 * Register a callback invoked once the headless bot has loaded plugins.
 * Must be called before importing `@moddiscordbot/core/bot`.
 */
export function setHeadlessConsole(start: HeadlessConsoleStarter | null): void {
  registeredStarter = start;
}

export function getHeadlessConsole(): HeadlessConsoleStarter | null {
  return registeredStarter;
}
