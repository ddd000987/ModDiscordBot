import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { botEntry, type BotMessage, type HostMessage, type PluginInfo } from '../src/index.ts';

const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..');
const dataDir = path.join(repoRoot, '.dev-data');
const pluginsDir = path.join(dataDir, 'plugins');
const helloLink = path.join(pluginsDir, 'hello');
const helloTarget = path.join(repoRoot, 'examples', 'hello');
const envFile = path.join(repoRoot, '.env');

fs.mkdirSync(pluginsDir, { recursive: true });

if (fs.existsSync(helloTarget)) {
  let linkExists = false;
  try {
    fs.lstatSync(helloLink);
    linkExists = true;
  } catch {
    linkExists = false;
  }
  if (!linkExists) {
    fs.symlinkSync(helloTarget, helloLink, 'junction');
  }
}

if (fs.existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const token = process.env.DISCORD_TOKEN?.trim() ?? '';

function formatPlugins(plugins: PluginInfo[]): string {
  if (plugins.length === 0) {
    return '  (none)';
  }
  return plugins
    .map((p) => {
      const detail = p.error ? ` - ${p.error}` : '';
      return `  - ${p.id}@${p.version} [${p.state}]${detail}`;
    })
    .join('\n');
}

const child = fork(botEntry, [], {
  env: {
    ...process.env,
    MODDISCORDBOT_DATA: dataDir,
  },
  stdio: ['inherit', 'ignore', 'inherit', 'ipc'],
});

function sendToBot(message: HostMessage): void {
  if (child.connected) {
    child.send(message);
  }
}

let requestedInvite = false;

child.on('message', (raw: unknown) => {
  const msg = raw as BotMessage;
  switch (msg.type) {
    case 'ready':
      console.log('Bot ready. Loaded plugins:');
      console.log(formatPlugins(msg.plugins));
      if (token) {
        sendToBot({ type: 'start', token });
      } else {
        console.log('Set DISCORD_TOKEN in .env to connect to Discord.');
      }
      break;
    case 'state': {
      const { state } = msg;
      if (state.status === 'online' && state.user) {
        console.log(`State: online as ${state.user.tag} (${state.user.id})`);
        if (!requestedInvite) {
          requestedInvite = true;
          sendToBot({ type: 'invite' });
        }
      } else if (state.status === 'error' && state.error) {
        console.log(`State: error [${state.error.code}] ${state.error.message}`);
      } else {
        console.log(`State: ${state.status}`);
      }
      break;
    }
    case 'plugins':
      console.log('Plugins updated:');
      console.log(formatPlugins(msg.plugins));
      break;
    case 'invite':
      if (msg.url) {
        console.log(`Invite URL: ${msg.url}`);
      } else {
        console.log('Invite URL: unavailable');
      }
      break;
    case 'log':
      console.log(`[${msg.level}] ${msg.scope}: ${msg.message}`);
      break;
  }
});

let shuttingDown = false;
let killTimer: ReturnType<typeof setTimeout> | null = null;

function requestShutdown(): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('Shutting down bot...');
  sendToBot({ type: 'shutdown' });
  killTimer = setTimeout(() => {
    console.log('Bot did not exit within 5s, killing process.');
    child.kill();
  }, 5000);
  killTimer.unref();
}

process.on('SIGINT', requestShutdown);
process.on('SIGTERM', requestShutdown);

child.on('exit', (code, signal) => {
  if (killTimer) {
    clearTimeout(killTimer);
  }
  if (!shuttingDown && code !== 0) {
    console.log(`Bot exited unexpectedly (code=${String(code)}, signal=${String(signal)})`);
  }
  process.exit(code ?? 0);
});
