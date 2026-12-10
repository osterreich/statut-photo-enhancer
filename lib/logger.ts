type LogContext = Record<string, string | number | boolean | null | undefined>;

function writeLog(
  level: "info" | "error",
  message: string,
  context?: LogContext,
  error?: unknown,
): void {
  console[level](JSON.stringify({
    ...context,
    timestamp: new Date().toISOString(),
    level,
    message,
    error: error instanceof Error
      ? { name: error.name, message: error.message, stack: error.stack }
      : undefined,
  }));
}

export const logger = {
  info(message: string, context?: LogContext): void {
    writeLog("info", message, context);
  },
  error(message: string, error?: unknown, context?: LogContext): void {
    writeLog("error", message, context, error);
  },
};
