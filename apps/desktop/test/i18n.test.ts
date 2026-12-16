import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { detectLanguage, pickLocalizedText, resolveAppLanguage } from '../src/shared/i18n.ts';

const AVAILABLE = ['en', 'zh-TW'];

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, next));
    } else {
      keys.push(next);
    }
  }
  return keys.sort();
}

describe('language detection and locales', () => {
  it('maps Traditional Chinese variants to zh-TW and others to en', () => {
    assert.equal(detectLanguage(['zh-TW'], AVAILABLE), 'zh-TW');
    assert.equal(detectLanguage(['zh-HK'], AVAILABLE), 'zh-TW');
    assert.equal(detectLanguage(['zh-MO'], AVAILABLE), 'zh-TW');
    assert.equal(detectLanguage(['zh-Hant-TW'], AVAILABLE), 'zh-TW');
    assert.equal(detectLanguage(['zh-CN'], AVAILABLE), 'en');
    assert.equal(detectLanguage(['ja-JP', 'zh-HK'], AVAILABLE), 'zh-TW');
    assert.equal(detectLanguage(['fr-FR', 'de-DE'], AVAILABLE), 'en');
    assert.equal(detectLanguage([], AVAILABLE), 'en');
  });

  it('respects explicit language setting over system locales', () => {
    assert.equal(resolveAppLanguage('en', ['zh-TW'], AVAILABLE), 'en');
    assert.equal(resolveAppLanguage('zh-TW', ['en-US'], AVAILABLE), 'zh-TW');
    assert.equal(resolveAppLanguage('system', ['zh-Hant'], AVAILABLE), 'zh-TW');
  });

  it('picks localized text with en fallback', () => {
    const text = { en: 'Hello', 'zh-TW': '你好' };
    assert.equal(pickLocalizedText(text, 'zh-TW'), '你好');
    assert.equal(pickLocalizedText(text, 'zh-HK'), '你好');
    assert.equal(pickLocalizedText(text, 'ja'), 'Hello');
  });

  it('keeps en.json and zh-TW.json keys in sync', () => {
    const localesDir = path.resolve(import.meta.dirname, '..', 'src', 'shared', 'locales');
    const en = JSON.parse(fs.readFileSync(path.join(localesDir, 'en.json'), 'utf8')) as Record<string, unknown>;
    const zhTw = JSON.parse(fs.readFileSync(path.join(localesDir, 'zh-TW.json'), 'utf8')) as Record<string, unknown>;
    assert.deepEqual(flattenKeys(zhTw), flattenKeys(en));
  });
});
