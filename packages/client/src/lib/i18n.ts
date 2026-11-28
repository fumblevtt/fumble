import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import HttpBackend from 'i18next-http-backend';
import { initReactI18next } from 'react-i18next';

export const LANGUAGES = ['en-US', 'de-DE'] as const;
export type Language = (typeof LANGUAGES)[number];

// Keys are flat and dotted ("scenes.drawer.title"), so dots do not nest.
void i18n
  .use(HttpBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    supportedLngs: LANGUAGES,
    fallbackLng: 'en-US',
    load: 'currentOnly',
    keySeparator: false,
    nsSeparator: false,
    interpolation: { escapeValue: false },
    backend: { loadPath: '/locales/{{lng}}/translation.json' },
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: 'fumblevtt.language',
      caches: ['localStorage'],
      convertDetectedLanguage: (detected): Language =>
        detected.toLowerCase().startsWith('de') ? 'de-DE' : 'en-US',
    },
  });

export default i18n;
