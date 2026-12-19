import fs from 'node:fs';
import path from 'node:path';

export type LocaleMessages = Record<string, string>;

function loadLocalesFromDisk(): Record<string, LocaleMessages> {
  const dir = path.join(import.meta.dirname, 'locales');
  const result: Record<string, LocaleMessages> = {};
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const code = entry.name.slice(0, -'.json'.length);
    const raw = fs.readFileSync(path.join(dir, entry.name), 'utf8');
    result[code] = JSON.parse(raw) as LocaleMessages;
  }
  return result;
}

// Note: apps/server/scripts/build.mjs replaces this module at bundle time with
// static inline objects built from all files in apps/server/src/locales/*.json.
export const LOCALES: Record<string, LocaleMessages> = loadLocalesFromDisk();
