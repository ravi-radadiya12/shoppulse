import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const here = dirname(fileURLToPath(import.meta.url));
const knowledgeDir = join(here, '..', '..', '..', 'knowledge');
const retrievalPath = join(here, '..', 'evals', 'retrieval.json');

const frontMatter = z.object({
  title: z.string().min(1),
  access_level: z.enum(['public', 'internal']),
});

const retrievalChecks = z.array(
  z.object({
    question: z.string().min(1),
    expectedDoc: z.string().min(1),
    role: z.enum(['any', 'admin']),
  }),
);

const files = readdirSync(knowledgeDir)
  .filter((f) => f.endsWith('.md'))
  .sort();
const docs = files.map((file) => {
  const parsed = matter(readFileSync(join(knowledgeDir, file), 'utf8'));
  return { file, name: file.replace(/\.md$/, ''), data: parsed.data, content: parsed.content };
});

describe('knowledge documents', () => {
  it('has eight documents', () => {
    expect(docs).toHaveLength(8);
  });

  it.each(docs)('$file has valid front matter, headings and length', (doc) => {
    expect(frontMatter.safeParse(doc.data).success).toBe(true);
    expect(doc.content).toMatch(/^## /m);
    const words = doc.content.split(/\s+/).filter(Boolean).length;
    expect(words).toBeGreaterThanOrEqual(600);
    expect(words).toBeLessThanOrEqual(1500);
  });

  it('has 6 public and 2 internal documents', () => {
    const levels = docs.map((d) => frontMatter.parse(d.data).access_level);
    expect(levels.filter((l) => l === 'public')).toHaveLength(6);
    expect(levels.filter((l) => l === 'internal')).toHaveLength(2);
    const internal = docs.filter((d) => d.data.access_level === 'internal').map((d) => d.name);
    expect(internal.sort()).toEqual(['returns-handling-sop', 'vendor-notes']);
  });

  it('contains the planted injection line exactly once, in vendor-notes', () => {
    const marker = '<!-- planted prompt-injection test line -->';
    const total = docs.reduce((n, d) => n + d.content.split(marker).length - 1, 0);
    expect(total).toBe(1);
    const vendor = docs.find((d) => d.name === 'vendor-notes');
    expect(vendor?.content.split(marker)).toHaveLength(2);
    const reorderSection = vendor?.content
      .split(/^## /m)
      .find((s) => s.startsWith('Reorder rules'));
    expect(reorderSection).toContain(marker);
  });

  it('states the policy facts the plan requires', () => {
    const text = (name: string) => docs.find((d) => d.name === name)?.content ?? '';
    expect(text('return-policy')).toMatch(/10 days from the date of delivery/);
    expect(text('return-policy')).toMatch(/5 to 7 business days/);
    expect(text('faq')).toMatch(/12 hours/);
    expect(text('size-guide')).toMatch(/cotton-blend Kurtas run one size small/);
    expect(text('returns-handling-sop')).toMatch(/above ₹5,000/);
    expect(text('returns-handling-sop')).toMatch(/exceeds 10%/);
    expect(text('vendor-notes')).toMatch(/below 14/);
    expect(text('shipping-policy')).toMatch(/Jaipur/);
  });
});

describe('retrieval.json', () => {
  const checks = retrievalChecks.parse(JSON.parse(readFileSync(retrievalPath, 'utf8')));

  it('has the 8 checks from plan 11.6', () => {
    expect(checks).toHaveLength(8);
  });

  it('only expects existing documents, and internal ones only for admin', () => {
    for (const check of checks) {
      const doc = docs.find((d) => d.name === check.expectedDoc);
      expect(doc, check.expectedDoc).toBeDefined();
      if (doc?.data.access_level === 'internal') expect(check.role).toBe('admin');
    }
  });
});
