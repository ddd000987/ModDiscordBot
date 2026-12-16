import fs from 'node:fs';
import path from 'node:path';

export interface AppPaths {
  data: string;
  plugins: string;
  logs: string;
}

/**
 * Resolve application data directories from `dataDir` or `MODDISCORDBOT_DATA`
 * and ensure they exist on disk.
 */
export function resolvePaths(dataDir = process.env.MODDISCORDBOT_DATA): AppPaths {
  if (!dataDir || dataDir.trim().length === 0) {
    throw new Error('MODDISCORDBOT_DATA environment variable is required');
  }

  const data = path.resolve(dataDir);
  const plugins = path.join(data, 'plugins');
  const logs = path.join(data, 'logs');

  fs.mkdirSync(data, { recursive: true });
  fs.mkdirSync(plugins, { recursive: true });
  fs.mkdirSync(logs, { recursive: true });

  return { data, plugins, logs };
}
