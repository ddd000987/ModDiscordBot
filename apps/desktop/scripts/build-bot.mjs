import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const desktopDir = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(desktopDir, '..', '..');
const entryPoint = path.join(repoRoot, 'packages', 'core', 'src', 'bot.ts');
const outFile = path.join(desktopDir, 'out', 'bot', 'bot.mjs');

fs.mkdirSync(path.dirname(outFile), { recursive: true });

await build({
  entryPoints: [entryPoint],
  outfile: outFile,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node24',
  sourcemap: true,
  external: [
    'cordis',
    'discord.js',
    '@discordjs/*',
    '@moddiscordbot/sdk',
    'yaml',
  ],
});

console.log(`Built bot bundle: ${outFile}`);
