import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const names = process.argv.slice(2);

let text;
try {
  text = readFileSync(resolve(root, '.env'), 'utf8');
} catch {
  console.log('Missing: .env file');
  process.exit(1);
}

const values = new Map();
for (const line of text.split(/\r?\n/)) {
  const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
  if (!m) continue;
  values.set(m[1], m[2].trim().replace(/^(['"])(.*)\1$/, '$2'));
}

/** `.env.example` placeholders in any spelling (`__PASTE_RANDOM_1__`, `**PASTE_RANDOM_1**`). */
const missing = names.filter((n) => {
  const v = values.get(n);
  return !v || /PASTE_RANDOM|CHOOSE_DEMO/.test(v);
});

if (missing.length === 0) {
  console.log('OK');
} else {
  console.log(`Missing: ${missing.join(', ')}`);
  process.exit(1);
}
