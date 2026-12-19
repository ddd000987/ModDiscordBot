// Build the hosting bundle: apps/server/dist/server/ (upload its contents to the panel)
// and apps/server/dist/ModDiscordBot-server-<version>.zip (same files, for releases).
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { zipSync } from 'fflate';

const serverDir = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(serverDir, '..', '..');
const distDir = path.join(serverDir, 'dist');
const outDir = path.join(distDir, 'server');

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
// Server and desktop releases share one version number, taken from the desktop app.
const { version } = readJson(path.join(repoRoot, 'apps', 'desktop', 'package.json'));
const corePkg = readJson(path.join(repoRoot, 'packages', 'core', 'package.json'));
const sdkPkg = readJson(path.join(repoRoot, 'packages', 'sdk', 'package.json'));
const sdkBuilt = path.join(repoRoot, 'packages', 'sdk', 'dist', 'index.js');

if (!fs.existsSync(sdkBuilt)) {
  throw new Error('packages/sdk/dist is missing. Run "pnpm run build:sdk" first.');
}

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// Shared with plugins at runtime, so they must stay real packages in node_modules.
const runtimeDeps = ['cordis', 'discord.js', 'yaml'];

// Bundle every JSON file under apps/server/src/locales/ into the server build
// so adding a new language only requires dropping in a JSON file.
const localesDir = path.join(serverDir, 'src', 'locales');
const localesEntry = path.join(serverDir, 'src', 'locales.ts');
const bundleLocalesPlugin = {
  name: 'bundle-locales',
  setup(buildApi) {
    buildApi.onLoad({ filter: /locales\.ts$/ }, (args) => {
      if (path.resolve(args.path) !== localesEntry) return null;
      const bundled = {};
      for (const entry of fs.readdirSync(localesDir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
        const code = entry.name.slice(0, -'.json'.length);
        bundled[code] = readJson(path.join(localesDir, entry.name));
      }
      return {
        contents: `export const LOCALES = ${JSON.stringify(bundled)};\n`,
        loader: 'js',
      };
    });
  },
};

await build({
  entryPoints: [path.join(serverDir, 'src', 'main.ts')],
  outfile: path.join(outDir, 'index.js'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node24',
  sourcemap: true,
  external: [...runtimeDeps, '@discordjs/*', '@moddiscordbot/sdk'],
  plugins: [bundleLocalesPlugin],
  logLevel: 'warning',
});

// The SDK is not on npm: ship it as a local package. It declares no dependencies
// on purpose, so `cordis` resolves to the single copy in the top-level node_modules.
const sdkOut = path.join(outDir, 'vendor', 'sdk');
fs.mkdirSync(path.join(sdkOut, 'dist'), { recursive: true });
fs.copyFileSync(sdkBuilt, path.join(sdkOut, 'dist', 'index.js'));
fs.writeFileSync(
  path.join(sdkOut, 'package.json'),
  `${JSON.stringify(
    {
      name: '@moddiscordbot/sdk',
      version: sdkPkg.version,
      type: 'module',
      exports: { '.': './dist/index.js' },
    },
    null,
    2,
  )}\n`,
);

const dependencies = Object.fromEntries(runtimeDeps.map((name) => [name, corePkg.dependencies[name]]));
dependencies['@moddiscordbot/sdk'] = 'file:./vendor/sdk';

fs.writeFileSync(
  path.join(outDir, 'package.json'),
  `${JSON.stringify(
    {
      name: 'moddiscordbot-server',
      version,
      private: true,
      type: 'module',
      main: 'index.js',
      engines: { node: '>=24' },
      scripts: { start: 'node index.js' },
      dependencies,
    },
    null,
    2,
  )}\n`,
);

fs.copyFileSync(path.join(serverDir, 'deploy', '.env.example'), path.join(outDir, '.env.example'));
// Stored without the dot so it does not apply inside this repository.
fs.copyFileSync(path.join(serverDir, 'deploy', 'gitignore'), path.join(outDir, '.gitignore'));
// The hosting guide travels with the bundle so it shows up in the panel's file manager.
for (const name of ['README.md', 'README.zh-TW.md']) {
  fs.copyFileSync(path.join(serverDir, name), path.join(outDir, name));
}

function collect(dir, prefix = '') {
  const files = {};
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) Object.assign(files, collect(full, rel));
    else files[rel] = fs.readFileSync(full);
  }
  return files;
}

const zipFile = path.join(distDir, `ModDiscordBot-server-${version}.zip`);
fs.writeFileSync(zipFile, zipSync(collect(outDir), { level: 9 }));

console.log(`Built server bundle: ${outDir}`);
console.log(`Built server zip:    ${zipFile}`);
