export const CRASH_RESTART_DELAY_MS = 3_000;
export const CRASH_WINDOW_MS = 60_000;

export interface CrashDecision {
  shouldRestart: boolean;
  delayMs: number;
}

/**
 * Policy for handling unexpected bot process exits:
 * - First crash: auto-restart once after 3 seconds.
 * - Second crash within 60 seconds of the previous crash: stop auto-restarting
 *   and remain in error state until the user manually clicks Retry.
 */
export class CrashPolicy {
  private lastCrashAt: number | null = null;
  private readonly restartDelayMs: number;
  private readonly crashWindowMs: number;

  constructor(
    restartDelayMs = CRASH_RESTART_DELAY_MS,
    crashWindowMs = CRASH_WINDOW_MS,
  ) {
    this.restartDelayMs = restartDelayMs;
    this.crashWindowMs = crashWindowMs;
  }

  onCrash(now = Date.now()): CrashDecision {
    const withinWindow =
      this.lastCrashAt !== null && now - this.lastCrashAt <= this.crashWindowMs;
    this.lastCrashAt = now;

    if (withinWindow) {
      return { shouldRestart: false, delayMs: 0 };
    }
    return { shouldRestart: true, delayMs: this.restartDelayMs };
  }

  reset(): void {
    this.lastCrashAt = null;
  }
}
