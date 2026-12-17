import en from "./en.json";
import pl from "./pl.json";

const messagesByLocale = { "pl-PL": pl, en } satisfies Record<string, typeof pl>;

export const locale = "pl-PL" satisfies keyof typeof messagesByLocale;

const messages = messagesByLocale[locale];

type MessageKey = keyof typeof messages;

export function t(key: MessageKey, values?: Record<string, string | number>): string {
  const message = messages[key];
  return values ? message.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name])) : message;
}
