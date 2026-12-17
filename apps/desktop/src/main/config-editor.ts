import fs from 'node:fs';
import path from 'node:path';
import { Document, isMap, parseDocument } from 'yaml';

export const CONFIG_FILE = 'config.yml';

function parseExistingConfig(filePath: string, raw: string): Document | null {
  if (raw.trim() === '') {
    return null;
  }

  const parsed = parseDocument(raw);
  if (parsed.errors.length > 0) {
    throw new Error(`Invalid YAML in ${filePath}: ${parsed.errors[0].message}`);
  }
  if (parsed.contents === null) {
    return null;
  }
  if (!isMap(parsed.contents)) {
    throw new Error(`Invalid config in ${filePath}: expected a mapping at root`);
  }
  return parsed;
}

function writeFileAtomic(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  const tmpPath = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`,
  );
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // Ignore cleanup failure
    }
    throw err;
  }
}

/**
 * Update `plugins.<pluginId>.enabled` in `<dataDir>/config.yml` using the YAML
 * Document API so existing comments, formatting, and unrelated keys are preserved.
 */
export function setPluginEnabledInConfig(
  dataDir: string,
  pluginId: string,
  enabled: boolean,
): void {
  fs.mkdirSync(dataDir, { recursive: true });
  const filePath = path.join(dataDir, CONFIG_FILE);

  let raw = '';
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw err;
    }
  }

  const doc = parseExistingConfig(filePath, raw) ?? new Document({});

  doc.setIn(['plugins', pluginId, 'enabled'], enabled);
  writeFileAtomic(filePath, doc.toString());
}

/**
 * Remove `plugins.<pluginId>` from `<dataDir>/config.yml` while preserving
 * existing comments, formatting, and unrelated keys.
 */
export function removePluginFromConfig(dataDir: string, pluginId: string): void {
  const filePath = path.join(dataDir, CONFIG_FILE);
  let raw = '';
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return;
    }
    throw err;
  }

  const parsed = parseExistingConfig(filePath, raw);
  if (!parsed) {
    return;
  }

  if (parsed.hasIn(['plugins', pluginId])) {
    parsed.deleteIn(['plugins', pluginId]);
    writeFileAtomic(filePath, parsed.toString());
  }
}
