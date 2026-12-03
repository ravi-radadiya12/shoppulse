import { describe, expect, it } from 'vitest';
import { chunkDocument } from './chunker.js';
import { hashChunk, loadDocuments, planIngest, type ExistingRow } from './ingest.js';
import { toVectorLiteral } from './vector.js';

const chunks = loadDocuments().flatMap(chunkDocument);
const rowsFor = (model: string): ExistingRow[] =>
  chunks.map((c, i) => ({
    id: i + 1,
    doc_name: c.docName,
    chunk_index: c.chunkIndex,
    content_hash: hashChunk(c),
    model,
  }));

describe('planIngest', () => {
  it('embeds everything into an empty table', () => {
    const plan = planIngest(chunks, [], 'm');
    expect(plan.toEmbed).toHaveLength(chunks.length);
    expect(plan.keepIds).toEqual([]);
    expect(plan.staleIds).toEqual([]);
  });

  it('embeds nothing when hashes and model are unchanged', () => {
    const plan = planIngest(chunks, rowsFor('m'), 'm');
    expect(plan.toEmbed).toEqual([]);
    expect(plan.keepIds).toHaveLength(chunks.length);
    expect(plan.staleIds).toEqual([]);
  });

  it('re-embeds everything and removes the old rows when the model changes', () => {
    const plan = planIngest(chunks, rowsFor('old'), 'new');
    expect(plan.toEmbed).toHaveLength(chunks.length);
    expect(plan.staleIds).toHaveLength(chunks.length);
  });

  it('re-embeds one changed chunk and removes its old row', () => {
    const rows = rowsFor('m');
    const first = rows[0];
    if (!first) throw new Error('no rows');
    first.content_hash = 'different';
    const plan = planIngest(chunks, rows, 'm');
    expect(plan.toEmbed).toHaveLength(1);
    expect(plan.staleIds).toEqual([first.id]);
  });

  it('removes rows for chunks or documents that no longer exist', () => {
    const rows = [
      ...rowsFor('m'),
      { id: 999, doc_name: 'deleted-doc', chunk_index: 0, content_hash: 'x', model: 'm' },
    ];
    const plan = planIngest(chunks, rows, 'm');
    expect(plan.toEmbed).toEqual([]);
    expect(plan.staleIds).toEqual([999]);
  });
});

describe('hashChunk', () => {
  it('changes when the section changes, because the section is part of the embedded text', () => {
    const c = chunks[0];
    if (!c) throw new Error('no chunks');
    const moved = { ...c, embeddingText: c.embeddingText.replace(c.section, `${c.section} v2`) };
    expect(hashChunk(moved)).not.toBe(hashChunk(c));
  });
});

describe('toVectorLiteral', () => {
  it('uses the pgvector text format', () => {
    expect(toVectorLiteral([0.5, -1, 2])).toBe('[0.5,-1,2]');
  });
});
