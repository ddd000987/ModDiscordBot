import { definePlugin } from '@moddiscordbot/sdk';
import { MessageFlags, SlashCommandBuilder } from 'discord.js';

export default definePlugin({
  name: 'hello',
  inject: ['discord'],
  apply(ctx, config = {}) {
    const greeting = typeof config.greeting === 'string' && config.greeting ? config.greeting : 'Hello';
    const ephemeral = Boolean(config.ephemeral);

    ctx.discord.command({
      data: new SlashCommandBuilder()
        .setName('hello')
        .setDescription('Say hello')
        .setDescriptionLocalizations({ 'zh-TW': '打招呼' })
        .toJSON(),
      execute: (i) => {
        const content = `${greeting}, ${i.user.displayName}!`;
        return ephemeral
          ? i.reply({ content, flags: MessageFlags.Ephemeral })
          : i.reply(content);
      },
    });
  },
});
