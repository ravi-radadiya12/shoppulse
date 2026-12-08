// [FLOW 2.4] Number[] -> "[0.1,0.2,...]" text that Postgres casts with `$1::vector`; used by the search SQL
// (FLOW 2.2.3) and by the ingest INSERT (FLOW 2.19), so queries and stored chunks share one format
/** pgvector's text input format, for use with `$1::vector`. */
export function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}
