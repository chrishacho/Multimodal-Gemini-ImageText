type LogMeta = Record<string, unknown> | undefined;

function format(level: "INFO" | "WARN" | "ERROR", message: string, meta?: LogMeta): string {
  const payload = {
    level,
    timestamp: new Date().toISOString(),
    message,
    ...(meta ? { meta } : {}),
  };
  return JSON.stringify(payload);
}

export const logger = {
  info(message: string, meta?: LogMeta): void {
    console.log(format("INFO", message, meta));
  },
  warn(message: string, meta?: LogMeta): void {
    console.warn(format("WARN", message, meta));
  },
  error(message: string, meta?: LogMeta): void {
    console.error(format("ERROR", message, meta));
  },
};
