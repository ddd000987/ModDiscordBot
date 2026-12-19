import readline from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { applyConfigDefaults, validateConfigValues, type ConfigField } from '@moddiscordbot/core';
import type { HeadlessConsoleApi } from '@moddiscordbot/core/headless-console';
import {
  DEFAULT_STORE_URL,
  findAvailableUpdates,
  listInstalledPlugins,
  PluginInstaller,
  setPluginConfigInConfig,
  setPluginEnabledInConfig,
  StoreCatalogClient,
  StoreError,
  type FetchLike,
} from '@moddiscordbot/store';
import { setEnvValue, updatePluginsEnv } from './env-file.ts';
import {
  getAvailableLanguages,
  matchLanguage,
  pickLocalizedText,
  resolveConsoleLanguage,
  translate,
} from './i18n.ts';

export const COMMAND_NAMES = [
  'help',
  'status',
  'invite',
  'plugins',
  'enable',
  'disable',
  'config',
  'store',
  'language',
  'stop',
] as const;

export type CommandName = (typeof COMMAND_NAMES)[number];

export interface ConsoleOptions {
  api: HeadlessConsoleApi;
  dataDir: string;
  envFilePath: string;
  env?: NodeJS.ProcessEnv;
  input?: Readable;
  output?: Writable;
  fetchFn?: FetchLike;
  intlLocale?: string;
}

export interface ConsoleController {
  executeLine(line: string): Promise<void>;
  getLanguage(): string;
  close(): void;
}

export type ParseConfigValueResult =
  | { ok: true; value: string | number | boolean }
  | { ok: false; errorCode: 'type' };

/**
 * Parse a raw console string into a JS value matching `field.type`.
 */
export function parseConfigFieldValue(
  field: ConfigField,
  raw: string,
): ParseConfigValueResult {
  switch (field.type) {
    case 'string':
    case 'text':
    case 'select':
      return { ok: true, value: raw };
    case 'number': {
      const trimmed = raw.trim();
      if (trimmed.length === 0) return { ok: false, errorCode: 'type' };
      const num = Number(trimmed);
      if (!Number.isFinite(num)) return { ok: false, errorCode: 'type' };
      return { ok: true, value: num };
    }
    case 'boolean': {
      const lower = raw.trim().toLowerCase();
      if (lower === 'true' || lower === 'on' || lower === 'yes' || lower === '1') {
        return { ok: true, value: true };
      }
      if (lower === 'false' || lower === 'off' || lower === 'no' || lower === '0') {
        return { ok: true, value: false };
      }
      return { ok: false, errorCode: 'type' };
    }
  }
}

/**
 * Split the first `count` whitespace-delimited tokens and preserve the rest of
 * the string verbatim (useful for `config <id> <key> <value...>`).
 */
function splitHeadAndRest(input: string, count: number): { head: string[]; rest: string } {
  const trimmed = input.trim();
  const head: string[] = [];
  let idx = 0;

  while (head.length < count && idx < trimmed.length) {
    while (idx < trimmed.length && /\s/.test(trimmed[idx]!)) idx += 1;
    if (idx >= trimmed.length) break;
    const start = idx;
    while (idx < trimmed.length && !/\s/.test(trimmed[idx]!)) idx += 1;
    head.push(trimmed.slice(start, idx));
  }

  while (idx < trimmed.length && /\s/.test(trimmed[idx]!)) idx += 1;
  return { head, rest: trimmed.slice(idx) };
}

function isCommandName(value: string): value is CommandName {
  return (COMMAND_NAMES as readonly string[]).includes(value);
}

function formatValidationReason(
  lang: string,
  field: ConfigField | undefined,
  errorCode: string,
): string {
  switch (errorCode) {
    case 'type':
      return translate(lang, 'config.err.type', { type: field?.type ?? 'valid' });
    case 'required':
      return translate(lang, 'config.err.required');
    case 'min':
      return translate(lang, 'config.err.min', { min: field?.min ?? 0 });
    case 'max':
      return translate(lang, 'config.err.max', { max: field?.max ?? 0 });
    case 'integer':
      return translate(lang, 'config.err.integer');
    case 'option':
      return translate(lang, 'config.err.option', {
        options: (field?.options ?? []).map((o) => o.value).join(', '),
      });
    default:
      return translate(lang, 'config.err.unknown');
  }
}

function formatConfigValue(value: unknown, lang: string): string {
  if (value === undefined || value === null) {
    return translate(lang, 'common.unset');
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  return String(value);
}

/**
 * Create a command dispatcher bound to the given runtime API, data directory,
 * `.env` file, and output stream (without attaching readline yet).
 */
export function createConsoleDispatcher(options: Omit<ConsoleOptions, 'input'>): {
  executeLine(line: string): Promise<void>;
  getLanguage(): string;
} {
  const {
    api,
    dataDir,
    envFilePath,
    env = process.env,
    output = process.stdout,
    fetchFn = globalThis.fetch as unknown as FetchLike,
    intlLocale,
  } = options;

  const availableLanguages = getAvailableLanguages();
  let langState = resolveConsoleLanguage(env, availableLanguages, intlLocale);

  const t = (key: string, vars?: Record<string, string | number>): string =>
    translate(langState.language, key, vars);

  const writeLine = (text: string): void => {
    output.write(`${text}\n`);
  };

  const getStoreUrl = (): string => env.STORE_URL?.trim() || DEFAULT_STORE_URL;

  const catalogClient = new StoreCatalogClient({
    dataDir,
    fetchFn,
    onLog: () => {},
  });

  const installer = new PluginInstaller({
    dataDir,
    fetchFn,
  });

  const handleHelp = (args: string[]): void => {
    const target = args[0]?.toLowerCase();
    if (target) {
      if (!isCommandName(target)) {
        writeLine(t('help.unknown', { command: args[0]! }));
        return;
      }
      writeLine(t(`help.cmd.${target}`));
      writeLine(t('help.usage', { usage: t(`help.usage.${target}`) }));
      return;
    }

    writeLine(t('help.header'));
    const width = Math.max(...COMMAND_NAMES.map((c) => c.length)) + 2;
    for (const cmd of COMMAND_NAMES) {
      writeLine(`  ${cmd.padEnd(width)}${t(`help.cmd.${cmd}`)}`);
    }
    writeLine(t('help.footer'));
  };

  const handleStatus = (): void => {
    const state = api.getState();
    if (state.status === 'online' && state.user) {
      writeLine(t('status.stateOnline', { tag: state.user.tag, id: state.user.id }));
    } else if (state.status === 'error' && state.error) {
      writeLine(t('status.stateError', { code: state.error.code, message: state.error.message }));
    } else {
      writeLine(t('status.stateOther', { status: state.status }));
    }

    const plugins = api.getPlugins();
    if (plugins.length === 0) {
      writeLine(t('status.noPlugins'));
      return;
    }
    writeLine(t('status.pluginsHeader'));
    for (const p of plugins) {
      const detail = p.error ? ` - ${p.error}` : '';
      writeLine(`  - ${p.id}@${p.version} [${p.state}]${detail}`);
    }
  };

  const handleInvite = (): void => {
    const url = api.getInviteUrl();
    if (!url) {
      writeLine(t('invite.notConnected'));
      return;
    }
    writeLine(t('invite.url', { url }));
  };

  const handlePlugins = (): void => {
    const installed = listInstalledPlugins(dataDir, api.getPlugins());
    if (installed.length === 0) {
      writeLine(t('plugins.empty'));
      return;
    }
    writeLine(t('plugins.header'));
    for (const plugin of installed) {
      const enabledLabel = plugin.enabled ? t('common.enabled') : t('common.disabled');
      const name = pickLocalizedText(plugin.name, langState.language);
      writeLine(
        t('plugins.item', {
          id: plugin.id,
          version: plugin.version || '?',
          enabled: enabledLabel,
          state: plugin.state,
          name,
        }),
      );
      if (plugin.error) {
        writeLine(t('plugins.itemError', { error: plugin.error }));
      }
    }
  };

  const handleEnableDisable = (args: string[], enabled: boolean): void => {
    const id = args[0]?.trim().toLowerCase();
    if (!id) {
      writeLine(t('help.usage', { usage: t(enabled ? 'help.usage.enable' : 'help.usage.disable') }));
      return;
    }
    const installed = listInstalledPlugins(dataDir, api.getPlugins());
    if (!installed.some((p) => p.id === id)) {
      writeLine(t('common.pluginNotFound', { id }));
      return;
    }
    setPluginEnabledInConfig(dataDir, id, enabled);
    writeLine(t(enabled ? 'plugins.enabled' : 'plugins.disabled', { id }));
    writeLine(t('common.restartHint'));
  };

  const handleConfig = (rawRest: string): void => {
    const { head, rest } = splitHeadAndRest(rawRest, 2);
    const id = head[0]?.toLowerCase();
    if (!id) {
      writeLine(t('help.usage', { usage: t('help.usage.config') }));
      return;
    }

    const installed = listInstalledPlugins(dataDir, api.getPlugins());
    const plugin = installed.find((p) => p.id === id);
    if (!plugin) {
      writeLine(t('common.pluginNotFound', { id }));
      return;
    }
    if (plugin.invalidManifest) {
      writeLine(t('config.invalidManifest', { id }));
      return;
    }

    const schema = plugin.configSchema ?? [];
    const sub = head[1];

    // `config <id>`: show fields (or note / no-schema message)
    if (!sub) {
      const pluginName = pickLocalizedText(plugin.name, langState.language);
      writeLine(t('config.header', { id: plugin.id, name: pluginName }));
      if (plugin.settingsNote) {
        writeLine(t('config.note', { note: pickLocalizedText(plugin.settingsNote, langState.language) }));
      }
      if (schema.length === 0) {
        writeLine(t('config.noSchema', { id: plugin.id }));
        return;
      }

      for (const field of schema) {
        const hasConfigured = Object.prototype.hasOwnProperty.call(plugin.config, field.key);
        const currentValue = hasConfigured ? plugin.config[field.key] : field.default;
        const formattedValue = formatConfigValue(currentValue, langState.language);
        const defaultSuffix =
          !hasConfigured && field.default !== undefined ? ` ${t('common.defaultTag')}` : '';

        const meta: string[] = [field.type];
        if (field.required) meta.push(t('config.meta.required'));
        if (field.integer) meta.push(t('config.meta.integer'));
        if (field.min !== undefined) meta.push(t('config.meta.min', { min: field.min }));
        if (field.max !== undefined) meta.push(t('config.meta.max', { max: field.max }));
        if (field.options && field.options.length > 0) {
          const opts = field.options
            .map((o) => {
              const label = pickLocalizedText(o.label, langState.language);
              return label && label !== o.value ? `${o.value} (${label})` : o.value;
            })
            .join(', ');
          meta.push(t('config.meta.options', { options: opts }));
        }

        writeLine(`  ${field.key} = ${formattedValue}${defaultSuffix} [${meta.join('; ')}]`);
        const label = pickLocalizedText(field.label, langState.language);
        const desc = field.description
          ? pickLocalizedText(field.description, langState.language)
          : '';
        if (desc) {
          writeLine(`    ${label}: ${desc}`);
        } else if (label) {
          writeLine(`    ${label}`);
        }
      }
      return;
    }

    if (schema.length === 0) {
      if (plugin.settingsNote) {
        writeLine(t('config.note', { note: pickLocalizedText(plugin.settingsNote, langState.language) }));
      }
      writeLine(t('config.noSchema', { id: plugin.id }));
      return;
    }

    // `config <id> reset [key]`
    if (sub.toLowerCase() === 'reset') {
      const targetKey = rest.trim();
      if (targetKey) {
        const field = schema.find((f) => f.key === targetKey);
        if (!field) {
          writeLine(t('config.unknownKey', { id: plugin.id, key: targetKey }));
          return;
        }
        setPluginConfigInConfig(dataDir, plugin.id, { [targetKey]: null });
        writeLine(t('config.resetKey', { id: plugin.id, key: targetKey }));
        writeLine(t('common.restartHint'));
        return;
      }

      const resetValues: Record<string, null> = {};
      for (const field of schema) {
        resetValues[field.key] = null;
      }
      for (const existingKey of Object.keys(plugin.config)) {
        resetValues[existingKey] = null;
      }
      setPluginConfigInConfig(dataDir, plugin.id, resetValues);
      writeLine(t('config.resetAll', { id: plugin.id }));
      writeLine(t('common.restartHint'));
      return;
    }

    // `config <id> <key> <value...>`
    const key = sub;
    if (rest.length === 0) {
      writeLine(t('help.usage', { usage: t('help.usage.config') }));
      return;
    }

    const field = schema.find((f) => f.key === key);
    if (!field) {
      writeLine(t('config.unknownKey', { id: plugin.id, key }));
      return;
    }

    const parsed = parseConfigFieldValue(field, rest);
    if (!parsed.ok) {
      writeLine(
        t('config.validationFailed', {
          key,
          reason: formatValidationReason(langState.language, field, parsed.errorCode),
        }),
      );
      return;
    }

    const existingKnown: Record<string, unknown> = {};
    for (const f of schema) {
      if (Object.prototype.hasOwnProperty.call(plugin.config, f.key)) {
        existingKnown[f.key] = plugin.config[f.key];
      }
    }
    const merged = {
      ...applyConfigDefaults(schema, existingKnown),
      [key]: parsed.value,
    };

    const errors = validateConfigValues(schema, merged);
    const errorEntries = Object.entries(errors);
    if (errorEntries.length > 0) {
      const fieldByKey = new Map(schema.map((f) => [f.key, f]));
      for (const [errKey, errCode] of errorEntries) {
        writeLine(
          t('config.validationFailed', {
            key: errKey,
            reason: formatValidationReason(langState.language, fieldByKey.get(errKey), errCode),
          }),
        );
      }
      return;
    }

    setPluginConfigInConfig(dataDir, plugin.id, { [key]: parsed.value });
    writeLine(
      t('config.updated', {
        id: plugin.id,
        key,
        value: formatConfigValue(parsed.value, langState.language),
      }),
    );
    writeLine(t('common.restartHint'));
  };

  const handleStore = async (args: string[]): Promise<void> => {
    const sub = args[0]?.toLowerCase();

    if (!sub) {
      writeLine(t('store.fetching'));
      const { catalog, fromCache, error } = await catalogClient.fetch(getStoreUrl());
      if (!catalog) {
        writeLine(t('store.fetchFailed', { error: error ?? 'unknown error' }));
        return;
      }
      if (error && fromCache) {
        writeLine(t('store.usingCache', { error }));
      }
      if (catalog.plugins.length === 0) {
        writeLine(t('store.empty'));
        return;
      }

      const installed = listInstalledPlugins(dataDir, api.getPlugins());
      const installedById = new Map(installed.map((p) => [p.id, p]));
      const updates = findAvailableUpdates(catalog, installed);

      writeLine(t('store.header'));
      for (const entry of catalog.plugins) {
        const local = installedById.get(entry.id);
        let status: string;
        if (updates[entry.id] && local) {
          status = t('store.statusUpdate', { current: local.version, latest: entry.version });
        } else if (local) {
          status = t('store.statusInstalled');
        } else {
          status = t('store.statusAvailable');
        }
        const desc = pickLocalizedText(entry.description, langState.language);
        writeLine(`  ${entry.id}@${entry.version} [${status}] - ${desc}`);
      }
      return;
    }

    if (sub === 'install') {
      const id = args[1]?.trim().toLowerCase();
      if (!id) {
        writeLine(t('help.usage', { usage: t('help.usage.store') }));
        return;
      }
      writeLine(t('store.fetching'));
      const { catalog, fromCache, error } = await catalogClient.fetch(getStoreUrl());
      if (!catalog) {
        writeLine(t('store.fetchFailed', { error: error ?? 'unknown error' }));
        return;
      }
      if (error && fromCache) {
        writeLine(t('store.usingCache', { error }));
      }
      const result = await installer.install(id, catalog);
      const updatedIds = updatePluginsEnv(envFilePath, 'add', id);
      env.PLUGINS = updatedIds.join(',');
      writeLine(t('store.installed', { plugins: result.installed.join(', ') }));
      writeLine(t('common.restartHint'));
      return;
    }

    if (sub === 'remove') {
      const id = args[1]?.trim().toLowerCase();
      if (!id) {
        writeLine(t('help.usage', { usage: t('help.usage.store') }));
        return;
      }
      try {
        await installer.remove(id);
      } catch (err) {
        if (err instanceof StoreError && err.code === 'IN_USE' && err.dependents?.length) {
          writeLine(
            t('store.removeBlocked', {
              id,
              dependents: err.dependents.join(', '),
            }),
          );
          return;
        }
        throw err;
      }
      const updatedIds = updatePluginsEnv(envFilePath, 'remove', id);
      env.PLUGINS = updatedIds.join(',');
      writeLine(t('store.removed', { id }));
      writeLine(t('common.restartHint'));
      return;
    }

    writeLine(t('store.invalidSubcommand', { sub: args[0]!, usage: t('help.usage.store') }));
  };

  const handleLanguage = (args: string[]): void => {
    const choices = [...availableLanguages, 'system'];
    const rawCode = args[0]?.trim();
    if (!rawCode) {
      writeLine(
        t('language.current', {
          current: langState.language,
          setting: langState.setting,
        }),
      );
      writeLine(t('language.available', { available: choices.join(', ') }));
      return;
    }

    if (rawCode.toLowerCase() === 'system') {
      env.MODDISCORDBOT_LANGUAGE = 'system';
      setEnvValue(envFilePath, 'MODDISCORDBOT_LANGUAGE', 'system');
      langState = resolveConsoleLanguage(env, availableLanguages, intlLocale);
      writeLine(
        t('language.changed', {
          current: langState.language,
          setting: 'system',
        }),
      );
      return;
    }

    const matched = matchLanguage(rawCode, availableLanguages);
    if (!matched) {
      writeLine(
        t('language.invalid', {
          code: rawCode,
          available: choices.join(', '),
        }),
      );
      return;
    }

    env.MODDISCORDBOT_LANGUAGE = matched;
    setEnvValue(envFilePath, 'MODDISCORDBOT_LANGUAGE', matched);
    langState = { language: matched, setting: matched };
    writeLine(
      t('language.changed', {
        current: langState.language,
        setting: matched,
      }),
    );
  };

  const executeLine = async (line: string): Promise<void> => {
    const trimmed = line.trim();
    if (!trimmed) return;

    const { head, rest } = splitHeadAndRest(trimmed, 1);
    const cmd = head[0]?.toLowerCase() ?? '';
    const tokens = rest ? rest.split(/\s+/) : [];

    try {
      switch (cmd) {
        case 'help':
          handleHelp(tokens);
          break;
        case 'status':
          handleStatus();
          break;
        case 'invite':
          handleInvite();
          break;
        case 'plugins':
          handlePlugins();
          break;
        case 'enable':
          handleEnableDisable(tokens, true);
          break;
        case 'disable':
          handleEnableDisable(tokens, false);
          break;
        case 'config':
          handleConfig(rest);
          break;
        case 'store':
          await handleStore(tokens);
          break;
        case 'language':
          handleLanguage(tokens);
          break;
        case 'stop':
          writeLine(t('stop.stopping'));
          await api.shutdown();
          break;
        default:
          writeLine(t('common.unknownCommand', { command: head[0]! }));
          break;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      writeLine(t('common.error', { message }));
    }
  };

  return {
    executeLine,
    getLanguage: () => langState.language,
  };
}

/**
 * Start the interactive stdin console.
 * If `input` is not readable or reaches EOF, the console stops silently without
 * exiting or crashing the bot.
 */
export function startHeadlessConsole(options: ConsoleOptions): ConsoleController {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const dispatcher = createConsoleDispatcher(options);

  if (!input.readable || input.readableEnded) {
    return {
      executeLine: dispatcher.executeLine,
      getLanguage: dispatcher.getLanguage,
      close: () => {},
    };
  }

  output.write(`${translate(dispatcher.getLanguage(), 'startup.hint')}\n`);

  const rl = readline.createInterface({
    input,
    terminal: false,
  });

  let queue: Promise<void> = Promise.resolve();
  let closed = false;

  const close = (): void => {
    if (closed) return;
    closed = true;
    rl.close();
  };

  rl.on('line', (line) => {
    queue = queue.then(
      () => dispatcher.executeLine(line),
      () => dispatcher.executeLine(line),
    );
  });

  rl.on('close', () => {
    closed = true;
  });

  input.on('error', () => {
    close();
  });

  return {
    executeLine: dispatcher.executeLine,
    getLanguage: dispatcher.getLanguage,
    close,
  };
}
