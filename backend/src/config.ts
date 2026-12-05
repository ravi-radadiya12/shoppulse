import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: path.join(rootDir, '.env'), quiet: true });

/** `.env.example` placeholders that must be replaced before the app starts. */
const PLACEHOLDER = /PASTE_RANDOM|CHOOSE_DEMO/;
const notPlaceholder = (v: string): boolean => !PLACEHOLDER.test(v);
const PLACEHOLDER_MESSAGE = 'Replace the placeholder from .env.example with a real value';

/** A real calendar date (rejects 2026-13-45 and 2026-02-31). */
function isCalendarDate(v: string): boolean {
  const [y, m, d] = v.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// S00–S04 vars are required. Later vars are optional until their session makes them required.
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  FRONTEND_ORIGIN: z.string().url().default('http://localhost:5173'),
  LOG_FILE: z.string().min(1).optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Console log stream. The MCP stdio server needs `stderr`: its stdout carries the protocol. */
  LOG_DESTINATION: z.enum(['stdout', 'stderr']).default('stdout'),
  /** S21: the seeded user (email) the MCP server acts as. */
  SHOPPULSE_MCP_USER: z.string().email().optional(),
  DEMO_TODAY: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isCalendarDate, 'DEMO_TODAY must be a real date (YYYY-MM-DD)'),
  POSTGRES_USER: z.string().min(1),
  POSTGRES_PASSWORD: z.string().min(1).refine(notPlaceholder, PLACEHOLDER_MESSAGE),
  POSTGRES_DB: z.string().min(1),
  POSTGRES_PORT: z.coerce.number().int().positive().default(5432),
  APP_DB_PASSWORD: z.string().min(1).refine(notPlaceholder, PLACEHOLDER_MESSAGE),
  CHAT_READONLY_PASSWORD: z.string().min(1).refine(notPlaceholder, PLACEHOLDER_MESSAGE),
  DATABASE_URL_OWNER: z.string().min(1),
  DATABASE_URL: z.string().min(1),
  DATABASE_URL_READONLY: z.string().min(1),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters')
    .refine(notPlaceholder, PLACEHOLDER_MESSAGE),
  // Optional until later sessions
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(1).refine(notPlaceholder, PLACEHOLDER_MESSAGE).optional(),
  ANALYST_EMAIL: z.string().email().optional(),
  ANALYST_PASSWORD: z.string().min(1).refine(notPlaceholder, PLACEHOLDER_MESSAGE).optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  /** Kill switch: '0' turns the chat off (needs a restart to change). */
  CHAT_ENABLED: z.enum(['0', '1']).default('1'),
  CHAT_MODEL: z.string().default('claude-haiku-5-5'),
  VOYAGE_API_KEY: z.string().optional(),
  VOYAGE_MODEL: z.string().default('voyage-4'),
  EMBEDDING_DIM: z.coerce.number().int().positive().default(1024),
  RUN_LIVE: z.enum(['0', '1']).default('0'),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  return envSchema.parse(source);
}

/** Short startup message that names the variables but never prints their values (R01-12). */
export function parseEnvOrExit(source: Record<string, string | undefined>): Env {
  const parsed = envSchema.safeParse(source);
  if (parsed.success) return parsed.data;
  const names = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? 'env')))];
  throw new Error(
    `Missing or invalid environment variables: ${names.join(', ')}. See .env.example.`,
  );
}

export const config: Env = parseEnvOrExit(process.env);
