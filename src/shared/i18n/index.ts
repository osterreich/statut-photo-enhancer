import messages from "./pl.json";

export const locale = "pl-PL";

type MessageKey = keyof typeof messages;

export function t(key: MessageKey, values?: Record<string, string | number>): string {
  const message = messages[key];
  return values ? message.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name])) : message;
}
