/**
 * Live check of the /api/ai endpoints as the admin demo user (S17 to S19).
 * Usage: npm run smoke:ai -- summary | support "customer message" | description [productId]
 * The backend must be running and the demo users must be in .env. Prints responses only.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env'),
  quiet: true,
});

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const [mode, ...rest] = process.argv.slice(2);
const base = `http://localhost:${process.env.PORT ?? '3001'}`;
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
if (!email || !password) fail('Missing ADMIN_EMAIL or ADMIN_PASSWORD in .env');

const login = await fetch(`${base}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
});
if (!login.ok) fail(`Login failed (${login.status}).`);
const { token } = (await login.json()) as { token: string };
const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

async function post(url: string, body: unknown): Promise<void> {
  const res = await fetch(`${base}${url}`, { method: 'POST', headers, body: JSON.stringify(body) });
  console.log(res.status, JSON.stringify(await res.json(), null, 2));
}

if (mode === 'summary') await post('/api/ai/dashboard-summary', { refresh: true });
else if (mode === 'support')
  await post('/api/ai/support-reply', { customerMessage: rest.join(' ') });
else if (mode === 'description') {
  let id = Number(rest[0]);
  if (!id) {
    const list = (await (await fetch(`${base}/api/products?pageSize=1`, { headers })).json()) as {
      items?: { id: number }[];
    };
    id = list.items?.[0]?.id ?? fail('No product found.');
  }
  await post('/api/ai/product-descriptions', { productId: id });
} else fail('Usage: smoke:ai -- summary | support "message" | description [productId]');
