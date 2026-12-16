import fs from 'node:fs';
import path from 'node:path';
import { Document, isMap, parseDocument } from 'yaml';

export const CONFIG_FILE = 'config.yml';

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

  const parsed = parseDocument(raw);
  const doc: Document = isMap(parsed.contents) ? parsed : new Document({});

  doc.setIn(['plugins', pluginId, 'enabled'], enabled);
  fs.writeFileSync(filePath, doc.toString(), 'utf8');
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

  const parsed = parseDocument(raw);
  if (!isMap(parsed.contents)) {
    return;
  }

  if (parsed.hasIn(['plugins', pluginId])) {
    parsed.deleteIn(['plugins', pluginId]);
    fs.writeFileSync(filePath, parsed.toString(), 'utf8');
  }
}
