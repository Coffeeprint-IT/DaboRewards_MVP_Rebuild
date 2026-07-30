import { createContext, useContext, useState, useCallback, useMemo, ReactNode } from 'react';
import { translations, type Locale, LOCALES } from './translations';

const STORAGE_KEY = 'dabo:lang';

function readStoredLocale(): Locale {
  try {
    const v = localStorage.getItem(STORAGE_KEY) as Locale | null;
    if (v && LOCALES.some((l) => l.code === v)) return v;
  } catch { /* ignore */ }
  return 'en';
}

/** Resolve a dot-path ('account.title') against a locale dict, with fallbacks. */
function resolve(locale: Locale, key: string): string | undefined {
  const walk = (dict: unknown): string | undefined => {
    let cur: unknown = dict;
    for (const part of key.split('.')) {
      if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
        cur = (cur as Record<string, unknown>)[part];
      } else {
        return undefined;
      }
    }
    return typeof cur === 'string' ? cur : undefined;
  };
  return walk(translations[locale]) ?? walk(translations.en);
}

interface LanguageContextValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  /** Translate a key; `vars` interpolates {name} placeholders. */
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readStoredLocale);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    try { localStorage.setItem(STORAGE_KEY, l); } catch { /* ignore */ }
    if (typeof document !== 'undefined') document.documentElement.lang = l;
  }, []);

  const t = useCallback((key: string, vars?: Record<string, string | number>) => {
    let str = resolve(locale, key) ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    return str;
  }, [locale]);

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useTranslation(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useTranslation must be used within LanguageProvider');
  return ctx;
}
