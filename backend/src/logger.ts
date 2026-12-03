import pino, { type DestinationStream, type LoggerOptions } from 'pino';
import { config } from './config.js';

/** Paths pino replaces with "[redacted]". Customer name, email and phone must never be logged. */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'password',
  'token',
  'email',
  'phone',
  '*.password',
  '*.token',
  '*.email',
  '*.phone',
  '*.*.password',
  '*.*.token',
  '*.*.email',
  '*.*.phone',
];

/** Values that look like secrets even when they sit under an unexpected key. */
const SECRET_PATTERNS: RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{8,}/g, // Anthropic API keys
  /\bpa-[A-Za-z0-9_-]{16,}/g, // Voyage API keys
  /\bsk-[A-Za-z0-9_-]{20,}/g, // generic sk- keys
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, // bearer tokens
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, // JWTs
];

export function scrubSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((acc, pattern) => acc.replace(pattern, '[redacted]'), text);
}

function scrubValue(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return scrubSecrets(value);
  if (depth <= 0 || typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth - 1));
  if (value instanceof Error) return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = scrubValue(v, depth - 1);
  return out;
}

export function createLogger(destination?: DestinationStream, level = config.LOG_LEVEL) {
  const options: LoggerOptions = {
    level,
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    formatters: {
      log: (obj) => scrubValue(obj, 6) as Record<string, unknown>,
    },
    hooks: {
      logMethod(args, method) {
        // Scrub the message string (and printf-style string arguments).
        const scrubbed = args.map((a) => (typeof a === 'string' ? scrubSecrets(a) : a));
        return method.apply(this, scrubbed as Parameters<typeof method>);
      },
    },
  };
  if (destination) return pino(options, destination);
  if (config.NODE_ENV === 'development') {
    return pino({ ...options, transport: { target: 'pino-pretty' } });
  }
  return pino(options);
}

export const logger = createLogger();
