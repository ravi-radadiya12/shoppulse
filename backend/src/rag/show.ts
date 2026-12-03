import { closePools, readonlyPool } from '../db/index.js';

/**
 * Teaching aid: prints one stored chunk and the first 8 numbers of its embedding.
 * Usage: npm run rag:show -- <doc-name> [chunk-index]
 */
async function main(): Promise<void> {
  const [docName, indexArg] = process.argv.slice(2);
  if (!docName) {
    console.error('Usage: npm run rag:show -- <doc-name> [chunk-index]   e.g. return-policy 0');
    process.exitCode = 1;
    return;
  }
  const index = Number.parseInt(indexArg ?? '0', 10);
  if (!Number.isInteger(index) || index < 0) {
    console.error('chunk-index must be a non-negative integer');
    process.exitCode = 1;
    return;
  }
  try {
    const { rows } = await readonlyPool.query<{
      doc_title: string;
      section: string;
      content: string;
      access_level: string;
      model: string;
      dims: number;
      head: string;
    }>(
      `SELECT doc_title, section, content, access_level, model,
              vector_dims(embedding) AS dims, embedding::text AS head
       FROM document_chunks WHERE doc_name = $1 AND chunk_index = $2`,
      [docName, index],
    );
    const row = rows[0];
    if (!row) {
      console.error(`No chunk ${index} for "${docName}". Run npm run ingest first.`);
      process.exitCode = 1;
      return;
    }
    const first8 = row.head
      .slice(1, -1)
      .split(',')
      .slice(0, 8)
      .map((n) => Number(n).toFixed(4));
    console.log(`${row.doc_title} > ${row.section}  (${row.access_level}, chunk ${index})\n`);
    console.log(row.content);
    console.log(`\nEmbedding (${row.model}, ${row.dims} numbers), first 8:`);
    console.log(`[${first8.join(', ')}, ...]`);
  } finally {
    await closePools();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
