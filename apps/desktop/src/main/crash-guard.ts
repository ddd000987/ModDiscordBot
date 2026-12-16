import fs from 'node:fs';
import path from 'node:path';

export const STARTUP_STATE_FILE = 'startup-state.json';
export const HEALTHY_UPTIME_MS = 60_000;
export const CRASH_GUARD_THRESHOLD = 2;

export interface StartupState {
  /** Plugins installed, updated, or enabled since the last healthy run. */
  recentPlugins: string[];
  /** Number of unexpected bot crashes since the last healthy run. */
  crashCount: number;
  /** ISO timestamp of the last healthy run, or null if none yet. */
  lastHealthyAt: string | null;
}

export interface CrashGuardDecision {
  nextState: StartupState;
  pluginsToDisable: string[];
  shouldRestartBot: boolean;
}

export const EMPTY_STARTUP_STATE: StartupState = {
  recentPlugins: [],
  crashCount: 0,
  lastHealthyAt: null,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Pure policy: record plugins that were installed, updated, or enabled since
 * the last healthy run.
 */
export function recordRecentPlugins(
  state: StartupState,
  pluginIds: readonly string[],
): StartupState {
  const merged = new Set(state.recentPlugins);
  for (const id of pluginIds) {
    if (id.trim().length > 0) {
      merged.add(id.trim());
    }
  }
  return {
    ...state,
    recentPlugins: [...merged],
  };
}

/**
 * Pure policy: remove a plugin from the recent list (e.g., when manually
 * disabled or uninstalled by the user).
 */
export function removeRecentPlugin(state: StartupState, pluginId: string): StartupState {
  if (!state.recentPlugins.includes(pluginId)) {
    return state;
  }
  return {
    ...state,
    recentPlugins: state.recentPlugins.filter((id) => id !== pluginId),
  };
}

/**
 * Pure policy: mark the current run as healthy (bot sent `ready` and stayed up
 * for 60 seconds), clearing recent plugin suspects and crash count.
 */
export function markHealthyRun(
  state: StartupState,
  nowIso = new Date().toISOString(),
): StartupState {
  void state;
  return {
    recentPlugins: [],
    crashCount: 0,
    lastHealthyAt: nowIso,
  };
}

/**
 * Pure policy: evaluate a bot process crash.
 * If the bot has crashed twice before reaching a healthy run and there are
 * recently installed/updated/enabled plugins, return those plugins to disable
 * and instruct the host to restart the bot.
 */
export function evaluateCrashGuard(state: StartupState): CrashGuardDecision {
  const nextCrashCount = state.crashCount + 1;

  if (nextCrashCount >= CRASH_GUARD_THRESHOLD && state.recentPlugins.length > 0) {
    return {
      nextState: {
        ...state,
        recentPlugins: [],
        crashCount: 0,
      },
      pluginsToDisable: [...state.recentPlugins],
      shouldRestartBot: true,
    };
  }

  return {
    nextState: {
      ...state,
      crashCount: nextCrashCount,
    },
    pluginsToDisable: [],
    shouldRestartBot: false,
  };
}

export function loadStartupState(dataDir: string): StartupState {
  const filePath = path.join(dataDir, STARTUP_STATE_FILE);
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return { ...EMPTY_STARTUP_STATE, recentPlugins: [] };
    }
    const recentPlugins = Array.isArray(parsed.recentPlugins)
      ? parsed.recentPlugins.filter((item): item is string => typeof item === 'string' && item.length > 0)
      : [];
    const crashCount =
      typeof parsed.crashCount === 'number' && Number.isInteger(parsed.crashCount) && parsed.crashCount >= 0
        ? parsed.crashCount
        : 0;
    const lastHealthyAt = typeof parsed.lastHealthyAt === 'string' ? parsed.lastHealthyAt : null;
    return { recentPlugins, crashCount, lastHealthyAt };
  } catch {
    return { ...EMPTY_STARTUP_STATE, recentPlugins: [] };
  }
}

export function saveStartupState(dataDir: string, state: StartupState): void {
  fs.mkdirSync(dataDir, { recursive: true });
  const filePath = path.join(dataDir, STARTUP_STATE_FILE);
  fs.writeFileSync(filePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}
