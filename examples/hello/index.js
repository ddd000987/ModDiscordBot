import { definePlugin } from '@moddiscordbot/sdk';
import { SlashCommandBuilder } from 'discord.js';

export default definePlugin({
  name: 'hello',
  inject: ['discord'],
  apply(ctx) {
    ctx.discord.command({
      data: new SlashCommandBuilder()
        .setName('hello')
        .setDescription('Say hello')
        .setDescriptionLocalizations({ 'zh-TW': '打招呼' })
        .toJSON(),
      execute: (i) => i.reply(`Hello, ${i.user.displayName}!`),
    });
  },
});
