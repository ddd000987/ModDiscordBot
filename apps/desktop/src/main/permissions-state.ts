import fs from 'node:fs';
import path from 'node:path';
import type { InstalledPlugin } from '../shared/types.ts';

export const PERMISSIONS_STATE_FILE = 'permissions-state.json';

export interface PermissionsState {
  lastOnlinePermissions: string[] | null;
}

export function collectEnabledPermissions(
  plugins: ReadonlyArray<Pick<InstalledPlugin, 'enabled' | 'invalidManifest' | 'permissions'>>,
): string[] {
  const perms = new Set<string>();
  for (const plugin of plugins) {
    if (!plugin.enabled || plugin.invalidManifest) continue;
    for (const perm of plugin.permissions ?? []) {
      perms.add(perm);
    }
  }
  return [...perms].sort();
}

export function hasAddedPermissions(
  lastOnline: readonly string[] | null,
  current: readonly string[],
): boolean {
  if (lastOnline === null) return false;
  const known = new Set(lastOnline);
  return current.some((perm) => !known.has(perm));
}

export function loadPermissionsState(dataDir: string): PermissionsState {
  const filePath = path.join(dataDir, PERMISSIONS_STATE_FILE);
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { lastOnlinePermissions: null };
    }
    const candidate = (parsed as Record<string, unknown>).lastOnlinePermissions;
    if (Array.isArray(candidate) && candidate.every((item) => typeof item === 'string')) {
      return { lastOnlinePermissions: [...candidate].sort() };
    }
    return { lastOnlinePermissions: null };
  } catch {
    return { lastOnlinePermissions: null };
  }
}

export function savePermissionsState(dataDir: string, state: PermissionsState): void {
  fs.mkdirSync(dataDir, { recursive: true });
  const filePath = path.join(dataDir, PERMISSIONS_STATE_FILE);
  fs.writeFileSync(filePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}
