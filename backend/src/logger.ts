import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pino, { type DestinationStream, type LoggerOptions } from 'pino';
import { config } from './config.js';

/** Where JSON log lines are also written in development, for `npm run logs:demo` (git-ignored). */
export const DEFAULT_LOG_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../storage/logs/app.log',
);

/** `LOG_FILE` wins; otherwise development writes the default file; tests and production do not. */
export function logFilePath(): string | undefined {
  if (config.LOG_FILE) return path.resolve(config.LOG_FILE);
  return config.NODE_ENV === 'development' ? DEFAULT_LOG_FILE : undefined;
}

/** Paths pino replaces with "[redacted]". Customer name, email and phone must never be logged. */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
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

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const PHONE_PATTERN = /(?<!\d)(?:\+91[ -]?|0)?[6-9]\d{4}[ -]?\d{5}(?!\d)/g;

export function scrubSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((acc, pattern) => acc.replace(pattern, '[redacted]'), text);
}

/** Secrets plus e-mail addresses and phone numbers that appear inside free text. */
export function scrubText(text: string): string {
  return scrubSecrets(text)
    .replace(EMAIL_PATTERN, '[redacted]')
    .replace(PHONE_PATTERN, '[redacted]');
}

/** Keys whose value is personal data or a credential, at any depth and in any casing style. */
const SENSITIVE_KEY =
  /(?:e-?mail|phone|mobile|password|passwd|token|authorization|api[-_]?key|secret|cookie)$/i;
const CUSTOMER_NAME_KEY = /^(?:customer|user|shopper|buyer)[_-]?name$/i;
const NAME_PARENT_KEY = /customer|user|shopper|buyer/i;
const MAX_SCRUB_DEPTH = 10;

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

function scrubValue(value: unknown, depth: number, parentKey = ''): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (depth <= 0 || typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth - 1, parentKey));
  // Errors, req and res are handled by their serializers; copying them would lose getters (R03-02).
  if (!isPlainObject(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    const sensitive =
      SENSITIVE_KEY.test(k) ||
      CUSTOMER_NAME_KEY.test(k) ||
      (k.toLowerCase() === 'name' && NAME_PARENT_KEY.test(parentKey));
    out[k] = sensitive ? '[redacted]' : scrubValue(v, depth - 1, k);
  }
  return out;
}

/** Error serializer that also scrubs the message and stack (R01-01). */
function serializeError(err: unknown): unknown {
  const plain = pino.stdSerializers.err(err as Error) as unknown as Record<string, unknown>;
  // The std serializer returns an object with a custom prototype, so copy it into a plain one first.
  return scrubValue({ ...plain }, MAX_SCRUB_DEPTH);
}

/** File descriptor for console logs: 1 (stdout) by default, 2 (stderr) for the MCP stdio server. */
export function consoleFd(destination: 'stdout' | 'stderr' = config.LOG_DESTINATION): 1 | 2 {
  return destination === 'stderr' ? 2 : 1;
}

export function createLogger(destination?: DestinationStream, level = config.LOG_LEVEL) {
  const options: LoggerOptions = {
    level,
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    formatters: {
      log: (obj) => scrubValue(obj, MAX_SCRUB_DEPTH) as Record<string, unknown>,
    },
    serializers: { err: serializeError },
    hooks: {
      logMethod(args, method) {
        // Scrub the message string (and printf-style string arguments).
        const scrubbed = args.map((a) => (typeof a === 'string' ? scrubText(a) : a));
        return method.apply(this, scrubbed as Parameters<typeof method>);
      },
    },
  };
  if (destination) return pino(options, destination);
  const fd = consoleFd();
  const file = logFilePath();
  const fileTarget = file
    ? [{ target: 'pino/file', level, options: { destination: file, mkdir: true } }]
    : [];
  if (config.NODE_ENV === 'development') {
    return pino({
      ...options,
      transport: {
        targets: [{ target: 'pino-pretty', level, options: { destination: fd } }, ...fileTarget],
      },
    });
  }
  if (fileTarget.length > 0) {
    return pino({
      ...options,
      transport: {
        targets: [{ target: 'pino/file', level, options: { destination: fd } }, ...fileTarget],
      },
    });
  }
  return pino(options, pino.destination(fd));
}

export const logger = createLogger();
