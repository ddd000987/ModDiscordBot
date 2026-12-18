import type { BotMessage, HostMessage } from './protocol.ts';

interface ElectronParentPort {
  on(event: 'message', listener: (event: { data: unknown }) => void): void;
  off?(event: 'message', listener: (event: { data: unknown }) => void): void;
  removeListener?(event: 'message', listener: (event: { data: unknown }) => void): void;
  postMessage(message: unknown): void;
}

export interface HostChannel {
  /** True when neither Electron parentPort nor Node IPC is present. */
  readonly isStandalone: boolean;
  send(message: BotMessage): void;
  onMessage(handler: (message: HostMessage) => void): () => void;
  onDisconnect(handler: () => void): () => void;
}

function getParentPort(): ElectronParentPort | undefined {
  return (process as unknown as { parentPort?: ElectronParentPort }).parentPort;
}

function isHostMessage(value: unknown): value is HostMessage {
  if (typeof value !== 'object' || value === null) return false;
  const type = (value as { type?: unknown }).type;
  return type === 'start' || type === 'stop' || type === 'shutdown' || type === 'invite';
}

/**
 * Create the host <-> bot IPC channel.
 * Prefers Electron utilityProcess `process.parentPort`, falls back to
 * `child_process.fork` IPC (`process.send`), and otherwise runs standalone.
 */
export function createChannel(): HostChannel {
  const parentPort = getParentPort();

  if (parentPort) {
    return {
      isStandalone: false,
      send(message) {
        parentPort.postMessage(message);
      },
      onMessage(handler) {
        const listener = (event: { data: unknown }) => {
          if (isHostMessage(event?.data)) {
            handler(event.data);
          }
        };
        parentPort.on('message', listener);
        return () => {
          if (parentPort.off) {
            parentPort.off('message', listener);
          } else {
            parentPort.removeListener?.('message', listener);
          }
        };
      },
      onDisconnect(handler) {
        process.on('disconnect', handler);
        return () => {
          process.off('disconnect', handler);
        };
      },
    };
  }

  if (typeof process.send === 'function') {
    const sendFn = process.send.bind(process);
    return {
      isStandalone: false,
      send(message) {
        if (process.connected) {
          sendFn(message);
        }
      },
      onMessage(handler) {
        const listener = (raw: unknown) => {
          if (isHostMessage(raw)) {
            handler(raw);
          }
        };
        process.on('message', listener);
        return () => {
          process.off('message', listener);
        };
      },
      onDisconnect(handler) {
        process.on('disconnect', handler);
        return () => {
          process.off('disconnect', handler);
        };
      },
    };
  }

  return {
    isStandalone: true,
    // No host to talk to: the bot logs what matters itself (see bot.ts).
    send() {},
    onMessage() {
      return () => {};
    },
    onDisconnect() {
      return () => {};
    },
  };
}
