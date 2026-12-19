import path from 'node:path';
import { setHeadlessConsole } from '@moddiscordbot/core/headless-console';
import { startHeadlessConsole } from './console.ts';

setHeadlessConsole((api) => {
  startHeadlessConsole({
    api,
    dataDir: process.env.MODDISCORDBOT_DATA!,
    envFilePath: path.join(import.meta.dirname, '.env'),
  });
});
