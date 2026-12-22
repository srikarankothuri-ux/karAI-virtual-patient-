/**
 * Structured JSON logger. One line per event so Vercel log drains, Datadog or
 * any log pipeline can index request ids, latencies and error codes.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';
const LEVEL_RANK: Record<Level | 'silent', number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

export interface Logger {
  debug(msg: string, fields?: Record<string, unknown>): void;
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
  child(fields: Record<string, unknown>): Logger;
}

function threshold(): number {
  const configured = (process.env.KARAI_LOG_LEVEL ?? 'info') as Level | 'silent';
  return LEVEL_RANK[configured] ?? LEVEL_RANK.info;
}

export function createLogger(base: Record<string, unknown> = {}): Logger {
  const write = (level: Level, msg: string, fields?: Record<string, unknown>) => {
    if (LEVEL_RANK[level] < threshold()) return;
    const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, service: 'karai', ...base, ...fields });
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
  };
  return {
    debug: (m, f) => write('debug', m, f),
    info: (m, f) => write('info', m, f),
    warn: (m, f) => write('warn', m, f),
    error: (m, f) => write('error', m, f),
    child: (fields) => createLogger({ ...base, ...fields }),
  };
}
