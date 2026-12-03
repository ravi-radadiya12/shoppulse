import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { LIMITS } from '../config/limits.js';
import { Embedder, type EmbedClient } from './embed.js';

const DIM = 4;
const log = pino({ level: 'silent' });

function fakeClient(
  impl?: (texts: string[], call: number) => ReturnType<EmbedClient['embed']>,
): EmbedClient & { calls: { texts: string[]; inputType: string }[] } {
  const calls: { texts: string[]; inputType: string }[] = [];
  return {
    calls,
    embed(request) {
      calls.push({ texts: request.input, inputType: request.inputType });
      if (impl) return impl(request.input, calls.length);
      return Promise.resolve({
        // Returned out of order on purpose: the embedder sorts by index.
        data: request.input
          .map((t, index) => ({ index, embedding: Array.from({ length: DIM }, () => t.length) }))
          .reverse(),
        usage: { totalTokens: request.input.length * 10 },
      });
    },
  };
}

const make = (client: EmbedClient, cachePath: string | null = null) =>
  new Embedder({
    client,
    model: 'm1',
    dimension: DIM,
    cachePath,
    log,
    sleep: () => Promise.resolve(),
  });

describe('embedDocuments', () => {
  it('batches, uses the document input type and keeps the input order', async () => {
    const client = fakeClient();
    const texts = Array.from({ length: LIMITS.embedBatchSize + 5 }, (_, i) => 'x'.repeat(i + 1));
    const { vectors, tokens } = await make(client).embedDocuments(texts);
    expect(client.calls.map((c) => c.texts.length)).toEqual([LIMITS.embedBatchSize, 5]);
    expect(client.calls.every((c) => c.inputType === 'document')).toBe(true);
    expect(vectors.map((v) => v[0])).toEqual(texts.map((t) => t.length));
    expect(tokens).toBe(texts.length * 10);
  });

  it('rejects a vector whose length is not EMBEDDING_DIM, without retrying', async () => {
    const client = fakeClient(() => Promise.resolve({ data: [{ index: 0, embedding: [1, 2] }] }));
    await expect(make(client).embedDocuments(['a'])).rejects.toThrow(/2 dimensions, expected 4/);
    expect(client.calls).toHaveLength(1);
  });

  it('rejects a response with the wrong number of embeddings', async () => {
    const client = fakeClient(() => Promise.resolve({ data: [] }));
    await expect(make(client).embedDocuments(['a', 'b'])).rejects.toThrow(/0 embeddings for 2/);
  });

  it('retries a 429 and then succeeds', async () => {
    const sleep = vi.fn(() => Promise.resolve());
    const client = fakeClient((texts, call) =>
      call === 1
        ? Promise.reject(Object.assign(new Error('slow down'), { statusCode: 429 }))
        : Promise.resolve({
            data: texts.map((_, index) => ({ index, embedding: [1, 1, 1, 1] })),
            usage: { totalTokens: 3 },
          }),
    );
    const embedder = new Embedder({
      client,
      model: 'm1',
      dimension: DIM,
      cachePath: null,
      log,
      sleep,
    });
    const res = await embedder.embedDocuments(['a']);
    expect(res.tokens).toBe(3);
    expect(client.calls).toHaveLength(2);
    expect(sleep).toHaveBeenCalledWith(LIMITS.embedRetryBaseDelayMs);
  });

  it('does not retry a 400', async () => {
    const client = fakeClient(() =>
      Promise.reject(Object.assign(new Error('bad'), { statusCode: 400 })),
    );
    await expect(make(client).embedDocuments(['a'])).rejects.toThrow('bad');
    expect(client.calls).toHaveLength(1);
  });

  it('gives up after the maximum attempts', async () => {
    const client = fakeClient(() =>
      Promise.reject(Object.assign(new Error('down'), { statusCode: 503 })),
    );
    await expect(make(client).embedDocuments(['a'])).rejects.toThrow('down');
    expect(client.calls).toHaveLength(LIMITS.embedDocMaxAttempts);
  });
});

describe('embedQuery and the query cache', () => {
  it('uses the query input type and serves the second call from memory', async () => {
    const client = fakeClient();
    const embedder = make(client);
    const a = await embedder.embedQuery('How long is delivery?');
    const b = await embedder.embedQuery('  How long is delivery?  ');
    expect(a).toEqual(b);
    expect(client.calls).toHaveLength(1);
    expect(client.calls[0]?.inputType).toBe('query');
  });

  it('persists to the cache file and a new embedder reads it without calling the API', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'qcache-'));
    const file = path.join(dir, 'query-cache.json');
    await make(fakeClient(), file).embedQuery('cached question');
    const saved = JSON.parse(await readFile(file, 'utf8')) as Record<string, number[]>;
    expect(Object.keys(saved)).toEqual(['m1|4|cached question']);

    const client = fakeClient(() => Promise.reject(new Error('API must not be called')));
    const vector = await make(client, file).embedQuery('cached question');
    expect(vector).toHaveLength(DIM);
    expect(client.calls).toHaveLength(0);
  });

  it('keys by model and dimension, so another model does not reuse vectors', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'qcache-'));
    const file = path.join(dir, 'query-cache.json');
    await make(fakeClient(), file).embedQuery('same text');
    const client = fakeClient();
    const other = new Embedder({ client, model: 'm2', dimension: DIM, cachePath: file, log });
    await other.embedQuery('same text');
    expect(client.calls).toHaveLength(1);
  });

  it('warmCache embeds only what is missing', async () => {
    const client = fakeClient();
    const embedder = make(client);
    await embedder.embedQuery('one');
    const res = await embedder.warmCache(['one', 'two', 'two', 'three']);
    expect(res.added).toBe(2);
    expect(client.calls.at(-1)?.texts).toEqual(['two', 'three']);
  });
});
