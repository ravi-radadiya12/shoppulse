/** pgvector's text input format, for use with `$1::vector`. */
export function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}
