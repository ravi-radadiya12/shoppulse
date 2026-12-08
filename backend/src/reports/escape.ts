const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapes a value for HTML text and attribute positions. Every dynamic value goes through this. */
// [FLOW 3.3.4] HTML-escapes product names, titles etc. so data (or a model-supplied title) can't inject markup into the PDF page; used by layout.ts, templates and generatePdf.ts footer
export function esc(value: string | number | null | undefined): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
}
