import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VoyageAIClient } from 'voyageai';
import type { Logger } from 'pino';
import { z } from 'zod';
import { config } from '../config.js';
import { LIMITS } from '../config/limits.js';
import { logger } from '../logger.js';

/** The part of the Voyage client this module uses, so tests can pass a fake. */
export interface EmbedClient {
  embed(
    request: {
      input: string[];
      model: string;
      inputType: 'query' | 'document';
      outputDimension: number;
      truncation: boolean;
    },
    options: { timeoutInSeconds: number; maxRetries: number; abortSignal?: AbortSignal },
  ): PromiseLike<{
    data?: { embedding?: number[]; index?: number }[];
    usage?: { totalTokens?: number };
  }>;
}

export interface EmbedResult {
  vectors: number[][];
  tokens: number;
}

export interface EmbedderOptions {
  client: EmbedClient;
  model: string;
  dimension: number;
  /** Where query embeddings are cached; `null` turns the file cache off (tests). */
  cachePath: string | null;
  log?: Logger;
  sleep?: (ms: number) => Promise<void>;
}

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CACHE_PATH = path.resolve(here, '../../storage/query-cache.json');

const cacheFileSchema = z.record(z.string(), z.array(z.number()));

export class Embedder {
  private cache: Map<string, number[]> | null = null;
  private readonly log: Logger;
  private readonly sleep: (ms: number) => Promise<void>;
  /** Tokens billed by Voyage since this embedder was created. */
  tokensUsed = 0;

  constructor(private readonly opts: EmbedderOptions) {
    this.log = opts.log ?? logger;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  // [FLOW 2.3.1] Cache key = model|dimension|trimmed text; used by embedQuery (FLOW 2.3) and warmCache (FLOW 2.20)
  /** Cache key: model + dimension + text, so changing the model never returns old vectors. */
  private key(text: string): string {
    return `${this.opts.model}|${this.opts.dimension}|${text.trim()}`;
  }

  // [FLOW 2.17] (ingest) Chunk texts are embedded in batches of LIMITS.embedBatchSize with inputType 'document'
  // (queries use 'query', Voyage tunes each side) -> this.call (FLOW 2.3.3); vectors return to rag/ingest.ts:ingest (FLOW 2.18)
  /** Documents, in batches, with the `document` input type. Vectors come back in input order. */
  async embedDocuments(texts: string[]): Promise<EmbedResult> {
    const vectors: number[][] = [];
    let tokens = 0;
    for (let i = 0; i < texts.length; i += LIMITS.embedBatchSize) {
      const batch = texts.slice(i, i + LIMITS.embedBatchSize);
      const res = await this.call(batch, 'document');
      vectors.push(...res.vectors);
      tokens += res.tokens;
    }
    return { vectors, tokens };
  }

  // [FLOW 2.3] (query) embedQuery: turns the user's question into a vector. Called from rag/search.ts (FLOW 2.2.2)
  // via the module-level wrapper at the bottom of this file; the vector goes back to search for the pgvector SQL.
  /** One query with the `query` input type. Checks the cache first. */
  async embedQuery(text: string): Promise<number[]> {
    const cache = await this.loadCache();
    const hit = cache.get(this.key(text));
    // Cache hit (demo prompts are pre-warmed): no Voyage call, no network, no cost.
    if (hit && hit.length === this.opts.dimension) return hit;
    // [FLOW 2.3.2] Cache miss: one Voyage request with inputType 'query' -> this.call (FLOW 2.3.3)
    const { vectors } = await this.call([text.trim()], 'query');
    const vector = vectors[0];
    if (!vector) throw new Error('Voyage returned no embedding');
    // [FLOW 2.3.4] Store in memory + storage/query-cache.json (bounded by LIMITS.queryCacheMaxEntries) for next time
    await this.remember(text, vector);
    return vector;
  }

  // [FLOW 2.20] (ingest --warm-cache) Pre-embeds demo prompts and retrieval-check questions into the query cache
  // so FLOW 2.3 hits the cache at demo time; called from rag/ingest.ts:main (FLOW 2.13)
  /** Embeds queries ahead of time (demo prompts, retrieval questions). Returns how many were new. */
  async warmCache(texts: string[]): Promise<{ added: number; tokens: number }> {
    const cache = await this.loadCache();
    const fresh = [...new Set(texts.map((t) => t.trim()))].filter((t) => !cache.has(this.key(t)));
    let tokens = 0;
    for (let i = 0; i < fresh.length; i += LIMITS.embedBatchSize) {
      const batch = fresh.slice(i, i + LIMITS.embedBatchSize);
      const res = await this.call(batch, 'query');
      tokens += res.tokens;
      batch.forEach((text, j) => {
        const v = res.vectors[j];
        if (v) this.setInMemory(text, v);
      });
    }
    await this.persist();
    return { added: fresh.length, tokens };
  }

  // [FLOW 2.3.3] The single Voyage call for both query and document embedding: own retry loop with backoff for
  // 429/5xx/timeouts, then checkVectors enforces EMBEDDING_DIM; only token counts are logged -> returns vectors to the caller
  private async call(texts: string[], inputType: 'query' | 'document'): Promise<EmbedResult> {
    const isQuery = inputType === 'query';
    const maxAttempts = isQuery ? LIMITS.embedQueryMaxAttempts : LIMITS.embedDocMaxAttempts;
    const timeoutMs = isQuery ? LIMITS.embedQueryTimeoutMs : LIMITS.embedDocTimeoutMs;
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await this.opts.client.embed(
          {
            input: texts,
            model: this.opts.model,
            inputType,
            outputDimension: this.opts.dimension,
            truncation: true,
          },
          // Our own retry loop below is the only one (the SDK's would hide attempts from the log).
          { timeoutInSeconds: timeoutMs / 1000, maxRetries: 0 },
        );
        const vectors = this.checkVectors(res.data, texts.length);
        const tokens = res.usage?.totalTokens ?? 0;
        this.tokensUsed += tokens;
        // Token counts only. Texts (which can be user questions) are never logged.
        this.log.info(
          { model: this.opts.model, inputType, texts: texts.length, tokens, attempt },
          'voyage embed',
        );
        return { vectors, tokens };
      } catch (err) {
        lastError = err;
        if (attempt === maxAttempts || !isRetryable(err)) break;
        const delay = LIMITS.embedRetryBaseDelayMs * 2 ** (attempt - 1);
        this.log.warn({ inputType, attempt, delay, status: statusOf(err) }, 'voyage embed retry');
        await this.sleep(delay);
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Voyage embedding failed');
  }

  /** Every vector must have exactly EMBEDDING_DIM numbers or the pgvector insert would fail late. */
  private checkVectors(
    data: { embedding?: number[]; index?: number }[] | undefined,
    expected: number,
  ): number[][] {
    if (!data || data.length !== expected) {
      throw new Error(`Voyage returned ${data?.length ?? 0} embeddings for ${expected} texts`);
    }
    const ordered = [...data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    return ordered.map((item, i) => {
      const v = item.embedding;
      if (!v || v.length !== this.opts.dimension) {
        throw new Error(
          `Embedding ${i} has ${v?.length ?? 0} dimensions, expected ${this.opts.dimension}`,
        );
      }
      return v;
    });
  }

  private async loadCache(): Promise<Map<string, number[]>> {
    if (this.cache) return this.cache;
    this.cache = new Map();
    if (!this.opts.cachePath) return this.cache;
    try {
      const raw: unknown = JSON.parse(await readFile(this.opts.cachePath, 'utf8'));
      for (const [k, v] of Object.entries(cacheFileSchema.parse(raw))) this.cache.set(k, v);
    } catch {
      // Missing or unreadable cache: start empty. It is only an optimisation.
    }
    return this.cache;
  }

  private setInMemory(text: string, vector: number[]): void {
    const cache = this.cache ?? new Map<string, number[]>();
    this.cache = cache;
    cache.delete(this.key(text));
    cache.set(this.key(text), vector);
    while (cache.size > LIMITS.queryCacheMaxEntries) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }

  private async remember(text: string, vector: number[]): Promise<void> {
    this.setInMemory(text, vector);
    await this.persist();
  }

  private async persist(): Promise<void> {
    if (!this.opts.cachePath || !this.cache) return;
    try {
      await mkdir(path.dirname(this.opts.cachePath), { recursive: true });
      const tmp = `${this.opts.cachePath}.tmp`;
      await writeFile(tmp, JSON.stringify(Object.fromEntries(this.cache)));
      await rename(tmp, this.opts.cachePath);
    } catch (err) {
      this.log.warn({ err }, 'could not write the query cache');
    }
  }
}

function statusOf(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'statusCode' in err) {
    const code = (err as { statusCode?: unknown }).statusCode;
    return typeof code === 'number' ? code : undefined;
  }
  return undefined;
}

/** Rate limits, server errors, timeouts and network failures are worth another try. */
function isRetryable(err: unknown): boolean {
  const status = statusOf(err);
  if (status !== undefined) return status === 429 || status === 408 || status >= 500;
  // Dimension or count mismatches (plain Errors from checkVectors) are not transient.
  return (
    err instanceof Error &&
    !err.message.startsWith('Voyage returned') &&
    !err.message.startsWith('Embedding ')
  );
}

let shared: Embedder | null = null;

// [FLOW 2.3.5] Lazily builds the shared Voyage-backed Embedder (needs VOYAGE_API_KEY); the exported
// embedQuery/embedDocuments below are what search.ts (FLOW 2.2.2) and ingest (FLOW 2.13) actually import
/** The app-wide embedder, built on first use so importing this file needs no API key. */
export function getEmbedder(): Embedder {
  if (shared) return shared;
  if (!config.VOYAGE_API_KEY) throw new Error('VOYAGE_API_KEY is not set');
  const client = new VoyageAIClient({ apiKey: config.VOYAGE_API_KEY });
  shared = new Embedder({
    client,
    model: config.VOYAGE_MODEL,
    dimension: config.EMBEDDING_DIM,
    cachePath: DEFAULT_CACHE_PATH,
  });
  return shared;
}

export const embedDocuments = (texts: string[]): Promise<EmbedResult> =>
  getEmbedder().embedDocuments(texts);
export const embedQuery = (text: string): Promise<number[]> => getEmbedder().embedQuery(text);
