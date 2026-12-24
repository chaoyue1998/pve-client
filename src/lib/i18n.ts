import { getLocales, useLocales } from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import i18n, { changeLanguage, use as registerPlugin } from 'i18next';
import { useEffect } from 'react';
import { initReactI18next } from 'react-i18next';

import en from '@/locales/en.json';
import zh from '@/locales/zh.json';

const resources = { en: { translation: en }, zh: { translation: zh } } satisfies
  Record<string, { translation: typeof en }>;

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: typeof resources.en;
  }
}

export type Language = 'system' | keyof typeof resources;
const key = 'profile.language';

function readPreference(): Language {
  try {
    const saved = SecureStore.getItem(key);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // Use the system language if the keychain is unavailable.
  }
  return 'system';
}

let preference = readPreference();
export const languagePreference = () => preference;

function resolve(systemLanguage: string | null) {
  if (preference !== 'system') return preference;
  return systemLanguage === 'zh' ? 'zh' : 'en';
}

void registerPlugin(initReactI18next).init({
  resources,
  lng: resolve(getLocales()[0].languageCode),
  fallbackLng: 'en',
  initAsync: false,
  interpolation: { escapeValue: false },
});

export function chooseLanguage(next: Language) {
  SecureStore.setItem(key, next, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  preference = next;
  void changeLanguage(resolve(getLocales()[0].languageCode));
}

export function useSystemLanguage() {
  const [locale] = useLocales();
  useEffect(() => {
    const language = resolve(locale.languageCode);
    if (i18n.language !== language) void changeLanguage(language);
  }, [locale.languageCode]);
}
