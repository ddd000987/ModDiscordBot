import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SHARED_EXACT = new Set(['cordis', 'discord.js', '@moddiscordbot/sdk']);
const SHARED_PREFIXES = ['discord.js/', '@discordjs/'];
const CORE_URL = import.meta.url;

function isSharedSpecifier(specifier: string): boolean {
  if (SHARED_EXACT.has(specifier)) return true;
  return SHARED_PREFIXES.some((prefix) => specifier.startsWith(prefix));
}

function normalizePath(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isWithinDir(filePath: string, dirPath: string): boolean {
  const rel = path.relative(normalizePath(dirPath), normalizePath(filePath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function isInsidePluginsDir(parentPath: string, pluginsDir: string): boolean {
  if (isWithinDir(parentPath, pluginsDir)) {
    return true;
  }

  try {
    const realPluginsDir = fs.realpathSync(pluginsDir);
    if (isWithinDir(parentPath, realPluginsDir)) {
      return true;
    }
  } catch {
    // pluginsDir may not exist yet
  }

  // Also allow symlink/junction targets inside pluginsDir (e.g. dev runner junctions)
  try {
    const entries = fs.readdirSync(pluginsDir);
    for (const entry of entries) {
      const full = path.join(pluginsDir, entry);
      try {
        const real = fs.realpathSync(full);
        if (isWithinDir(parentPath, real)) {
          return true;
        }
      } catch {
        // Ignore broken links
      }
    }
  } catch {
    // Ignore unreadable directory
  }

  return false;
}

/**
 * Register a Node.js module resolve hook so plugins inside `pluginsDir`
 * share the core's single instances of `cordis`, `discord.js`, `@discordjs/*`,
 * and `@moddiscordbot/sdk`.
 */
export function installSharedModules(pluginsDir: string): { deregister(): void } {
  const resolvedPluginsDir = path.resolve(pluginsDir);
  let discordJsUrl: string | undefined;

  return registerHooks({
    resolve(specifier, context, nextResolve) {
      if (!context.parentURL || !context.parentURL.startsWith('file:')) {
        return nextResolve(specifier, context);
      }
      if (!isSharedSpecifier(specifier)) {
        return nextResolve(specifier, context);
      }

      let parentPath: string;
      try {
        parentPath = fileURLToPath(context.parentURL);
      } catch {
        return nextResolve(specifier, context);
      }

      if (!isInsidePluginsDir(parentPath, resolvedPluginsDir)) {
        return nextResolve(specifier, context);
      }

      if (specifier.startsWith('@discordjs/')) {
        try {
          return nextResolve(specifier, { ...context, parentURL: CORE_URL });
        } catch {
          discordJsUrl ??= nextResolve('discord.js', { ...context, parentURL: CORE_URL }).url;
          return nextResolve(specifier, { ...context, parentURL: discordJsUrl });
        }
      }

      return nextResolve(specifier, { ...context, parentURL: CORE_URL });
    },
  });
}
