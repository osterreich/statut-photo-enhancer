type LogFields = Record<string, unknown>;

function writeLog(
  level: "info" | "error",
  group: string,
  message: string,
  { error, ...fields }: LogFields = {},
): void {
  console[level](JSON.stringify({
    ...fields,
    timestamp: new Date().toISOString(),
    group,
    level,
    message,
    error: error instanceof Error
      ? { name: error.name, message: error.message, stack: error.stack }
      : undefined,
  }));
}

export const logger = {
  info(group: string, message: string, fields?: LogFields): void {
    writeLog("info", group, message, fields);
  },
  error(group: string, message: string, fields?: LogFields): void {
    writeLog("error", group, message, fields);
  },
};
