import { useEffect, useState } from 'react';
import { APP_NAME } from '@shoppulse/shared';

export function App() {
  const [health, setHealth] = useState('checking…');

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json() as Promise<{ status: string }>)
      .then((body) => setHealth(body.status))
      .catch(() => setHealth('unreachable'));
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2">
      <h1 className="text-3xl font-semibold">{APP_NAME}</h1>
      <p className="text-slate-600">API health: {health}</p>
    </main>
  );
}
