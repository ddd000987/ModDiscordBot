import { Context } from 'cordis';
import { Events, type Guild } from 'discord.js';
import discord, { type DiscordInternal } from '@moddiscordbot/discord';
import { createChannel } from './channel.ts';
import {
  findMissingPermissions,
  formatMissingPermissions,
  formatPluginList,
  formatState,
  lowMemoryClientOptions,
  readHeadlessOptions,
} from './headless.ts';
import { getHeadlessConsole } from './headless-console.ts';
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

  const headless = channel.isStandalone ? readHeadlessOptions() : null;
  if (headless?.lowMemory) {
    logger.info('core', 'Low-memory mode: trimming discord.js caches.');
  }

  const discordFiber = root.use(discord, {
    intents: loader.intents(),
    deployCommands: !safeMode,
    ...(headless?.lowMemory ? { clientOptions: lowMemoryClientOptions() } : {}),
  });
  await discordFiber;
  const discordService = root.discord as DiscordInternal;

  const checkGuildPermissions = (guild: Guild): void => {
    const me = guild.members.me;
    if (!me) return;
    const required = loader.permissions();
    const missing = findMissingPermissions(required, me.permissions.bitfield);
    if (missing.length === 0) return;
    logger.warn('discord', formatMissingPermissions(guild, missing, discordService.inviteUrl(required)));
  };

  let currentState = discordService.state;
  let invitePrinted = false;
  root.on('discord/state', (state) => {
    currentState = state;
    channel.send({ type: 'state', state });
    if (!headless) return;
    logger.info('discord', formatState(state));
    if (state.status !== 'online') return;
    if (!invitePrinted) {
      invitePrinted = true;
      const url = discordService.inviteUrl(loader.permissions());
      if (url) logger.info('discord', `Invite URL: ${url}`);
    }
    for (const guild of discordService.client.guilds.cache.values()) checkGuildPermissions(guild);
  });
  if (headless) {
    discordService.on(Events.GuildCreate, (guild: Guild) => checkGuildPermissions(guild));
  }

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

  if (headless) {
    // Hosting panels stop servers with SIGINT (^C) or SIGTERM.
    process.once('SIGINT', () => void shutdown());
    process.once('SIGTERM', () => void shutdown());

    logger.info('core', formatPluginList(plugins));
    if (headless.token) {
      const startConsole = getHeadlessConsole();
      if (startConsole) {
        startConsole({
          getState: () => currentState,
          getInviteUrl: () => discordService.inviteUrl(loader.permissions()),
          getPlugins: () => plugins,
          shutdown,
        });
      }
      void discordService.start(headless.token).catch((err) => {
        logger.error('discord', `Failed to start: ${formatError(err)}`);
      });
    } else {
      logger.error('core', 'DISCORD_TOKEN is not set. Put it in the .env file next to the bot and restart.');
      await shutdown();
    }
  }
}

await main();
