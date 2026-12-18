/**
 * Public API for ModDiscordBot plugins.
 *
 * Plugins import only from this package (and optionally `discord.js`).
 * At runtime the core maps both specifiers to its own copies, so every plugin
 * shares one Cordis instance and one discord.js instance.
 */
import { Context, Service } from 'cordis';
export { Context, Service };
/** Current plugin API version. A plugin whose `apiVersion` differs is not loaded. */
export const API_VERSION = 1;
/** Identity helper for plugin authors (gives typing in editors). */
export function definePlugin(plugin) {
    return plugin;
}
/**
 * Map a Discord or system locale (`zh-TW`, `zh-HK`, `en-US`, ...) to one of the
 * available languages. Traditional Chinese locales map to `zh-TW`; anything unknown maps to `en`.
 */
export function pickLanguage(locale, available) {
    if (locale) {
        if (available.includes(locale))
            return locale;
        const lower = locale.toLowerCase();
        if (/^zh-(tw|hk|mo|hant)/.test(lower) && available.includes('zh-TW'))
            return 'zh-TW';
        const base = lower.split('-')[0];
        const match = available.find((l) => l.toLowerCase() === base);
        if (match)
            return match;
    }
    return 'en';
}
/**
 * Create a translator from language -> messages. `en` is the fallback for missing keys.
 *
 * ```js
 * const t = createTranslator({ en, 'zh-TW': zhTW })
 * t(interaction.locale, 'ticket.opened', { channel: '#ticket-0001' })
 * ```
 */
export function createTranslator(languages) {
    const available = Object.keys(languages);
    return (locale, key, vars) => {
        const lang = pickLanguage(locale, available);
        const text = languages[lang]?.[key] ?? languages.en[key] ?? key;
        if (!vars)
            return text;
        return text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all));
    };
}
