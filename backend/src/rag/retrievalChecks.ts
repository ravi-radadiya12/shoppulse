import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
export const RETRIEVAL_PATH = path.resolve(here, '../evals/retrieval.json');

const retrievalCheckSchema = z.object({
  question: z.string().min(1),
  expectedDoc: z.string().min(1),
  role: z.enum(['any', 'admin']),
});
export type RetrievalCheck = z.infer<typeof retrievalCheckSchema>;

export function loadRetrievalChecks(file = RETRIEVAL_PATH): RetrievalCheck[] {
  return z.array(retrievalCheckSchema).parse(JSON.parse(readFileSync(file, 'utf8')));
}
