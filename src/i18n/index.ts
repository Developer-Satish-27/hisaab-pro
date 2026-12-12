import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import hi from './hi.json';
import { getStoredLanguage, setStoredLanguage, type AppLanguage } from '../data/preferences';

export const SUPPORTED_LANGUAGES: readonly AppLanguage[] = ['en', 'hi'];

function syncDocumentLanguage(lang: AppLanguage): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
  }
}

export function initI18n(): typeof i18n {
  const initialLang = getStoredLanguage();
  syncDocumentLanguage(initialLang);

  if (!i18n.isInitialized) {
    void i18n.use(initReactI18next).init({
      resources: {
        en: { translation: en },
        hi: { translation: hi },
      },
      lng: initialLang,
      fallbackLng: 'en',
      interpolation: {
        escapeValue: false,
      },
    });
  }

  return i18n;
}

export async function changeAppLanguage(lang: AppLanguage): Promise<void> {
  setStoredLanguage(lang);
  syncDocumentLanguage(lang);
  await i18n.changeLanguage(lang);
}

initI18n();

export default i18n;
