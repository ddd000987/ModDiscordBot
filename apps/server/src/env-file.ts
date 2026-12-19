import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { parsePluginList } from './plugins.ts';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Set or update a single `KEY=value` entry in a `.env` file while preserving
 * all other lines, comments, blank lines, line endings, and order.
 * Appends the entry if missing; creates the file if absent.
 */
export function setEnvValue(filePath: string, key: string, value: string): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const newLine = `${key}=${value}`;
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, `${newLine}\n`, 'utf8');
    return;
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const hadTrailingNewline = raw.endsWith('\n');
  const lines = raw.split(/\r?\n/);
  if (hadTrailingNewline) {
    lines.pop();
  }

  const pattern = new RegExp(`^\\s*${escapeRegExp(key)}\\s*=`);
  let replaced = false;
  for (let i = 0; i < lines.length; i += 1) {
    if (pattern.test(lines[i]!)) {
      lines[i] = newLine;
      replaced = true;
      break;
    }
  }

  if (!replaced) {
    if (lines.length === 1 && lines[0] === '') {
      lines[0] = newLine;
    } else {
      lines.push(newLine);
    }
  }

  const content = `${lines.join(eol)}${hadTrailingNewline || !replaced ? eol : ''}`;
  fs.writeFileSync(filePath, content, 'utf8');
}

/**
 * Add or remove a plugin ID in the `PLUGINS` entry of a `.env` file.
 * Preserves existing order, avoids duplicates, and writes a comma-separated list.
 */
export function updatePluginsEnv(
  filePath: string,
  action: 'add' | 'remove',
  pluginId: string,
): string[] {
  const normalizedId = pluginId.trim().toLowerCase();
  let existingRaw: string | undefined;

  if (fs.existsSync(filePath)) {
    const parsed = parseEnv(fs.readFileSync(filePath, 'utf8'));
    existingRaw = parsed.PLUGINS;
  }

  const ids = parsePluginList(existingRaw);
  const index = ids.indexOf(normalizedId);

  if (action === 'add' && normalizedId && index === -1) {
    ids.push(normalizedId);
  } else if (action === 'remove' && index !== -1) {
    ids.splice(index, 1);
  }

  setEnvValue(filePath, 'PLUGINS', ids.join(','));
  return ids;
}
