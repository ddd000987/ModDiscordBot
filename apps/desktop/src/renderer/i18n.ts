import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { FALLBACK_LANGUAGE } from '../shared/i18n.ts';

type LocaleDict = Record<string, unknown>;

const localeModules = import.meta.glob<LocaleDict>('../shared/locales/*.json', {
  eager: true,
  import: 'default',
});

const resources: Record<string, { translation: LocaleDict }> = {};
for (const [filePath, dict] of Object.entries(localeModules)) {
  const match = /\/([^/]+)\.json$/.exec(filePath.replaceAll('\\', '/'));
  if (match?.[1]) {
    resources[match[1]] = { translation: dict };
  }
}

void i18n.use(initReactI18next).init({
  resources,
  lng: FALLBACK_LANGUAGE,
  fallbackLng: FALLBACK_LANGUAGE,
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
