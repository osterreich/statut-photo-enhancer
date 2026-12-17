import en from "./en.json";
import pl from "./pl.json";

const messagesByLocale = { "pl-PL": pl, en } satisfies Record<string, typeof pl>;

export type Locale = keyof typeof messagesByLocale;
export const defaultLocale: Locale = "pl-PL";
export const languageNames = { "pl-PL": "PL", en: "EN" } satisfies Record<Locale, string>;

type MessageKey = keyof typeof pl;
export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && Object.hasOwn(messagesByLocale, value);
}

export function getTranslator(locale: Locale): Translate {
  const messages = messagesByLocale[locale];
  return (key, values) => {
    const message = messages[key];
    return values ? message.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name])) : message;
  };
}

export const t = getTranslator(defaultLocale);
