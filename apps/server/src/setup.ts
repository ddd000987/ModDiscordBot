import { prepareEnvironment } from './env.ts';
import { parsePluginList, syncPlugins, type SyncLog } from './plugins.ts';

prepareEnvironment(import.meta.dirname);

// Same line format as the core logger, which only starts once the bot module runs.
const log: SyncLog = (level, message) => {
  process.stdout.write(`${new Date().toISOString()} [${level}] store: ${message}\n`);
};

if (process.env.MODDISCORDBOT_SAFE_MODE !== '1') {
  await syncPlugins({
    dataDir: process.env.MODDISCORDBOT_DATA!,
    ids: parsePluginList(process.env.PLUGINS, log),
    autoUpdate: process.env.PLUGINS_AUTO_UPDATE !== '0',
    log,
  });
}
