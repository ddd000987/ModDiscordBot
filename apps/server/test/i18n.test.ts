import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  getAvailableLanguages,
  normalizePosixLocale,
  pickLocalizedText,
  resolveConsoleLanguage,
  translate,
} from '../src/i18n.ts';
import { LOCALES } from '../src/locales.ts';

describe('server i18n', () => {
  it('normalizes POSIX locale strings', () => {
    assert.equal(normalizePosixLocale('zh_TW.UTF-8'), 'zh-TW');
    assert.equal(normalizePosixLocale('en_US.UTF-8@euro'), 'en-US');
    assert.equal(normalizePosixLocale('C'), null);
    assert.equal(normalizePosixLocale('POSIX'), null);
    assert.equal(normalizePosixLocale(''), null);
  });

  it('prefers explicit MODDISCORDBOT_LANGUAGE env over system locales', () => {
    const res = resolveConsoleLanguage(
      { MODDISCORDBOT_LANGUAGE: 'zh-TW', LC_ALL: 'en_US.UTF-8' },
      ['en', 'zh-TW'],
      'en-US',
    );
    assert.deepEqual(res, { language: 'zh-TW', setting: 'zh-TW' });
  });

  it('uses LC_ALL / LC_MESSAGES / LANG when MODDISCORDBOT_LANGUAGE is unset or system', () => {
    assert.deepEqual(
      resolveConsoleLanguage({ MODDISCORDBOT_LANGUAGE: 'system', LC_ALL: 'zh_HK.UTF-8' }, ['en', 'zh-TW'], 'en-US'),
      { language: 'zh-TW', setting: 'system' },
    );
    assert.deepEqual(
      resolveConsoleLanguage({ LC_ALL: 'C', LC_MESSAGES: 'zh_MO.UTF-8' }, ['en', 'zh-TW'], 'en-US'),
      { language: 'zh-TW', setting: 'system' },
    );
    assert.deepEqual(
      resolveConsoleLanguage({ LANG: 'zh_Hant_TW.UTF-8' }, ['en', 'zh-TW'], 'en-US'),
      { language: 'zh-TW', setting: 'system' },
    );
  });

  it('falls back to Intl locale and then en', () => {
    assert.deepEqual(resolveConsoleLanguage({}, ['en', 'zh-TW'], 'zh-TW'), {
      language: 'zh-TW',
      setting: 'system',
    });
    assert.deepEqual(resolveConsoleLanguage({}, ['en', 'zh-TW'], 'fr-FR'), {
      language: 'en',
      setting: 'system',
    });
  });

  it('picks localized text with fallback to en', () => {
    const text = { en: 'Hello', 'zh-TW': '你好' };
    assert.equal(pickLocalizedText(text, 'zh-TW'), '你好');
    assert.equal(pickLocalizedText(text, 'zh-HK'), '你好');
    assert.equal(pickLocalizedText(text, 'en'), 'Hello');
    assert.equal(pickLocalizedText({ en: 'Only EN' }, 'zh-TW'), 'Only EN');
  });

  it('loads en and zh-TW locales with identical key sets', () => {
    const available = getAvailableLanguages();
    assert.ok(available.includes('en'));
    assert.ok(available.includes('zh-TW'));

    const localesDir = path.resolve(import.meta.dirname, '..', 'src', 'locales');
    const files = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json'));
    assert.ok(files.length >= 2);

    const enKeys = Object.keys(LOCALES.en!).sort();
    for (const file of files) {
      const code = file.slice(0, -'.json'.length);
      const keys = Object.keys(LOCALES[code]!).sort();
      assert.deepEqual(keys, enKeys, `Locale ${code} keys do not match en.json`);
    }

    assert.equal(
      translate('zh-TW', 'plugins.enabled', { id: 'ticket' }),
      '已啟用插件 "ticket"。',
    );
  });
});
