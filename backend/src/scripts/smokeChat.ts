/**
 * Streams one real chat request in the terminal:
 *   npm run smoke:chat -- --role admin "What were our top 5 products last month?"
 * The backend must be running (`npm run dev`) and the demo users must be in .env.
 * Prints each stream event on its own line and never prints tokens or passwords.
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env'),
  quiet: true,
});

function parseArgs(argv: string[]): { role: 'admin' | 'analyst'; question: string } {
  let role: string = 'admin';
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (arg === '--role') role = argv[++i] ?? '';
    else rest.push(arg);
  }
  if (role !== 'admin' && role !== 'analyst')
    fail(`--role must be admin or analyst, got "${role}"`);
  const question = rest.join(' ').trim();
  if (!question) fail('Usage: npm run smoke:chat -- --role admin "your question"');
  return { role, question };
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const { role, question } = parseArgs(process.argv.slice(2));
const base = `http://localhost:${process.env.PORT ?? '3001'}`;
const email = process.env[role === 'admin' ? 'ADMIN_EMAIL' : 'ANALYST_EMAIL'];
const password = process.env[role === 'admin' ? 'ADMIN_PASSWORD' : 'ANALYST_PASSWORD'];
if (!email || !password)
  fail(`Missing ${role.toUpperCase()}_EMAIL or ${role.toUpperCase()}_PASSWORD in .env`);

const login = await fetch(`${base}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
});
if (!login.ok) fail(`Login failed (${login.status}). Is the backend running and the DB seeded?`);
const { token } = (await login.json()) as { token: string };

const conversationId = randomUUID();
console.log(`> ${role}: ${question}\n`);
const res = await fetch(`${base}/api/chat`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  body: JSON.stringify({ conversationId, message: question }),
});
if (!res.ok || !res.body) fail(`Chat failed (${res.status}): ${await res.text()}`);

const counts: Record<string, number> = {};
let inText = false;
const decoder = new TextDecoder();
let buffer = '';

function show(type: string, data: Record<string, unknown>): void {
  counts[type] = (counts[type] ?? 0) + 1;
  if (type === 'text') {
    process.stdout.write(String(data.delta));
    inText = true;
    return;
  }
  if (inText) process.stdout.write('\n');
  inText = false;
  console.log(
    `[${type}] ${JSON.stringify(Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'type')))}`,
  );
}

for await (const chunk of res.body as AsyncIterable<Uint8Array>) {
  buffer += decoder.decode(chunk, { stream: true });
  let boundary: number;
  while ((boundary = buffer.indexOf('\n\n')) !== -1) {
    const frame = buffer.slice(0, boundary);
    buffer = buffer.slice(boundary + 2);
    const dataLine = frame.split('\n').find((l) => l.startsWith('data: '));
    if (!dataLine) continue; // heartbeat comment
    const data = JSON.parse(dataLine.slice(6)) as Record<string, unknown>;
    show(String(data.type), data);
  }
}
if (inText) process.stdout.write('\n');
console.log(`\nevents: ${JSON.stringify(counts)}`);
