import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

/**
 * Prepare `env` for the bot when it runs on a hosting panel:
 * load `<baseDir>/.env` (without overriding variables the panel already set),
 * keep data in `<baseDir>/data` and turn on low-memory mode unless told otherwise.
 */
export function prepareEnvironment(baseDir: string, env: NodeJS.ProcessEnv = process.env): void {
  const envFile = path.join(baseDir, '.env');
  if (fs.existsSync(envFile)) {
    const values = parseEnv(fs.readFileSync(envFile, 'utf8'));
    for (const [key, value] of Object.entries(values)) {
      if (env[key] === undefined && value !== undefined) {
        env[key] = value;
      }
    }
  }

  env.MODDISCORDBOT_DATA ||= path.join(baseDir, 'data');
  env.MODDISCORDBOT_LOW_MEMORY ||= '1';
}
