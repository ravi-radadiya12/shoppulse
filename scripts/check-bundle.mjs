#!/usr/bin/env node
// Builds the frontend and scans frontend/dist for secrets (S16, plan §14.1 "Secrets exposure").
// Looks for key prefixes and, when present in .env, the actual secret values. Never prints values.
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env'), quiet: true });

if (!process.argv.includes('--no-build')) {
  execSync('npm run build -w frontend', { cwd: root, stdio: 'inherit' });
}

const dist = path.join(root, 'frontend', 'dist');

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* files(full);
    else yield full;
  }
}

const prefixes = [
  ['Anthropic key prefix "sk-ant"', 'sk-ant'],
  ['Voyage key prefix "pa-"', /\bpa-[A-Za-z0-9_-]{16,}/],
];
const valueNames = [
  'ANTHROPIC_API_KEY',
  'VOYAGE_API_KEY',
  'JWT_SECRET',
  'ADMIN_PASSWORD',
  'ANALYST_PASSWORD',
  'POSTGRES_PASSWORD',
  'APP_DB_PASSWORD',
  'CHAT_READONLY_PASSWORD',
];

const problems = [];
let scanned = 0;
for (const file of files(dist)) {
  const content = readFileSync(file, 'utf8');
  scanned++;
  const rel = path.relative(root, file);
  for (const [label, pattern] of prefixes) {
    const hit = typeof pattern === 'string' ? content.includes(pattern) : pattern.test(content);
    if (hit) problems.push(`${rel}: contains ${label}`);
  }
  for (const name of valueNames) {
    const value = process.env[name];
    if (value && value.length >= 6 && content.includes(value)) {
      problems.push(`${rel}: contains the value of ${name}`);
    }
  }
}

if (scanned === 0) {
  console.error('frontend/dist is empty: the build did not produce files.');
  process.exit(1);
}
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Scanned ${scanned} files in frontend/dist: no secrets found.`);
