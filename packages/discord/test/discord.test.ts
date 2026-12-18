import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import { Context } from 'cordis';
import type { BotState, SlashCommand } from '@moddiscordbot/sdk';
import {
  DiscordjsErrorCodes,
  Events,
  GatewayIntentBits,
  MessageFlags,
  Partials,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import type { Client, ClientOptions, RESTPostAPIChatInputApplicationCommandsJSONBody } from 'discord.js';
import DiscordPlugin, {
  buildInviteUrl,
  classifyError,
  computePermissionBits,
  DEFAULT_PARTIALS,
  resolveIntents,
} from '../src/index.ts';
import type { DiscordInternal } from '../src/types.ts';

class FakeClient extends EventEmitter {
  options: ClientOptions;
  user: { id: string; tag: string; displayAvatarURL: () => string } | null = null;
  application: {
    id: string;
    commands: {
      set: (commands: RESTPostAPIChatInputApplicationCommandsJSONBody[]) => Promise<unknown>;
    };
  } | null = null;

  destroyed = false;
  loginCalls: string[] = [];
  deployCalls: RESTPostAPIChatInputApplicationCommandsJSONBody[][] = [];
  loginHandler: (token: string, client: FakeClient) => Promise<void> | void;
  deployError: Error | null = null;

  constructor(
    options: ClientOptions,
    loginHandler?: (token: string, client: FakeClient) => Promise<void> | void,
  ) {
    super();
    this.options = options;
    this.loginHandler =
      loginHandler ??
      (async (_token, client) => {
        client.user = {
          id: '1234567890',
          tag: 'TestBot#0001',
          displayAvatarURL: () => 'https://cdn.discordapp.com/avatars/1234567890/abc.png',
        };
        client.application = {
          id: '1234567890',
          commands: {
            set: async (cmds) => {
              if (client.deployError) throw client.deployError;
              client.deployCalls.push(cmds);
            },
          },
        };
        queueMicrotask(() => {
          client.emit(Events.ClientReady, client);
        });
      });
  }

  async login(token: string): Promise<string> {
    this.loginCalls.push(token);
    await this.loginHandler(token, this);
    return token;
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
  }
}

function makeCommand(
  name: string,
  execute: SlashCommand['execute'] = () => undefined,
  description = `Command ${name}`,
): SlashCommand {
  return {
    data: new SlashCommandBuilder().setName(name).setDescription(description).toJSON(),
    execute,
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('classifyError', () => {
  it('maps TokenInvalid error code to TOKEN_INVALID', () => {
    const err = Object.assign(new Error('An invalid token was provided.'), {
      code: DiscordjsErrorCodes.TokenInvalid,
    });
    const res = classifyError(err);
    assert.equal(res.code, 'TOKEN_INVALID');
    assert.ok(res.message.length > 0);
  });

  it('maps HTTP 401 status to TOKEN_INVALID', () => {
    const res = classifyError({ status: 401, message: '401: Unauthorized' });
    assert.equal(res.code, 'TOKEN_INVALID');
  });

  it('maps gateway close code 4014 to DISALLOWED_INTENTS and lists privileged intents', () => {
    const res = classifyError(
      { code: 4014, message: 'Disallowed intent(s)' },
      ['Guilds', 'MessageContent', 'GuildMembers'],
    );
    assert.equal(res.code, 'DISALLOWED_INTENTS');
    assert.match(res.message, /MessageContent/);
    assert.match(res.message, /GuildMembers/);
    assert.doesNotMatch(res.message, /GuildPresences/);
  });

  it('maps disallowed intents message without requested privileged intents', () => {
    const res = classifyError(new Error('Used disallowed intents'));
    assert.equal(res.code, 'DISALLOWED_INTENTS');
    assert.match(res.message, /Developer Portal/);
  });

  it('maps network error codes and fetch failures to NETWORK', () => {
    const cases: unknown[] = [
      Object.assign(new Error('getaddrinfo ENOTFOUND discord.com'), { code: 'ENOTFOUND' }),
      Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
      Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' }),
      Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }),
      Object.assign(new Error('getaddrinfo EAI_AGAIN'), { code: 'EAI_AGAIN' }),
      new TypeError('fetch failed'),
      new TypeError('fetch failed', {
        cause: Object.assign(new Error('Connect Timeout Error'), { code: 'UND_ERR_CONNECT_TIMEOUT' }),
      }),
    ];

    for (const err of cases) {
      const res = classifyError(err);
      assert.equal(res.code, 'NETWORK');
    }
  });

  it('maps unrecognized errors to UNKNOWN', () => {
    const res = classifyError(new Error('Something unexpected happened'));
    assert.equal(res.code, 'UNKNOWN');
    assert.equal(res.message, 'Something unexpected happened');
  });
});

describe('resolveIntents', () => {
  it('always includes Guilds, maps valid names, and warns on unknown names', () => {
    const warnings: string[] = [];
    const { bits, validNames } = resolveIntents(
      ['GuildMessages', 'NotARealIntent', 'MessageContent', 'Guilds', '1'],
      (msg) => warnings.push(msg),
    );

    assert.deepEqual(
      bits.sort((a, b) => a - b),
      [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
      ].sort((a, b) => a - b),
    );
    assert.ok(validNames.includes('Guilds'));
    assert.ok(validNames.includes('GuildMessages'));
    assert.ok(validNames.includes('MessageContent'));
    assert.equal(warnings.length, 2);
    assert.match(warnings[0], /NotARealIntent/);
    assert.match(warnings[1], /"1"/);
  });
});

describe('inviteUrl & permission bits', () => {
  it('computes OR of PermissionFlagsBits and skips unknown names', () => {
    const bits = computePermissionBits([
      'SendMessages',
      'EmbedLinks',
      'UnknownPermissionName',
    ]);
    assert.equal(bits, PermissionFlagsBits.SendMessages | PermissionFlagsBits.EmbedLinks);

    const url = buildInviteUrl('999888777', ['SendMessages', 'ReadMessageHistory']);
    const expectedBits = (
      PermissionFlagsBits.SendMessages | PermissionFlagsBits.ReadMessageHistory
    ).toString(10);
    assert.equal(
      url,
      `https://discord.com/oauth2/authorize?client_id=999888777&scope=bot%20applications.commands&permissions=${expectedBits}`,
    );
  });

  it('returns null before login and valid URL once client has application or user id', async () => {
    const root = new Context();
    const fakeClients: FakeClient[] = [];

    const fiber = root.use(DiscordPlugin, {
      intents: [],
      deployDebounceMs: 20,
      createClient: (opts) => {
        const c = new FakeClient(opts);
        fakeClients.push(c);
        return c as unknown as Client;
      },
    });
    await fiber;

    const discord = root.discord as DiscordInternal;
    assert.equal(discord.inviteUrl(['SendMessages']), null);

    await discord.start('valid-token');
    const expected = `https://discord.com/oauth2/authorize?client_id=1234567890&scope=bot%20applications.commands&permissions=${PermissionFlagsBits.SendMessages.toString(10)}`;
    assert.equal(discord.inviteUrl(['SendMessages']), expected);

    await fiber.dispose();
  });
});

describe('DiscordPlugin lifecycle, commands, and interactions', () => {
  it('passes extra client options through but always uses resolved intents', async () => {
    const root = new Context();
    let received: ClientOptions | undefined;
    const fiber = root.use(DiscordPlugin, {
      intents: ['GuildMessages'],
      clientOptions: { intents: [], sweepers: { messages: { interval: 60, lifetime: 30 } } },
      createClient: (opts) => {
        received = opts;
        return new FakeClient(opts) as unknown as Client;
      },
    });
    await fiber;

    assert.deepEqual(received?.sweepers, { messages: { interval: 60, lifetime: 30 } });
    assert.deepEqual(
      [...(received?.intents as number[])].sort((x, y) => x - y),
      [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages].sort((x, y) => x - y),
    );

    await fiber.dispose();
  });

  it('enables default partials unless client options override them', async () => {
    const received: ClientOptions[] = [];
    const create = (opts: ClientOptions) => {
      received.push(opts);
      return new FakeClient(opts) as unknown as Client;
    };
    const a = new Context().use(DiscordPlugin, { intents: [], createClient: create });
    await a;
    const b = new Context().use(DiscordPlugin, {
      intents: [],
      clientOptions: { partials: [Partials.Channel] },
      createClient: create,
    });
    await b;

    assert.deepEqual(received[0]?.partials, [...DEFAULT_PARTIALS]);
    assert.deepEqual(received[1]?.partials, [Partials.Channel]);

    await a.dispose();
    await b.dispose();
  });

  it('emits discord/state transitions on root context and handles TOKEN_MISSING', async () => {
    const root = new Context();
    const states: BotState[] = [];
    root.on('discord/state', (state) => states.push(state));

    let currentClient!: FakeClient;
    const fiber = root.use(DiscordPlugin, {
      intents: ['GuildMessages'],
      deployDebounceMs: 20,
      createClient: (opts) => {
        currentClient = new FakeClient(opts);
        return currentClient as unknown as Client;
      },
    });
    await fiber;

    const discord = root.discord as DiscordInternal;
    assert.equal(discord.state.status, 'stopped');

    await discord.start('   ');
    assert.equal(discord.state.status, 'error');
    assert.equal(discord.state.error?.code, 'TOKEN_MISSING');

    await discord.start('bot-token');
    assert.equal(discord.state.status, 'online');
    assert.equal(discord.state.user?.id, '1234567890');
    assert.equal(discord.state.user?.tag, 'TestBot#0001');

    currentClient.emit(Events.ShardDisconnect, { code: 1006 }, 0);
    assert.equal(discord.state.status, 'connecting');

    currentClient.emit(Events.ShardResume, 0, 1);
    assert.equal(discord.state.status, 'online');

    currentClient.emit(Events.ShardReconnecting, 0);
    assert.equal(discord.state.status, 'connecting');

    currentClient.emit(Events.ShardReady, 0);
    assert.equal(discord.state.status, 'online');

    currentClient.emit(Events.Invalidated);
    assert.equal(discord.state.status, 'error');
    assert.equal(discord.state.error?.code, 'UNKNOWN');

    await discord.stop();
    assert.equal(discord.state.status, 'stopped');
    assert.equal(currentClient.destroyed, true);

    assert.deepEqual(
      states.map((s) => s.status),
      ['error', 'connecting', 'online', 'connecting', 'online', 'connecting', 'online', 'error', 'stopped'],
    );

    await fiber.dispose();
  });

  it('recreates client on start after stop and preserves listeners registered via on()', async () => {
    const root = new Context();
    const createdClients: FakeClient[] = [];

    const fiber = root.use(DiscordPlugin, {
      intents: [],
      deployDebounceMs: 20,
      createClient: (opts) => {
        const c = new FakeClient(opts);
        createdClients.push(c);
        return c as unknown as Client;
      },
    });
    await fiber;

    const discord = root.discord as DiscordInternal;
    const received: string[] = [];

    const childFiber = root.use({
      name: 'listener-plugin',
      inject: ['discord'],
      apply(ctx) {
        ctx.discord.on('customEvent', (payload: string) => {
          received.push(payload);
        });
      },
    });
    await childFiber;

    await discord.start('token-1');
    createdClients[0].emit('customEvent', 'first');
    await discord.stop();
    await discord.start('token-2');

    assert.equal(createdClients.length, 2);
    createdClients[1].emit('customEvent', 'second');
    assert.deepEqual(received, ['first', 'second']);

    await childFiber.dispose();
    createdClients[1].emit('customEvent', 'after-dispose');
    assert.deepEqual(received, ['first', 'second']);

    await fiber.dispose();
    assert.equal(createdClients[1].destroyed, true);
  });

  it('registers command from child plugin and removes it when child disposes', async () => {
    const root = new Context();
    let fakeClient!: FakeClient;

    const fiber = root.use(DiscordPlugin, {
      intents: [],
      deployDebounceMs: 25,
      createClient: (opts) => {
        fakeClient = new FakeClient(opts);
        return fakeClient as unknown as Client;
      },
    });
    await fiber;

    const discord = root.discord as DiscordInternal;
    await discord.start('token');
    await delay(10);
    assert.equal(fakeClient.deployCalls.length, 1);
    assert.deepEqual(fakeClient.deployCalls[0], []);

    const childFiber = root.use({
      name: 'hello-child',
      inject: ['discord'],
      apply(ctx) {
        ctx.discord.command(makeCommand('hello'));
      },
    });
    await childFiber;

    await delay(50);
    assert.equal(fakeClient.deployCalls.length, 2);
    assert.deepEqual(
      fakeClient.deployCalls[1].map((c) => c.name),
      ['hello'],
    );

    await childFiber.dispose();
    await delay(50);
    assert.equal(fakeClient.deployCalls.length, 3);
    assert.deepEqual(fakeClient.deployCalls[2], []);

    await fiber.dispose();
  });

  it('debounces rapid command changes into a single deploy and skips identical deploys', async () => {
    const root = new Context();
    let fakeClient!: FakeClient;

    const fiber = root.use(DiscordPlugin, {
      intents: [],
      deployDebounceMs: 40,
      createClient: (opts) => {
        fakeClient = new FakeClient(opts);
        return fakeClient as unknown as Client;
      },
    });
    await fiber;

    const discord = root.discord as DiscordInternal;
    await discord.start('token');
    await delay(10);
    // Initial deploy on online (empty list)
    assert.equal(fakeClient.deployCalls.length, 1);

    // Register 3 commands rapidly -> should collapse into 1 deploy
    const disposeC = discord.command(makeCommand('charlie'));
    const disposeA = discord.command(makeCommand('alpha'));
    const disposeB = discord.command(makeCommand('beta'));

    await delay(80);
    assert.equal(fakeClient.deployCalls.length, 2);
    assert.deepEqual(
      fakeClient.deployCalls[1].map((c) => c.name),
      ['alpha', 'beta', 'charlie'],
    );

    // Remove and re-add the exact same command before debounce fires -> identical list, no redeploy!
    disposeB();
    discord.command(makeCommand('beta'));
    await delay(80);
    assert.equal(fakeClient.deployCalls.length, 2);

    disposeA();
    disposeC();
    await fiber.dispose();
  });

  it('never calls commands.set when deployCommands is false', async () => {
    const root = new Context();
    let fakeClient!: FakeClient;

    const fiber = root.use(DiscordPlugin, {
      intents: [],
      deployCommands: false,
      deployDebounceMs: 20,
      createClient: (opts) => {
        fakeClient = new FakeClient(opts);
        return fakeClient as unknown as Client;
      },
    });
    await fiber;

    const discord = root.discord as DiscordInternal;
    await discord.start('token');
    await delay(40);
    assert.equal(fakeClient.deployCalls.length, 0);

    const disposeCmd = discord.command(makeCommand('ping'));
    await delay(50);
    assert.equal(fakeClient.deployCalls.length, 0);

    disposeCmd();
    await delay(50);
    assert.equal(fakeClient.deployCalls.length, 0);

    await fiber.dispose();
  });

  it('throws on duplicate command name', async () => {
    const root = new Context();
    const fiber = root.use(DiscordPlugin, {
      intents: [],
      deployDebounceMs: 20,
      createClient: (opts) => new FakeClient(opts) as unknown as Client,
    });
    await fiber;

    const discord = root.discord as DiscordInternal;
    const disposeFirst = discord.command(makeCommand('ping'));

    assert.throws(() => {
      discord.command(makeCommand('ping'));
    }, /Duplicate slash command/);

    // After disposing the first, registering 'ping' again succeeds.
    disposeFirst();
    const disposeSecond = discord.command(makeCommand('ping'));
    disposeSecond();

    await fiber.dispose();
  });

  it('replies ephemerally when a command execute handler throws', async () => {
    const root = new Context();
    let fakeClient!: FakeClient;

    const fiber = root.use(DiscordPlugin, {
      intents: [],
      deployDebounceMs: 20,
      createClient: (opts) => {
        fakeClient = new FakeClient(opts);
        return fakeClient as unknown as Client;
      },
    });
    await fiber;

    const discord = root.discord as DiscordInternal;
    discord.command(
      makeCommand('boom', async () => {
        throw new Error('kaboom');
      }),
    );
    discord.command(
      makeCommand('boom-after-defer', async () => {
        throw new Error('deferred kaboom');
      }),
    );

    await discord.start('token');

    // Case 1: not yet replied/deferred -> calls reply() ephemerally
    const replies: unknown[] = [];
    const followUps: unknown[] = [];
    const interaction1 = {
      isChatInputCommand: () => true,
      commandName: 'boom',
      replied: false,
      deferred: false,
      reply: async (payload: unknown) => {
        replies.push(payload);
      },
      followUp: async (payload: unknown) => {
        followUps.push(payload);
      },
    };
    fakeClient.emit(Events.InteractionCreate, interaction1);
    await delay(20);

    assert.equal(replies.length, 1);
    assert.deepEqual(replies[0], {
      content: 'Something went wrong.',
      flags: MessageFlags.Ephemeral,
    });
    assert.equal(followUps.length, 0);

    // Case 2: already deferred -> calls followUp() ephemerally
    const replies2: unknown[] = [];
    const followUps2: unknown[] = [];
    const interaction2 = {
      isChatInputCommand: () => true,
      commandName: 'boom-after-defer',
      replied: false,
      deferred: true,
      reply: async (payload: unknown) => {
        replies2.push(payload);
      },
      followUp: async (payload: unknown) => {
        followUps2.push(payload);
      },
    };
    fakeClient.emit(Events.InteractionCreate, interaction2);
    await delay(20);

    assert.equal(replies2.length, 0);
    assert.equal(followUps2.length, 1);
    assert.deepEqual(followUps2[0], {
      content: 'Something went wrong.',
      flags: MessageFlags.Ephemeral,
    });

    await fiber.dispose();
  });
});
