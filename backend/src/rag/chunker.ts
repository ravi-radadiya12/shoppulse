import { LIMITS } from '../config/limits.js';

/**
 * Heading-based chunker (plan §11.2).
 *
 * Token estimate: characters / 4 (`LIMITS.ragCharsPerToken`). It is a rough rule of thumb for
 * English text, good enough to size chunks; the exact count is whatever Voyage reports back.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / LIMITS.ragCharsPerToken);
}

export type AccessLevel = 'public' | 'internal';

export interface KnowledgeDoc {
  /** File name without `.md`, for example `return-policy`. */
  name: string;
  title: string;
  accessLevel: AccessLevel;
  /** Markdown body without front matter. */
  body: string;
}

export interface Chunk {
  docName: string;
  docTitle: string;
  accessLevel: AccessLevel;
  /** Heading path, for example `Refunds > Timeline`. */
  section: string;
  chunkIndex: number;
  content: string;
  /** What gets embedded: `"<title> > <section>\n\n<content>"`. */
  embeddingText: string;
  tokens: number;
}

interface Section {
  path: string;
  /** The last heading of the path, used when a short section is merged into a neighbour. */
  heading: string;
  body: string;
}

interface Piece {
  section: string;
  heading: string;
  content: string;
}

const HEADING = /^(#{1,3})\s+(.+?)\s*#*\s*$/;

/** Splits markdown on `##` and `###`. Text before the first `##` belongs to the `#` title. */
export function splitSections(markdown: string): Section[] {
  const sections: Section[] = [];
  let h1 = '';
  let h2 = '';
  let current: { path: string; heading: string; lines: string[] } = {
    path: '',
    heading: '',
    lines: [],
  };
  let inFence = false;

  const flush = (): void => {
    const body = current.lines.join('\n').trim();
    if (body) {
      sections.push({
        path: current.path || h1 || 'Overview',
        heading: current.heading || h1,
        body,
      });
    }
  };

  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    const m = inFence ? null : HEADING.exec(line);
    if (!m) {
      current.lines.push(line);
      continue;
    }
    const level = (m[1] ?? '').length;
    const text = m[2] ?? '';
    if (level === 1) {
      flush();
      h1 = text;
      h2 = '';
      current = { path: '', heading: '', lines: [] };
    } else if (level === 2) {
      flush();
      h2 = text;
      current = { path: text, heading: text, lines: [] };
    } else {
      flush();
      current = { path: h2 ? `${h2} > ${text}` : text, heading: text, lines: [] };
    }
  }
  flush();
  return sections;
}

/** Breaks text that is still too long: paragraphs, then lines, then sentences, then words. */
function toUnits(body: string, maxTokens: number): string[] {
  const out: string[] = [];
  const split = (text: string, separators: RegExp[]): void => {
    if (estimateTokens(text) <= maxTokens || separators.length === 0) {
      out.push(text);
      return;
    }
    const [sep, ...rest] = separators;
    if (!sep) {
      out.push(text);
      return;
    }
    for (const part of text.split(sep)) {
      const trimmed = part.trim();
      if (trimmed) split(trimmed, rest);
    }
  };
  split(body, [/\n{2,}/, /\n/, /(?<=[.!?])\s+/]);
  return out;
}

/** The last ~50 tokens of a chunk, cut at a word boundary, to carry context into the next one. */
function overlapTail(text: string): string {
  const maxChars = LIMITS.ragChunkOverlapTokens * LIMITS.ragCharsPerToken;
  if (text.length <= maxChars) return text;
  const tail = text.slice(text.length - maxChars);
  const space = tail.search(/\s/);
  return space === -1 ? tail : tail.slice(space).trim();
}

/** One section into pieces of at most `ragChunkMaxTokens`, with overlap between pieces. */
function splitSection(section: Section): Piece[] {
  const make = (content: string): Piece => ({
    section: section.path,
    heading: section.heading,
    content,
  });
  if (estimateTokens(section.body) <= LIMITS.ragChunkMaxTokens) return [make(section.body)];

  const units = toUnits(section.body, LIMITS.ragChunkMaxTokens);
  const pieces: string[] = [];
  let current = '';
  let hasNew = false;
  for (const unit of units) {
    const joined = current ? `${current}\n\n${unit}` : unit;
    if (current && hasNew && estimateTokens(joined) > LIMITS.ragChunkMaxTokens) {
      pieces.push(current);
      const tail = overlapTail(current);
      current =
        estimateTokens(`${tail}\n\n${unit}`) > LIMITS.ragChunkMaxTokens
          ? unit
          : `${tail}\n\n${unit}`;
    } else {
      current = joined;
    }
    hasNew = true;
  }
  if (current) pieces.push(current);
  return pieces.map(make);
}

/** Chunks under `ragChunkMinTokens` are merged into the previous piece (or the next, for the first). */
function mergeSmall(pieces: Piece[]): Piece[] {
  const result: Piece[] = [];
  let carry: Piece | null = null;
  for (const piece of pieces) {
    let next = piece;
    if (carry) {
      next = { ...piece, content: `${labelled(carry)}\n\n${piece.content}` };
      carry = null;
    }
    const small = estimateTokens(next.content) < LIMITS.ragChunkMinTokens;
    const prev = result[result.length - 1];
    if (small && prev) {
      prev.content = `${prev.content}\n\n${labelled(next)}`;
    } else if (small) {
      carry = next;
    } else {
      result.push(next);
    }
  }
  if (carry) {
    const prev = result[result.length - 1];
    if (prev) prev.content = `${prev.content}\n\n${labelled(carry)}`;
    else result.push(carry);
  }
  return result;
}

/** A merged-in piece keeps its own heading so its text still says what it is about. */
function labelled(piece: Piece): string {
  const startsWithHeading = piece.heading && !piece.content.startsWith(piece.heading);
  return startsWithHeading ? `${piece.heading}\n${piece.content}` : piece.content;
}

export function embeddingText(title: string, section: string, content: string): string {
  return `${title} > ${section}\n\n${content}`;
}

// [FLOW 2.15] Splits one document by markdown headings, further splits long sections, merges tiny ones, and builds
// embeddingText ("Title > Section\n\ncontent") so each vector carries its context -> Chunk[] back to ingest() (FLOW 2.16)
export function chunkDocument(doc: KnowledgeDoc): Chunk[] {
  const pieces = mergeSmall(splitSections(doc.body).flatMap(splitSection));
  return pieces.map((piece, chunkIndex) => {
    const text = embeddingText(doc.title, piece.section, piece.content);
    return {
      docName: doc.name,
      docTitle: doc.title,
      accessLevel: doc.accessLevel,
      section: piece.section,
      chunkIndex,
      content: piece.content,
      embeddingText: text,
      tokens: estimateTokens(text),
    };
  });
}
