import { Context } from 'cordis';
import discord, { type DiscordInternal } from '@moddiscordbot/discord';
import { createChannel } from './channel.ts';
import { loadConfig } from './config.ts';
import { PluginLoader } from './loader.ts';
import { attachCordisLogger, createLogger } from './logger.ts';
import { resolvePaths } from './paths.ts';
import { installSharedModules } from './shared-modules.ts';

function formatError(err: unknown): string {
  if (err instanceof Error) return err.stack ?? err.message;
  return String(err);
}

async function main(): Promise<void> {
  const paths = resolvePaths();
  installSharedModules(paths.plugins);

  const channel = createChannel();
  const logger = createLogger(paths.logs, channel);

  process.on('uncaughtException', (err) => {
    logger.error('process', `Uncaught exception: ${formatError(err)}`);
  });
  process.on('unhandledRejection', (reason) => {
    logger.error('process', `Unhandled rejection: ${formatError(reason)}`);
  });

  const config = loadConfig(paths.data, (msg) => logger.warn('config', msg));
  const envSafeMode = process.env.MODDISCORDBOT_SAFE_MODE === '1';
  const safeMode = envSafeMode || Boolean(config.invalid);

  const root = new Context();
  attachCordisLogger(root, logger);
  root.provide('paths', paths);

  if (config.invalid) {
    logger.error('config', `Invalid config.yml; forcing safe mode: ${config.invalid}`);
  } else if (envSafeMode) {
    logger.info('core', 'Safe mode enabled; plugins will not be loaded.');
  }

  const loader = new PluginLoader(root, paths.plugins, config, logger, { safeMode });
  loader.scan();

  const discordFiber = root.use(discord, {
    intents: loader.intents(),
    deployCommands: !safeMode,
  });
  await discordFiber;
  const discordService = root.discord as DiscordInternal;

  root.on('discord/state', (state) => {
    channel.send({ type: 'state', state });
  });

  const plugins = await loader.loadAll();

  let shuttingDown = false;
  const shutdown = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('core', 'Shutting down...');
    try {
      await discordService.stop();
    } catch (err) {
      logger.error('discord', `Error stopping discord: ${formatError(err)}`);
    }
    await loader.unloadAll();
    try {
      await discordFiber.dispose();
    } catch (err) {
      logger.error('discord', `Error disposing discord plugin: ${formatError(err)}`);
    }
    logger.close();
    process.exit(0);
  };

  channel.onMessage((msg) => {
    switch (msg.type) {
      case 'start':
        void discordService.start(msg.token).catch((err) => {
          logger.error('discord', `Failed to start: ${formatError(err)}`);
        });
        break;
      case 'stop':
        void discordService.stop().catch((err) => {
          logger.error('discord', `Failed to stop: ${formatError(err)}`);
        });
        break;
      case 'invite': {
        const url = discordService.inviteUrl(loader.permissions());
        channel.send({ type: 'invite', url });
        break;
      }
      case 'shutdown':
        void shutdown();
        break;
    }
  });

  channel.onDisconnect(() => {
    void shutdown();
  });

  channel.send({
    type: 'ready',
    plugins,
    ...(config.invalid ? { configError: config.invalid } : {}),
  });
}

await main();
