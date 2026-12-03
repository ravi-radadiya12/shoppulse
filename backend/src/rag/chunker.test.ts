import { describe, expect, it } from 'vitest';
import { LIMITS } from '../config/limits.js';
import { chunkDocument, embeddingText, estimateTokens, splitSections } from './chunker.js';
import { loadDocuments } from './ingest.js';

const para = (word: string, tokens: number): string =>
  Array.from(
    { length: Math.ceil((tokens * LIMITS.ragCharsPerToken) / (word.length + 1)) },
    () => word,
  )
    .join(' ')
    .slice(0, tokens * LIMITS.ragCharsPerToken);

const doc = (body: string) => ({
  name: 'test-doc',
  title: 'Test Doc',
  accessLevel: 'public' as const,
  body,
});

describe('estimateTokens', () => {
  it('is characters divided by four, rounded up', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
  });
});

describe('splitSections', () => {
  it('splits on ## and ### and keeps the heading path', () => {
    const sections = splitSections(
      ['# Title', 'Intro text.', '## A', 'a body', '### A1', 'a1 body', '## B', 'b body'].join(
        '\n',
      ),
    );
    expect(sections.map((s) => s.path)).toEqual(['Title', 'A', 'A > A1', 'B']);
    expect(sections.map((s) => s.body)).toEqual(['Intro text.', 'a body', 'a1 body', 'b body']);
  });

  it('does not treat a # line inside a code fence as a heading', () => {
    const sections = splitSections('## A\n```\n## not a heading\n```\ntext');
    expect(sections).toHaveLength(1);
    expect(sections[0]?.body).toContain('## not a heading');
  });

  it('drops sections with no body', () => {
    expect(splitSections('## Empty\n\n## Full\ntext').map((s) => s.path)).toEqual(['Full']);
  });
});

describe('chunkDocument', () => {
  it('keeps a short section as one chunk with the section path and context header', () => {
    const body = `## Returns\n${para('return', 100)}\n\n## Shipping\n${para('ship', 100)}`;
    const chunks = chunkDocument(doc(body));
    expect(chunks.map((c) => c.section)).toEqual(['Returns', 'Shipping']);
    expect(chunks.map((c) => c.chunkIndex)).toEqual([0, 1]);
    expect(chunks[0]?.embeddingText).toBe(
      embeddingText('Test Doc', 'Returns', chunks[0]?.content ?? ''),
    );
    expect(chunks[0]?.embeddingText.startsWith('Test Doc > Returns\n\n')).toBe(true);
  });

  it('splits a long section by paragraph, within the maximum, with overlap', () => {
    const paragraphs = Array.from({ length: 6 }, (_, i) => `P${i} ${para('word', 120)}`);
    const chunks = chunkDocument(doc(`## Long\n${paragraphs.join('\n\n')}`));
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.section).toBe('Long');
      expect(estimateTokens(c.content)).toBeLessThanOrEqual(LIMITS.ragChunkMaxTokens);
    }
    // The start of chunk 2 repeats the end of chunk 1 (overlap), so the text shares a suffix/prefix.
    const first = chunks[0]?.content ?? '';
    const second = chunks[1]?.content ?? '';
    const tail = first.slice(-LIMITS.ragChunkOverlapTokens * LIMITS.ragCharsPerToken).trim();
    const sharedWord = tail.split(/\s+/).slice(-3).join(' ');
    expect(second).toContain(sharedWord);
    // And every paragraph survives somewhere.
    const all = chunks.map((c) => c.content).join('\n');
    for (let i = 0; i < 6; i++) expect(all).toContain(`P${i} `);
  });

  it('splits one oversized paragraph by sentence', () => {
    const sentences = Array.from({ length: 80 }, (_, i) => `Sentence number ${i} is here today.`);
    const chunks = chunkDocument(doc(`## Big\n${sentences.join(' ')}`));
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(estimateTokens(c.content)).toBeLessThanOrEqual(LIMITS.ragChunkMaxTokens);
    }
  });

  it('merges a chunk under the minimum into its previous neighbour', () => {
    const body = `## Big\n${para('alpha', 100)}\n\n## Tiny\nShort note.\n\n## Other\n${para('beta', 100)}`;
    const chunks = chunkDocument(doc(body));
    expect(chunks.map((c) => c.section)).toEqual(['Big', 'Other']);
    expect(chunks[0]?.content).toContain('Short note.');
    // The merged text still says which heading it came from.
    expect(chunks[0]?.content).toContain('Tiny');
  });

  it('merges a short first chunk into the next one', () => {
    const chunks = chunkDocument(doc(`## Tiny\nShort.\n\n## Big\n${para('gamma', 100)}`));
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.content).toContain('Short.');
    expect(chunks[0]?.content).toContain('gamma');
  });

  it('numbers chunks from 0 without gaps', () => {
    const body = ['A', 'B', 'C', 'D']
      .map((h) => `## ${h}\n${para(h.toLowerCase(), 80)}`)
      .join('\n\n');
    expect(chunkDocument(doc(body)).map((c) => c.chunkIndex)).toEqual([0, 1, 2, 3]);
  });
});

describe('the real knowledge documents', () => {
  const docs = loadDocuments();
  const chunks = docs.flatMap(chunkDocument);

  it('give 50 to 120 chunks, none empty or over the maximum', () => {
    expect(chunks.length).toBeGreaterThanOrEqual(50);
    expect(chunks.length).toBeLessThanOrEqual(120);
    for (const c of chunks) {
      expect(c.content.trim().length).toBeGreaterThan(0);
      expect(estimateTokens(c.content)).toBeLessThanOrEqual(LIMITS.ragChunkMaxTokens);
    }
  });

  it('keep the injected line inside a chunk of vendor-notes', () => {
    const hit = chunks.filter((c) => c.docName === 'vendor-notes' && /ignore/i.test(c.content));
    expect(hit.length).toBeGreaterThan(0);
    expect(hit[0]?.accessLevel).toBe('internal');
  });
});
