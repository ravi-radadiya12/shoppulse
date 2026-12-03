import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** S16 frontend checks: model output must never become HTML (plan §14.1 "Script injection"). */

const srcDir = path.dirname(fileURLToPath(import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && name !== 'security.test.ts' ? [full] : [];
  });
}

describe('frontend source', () => {
  const files = sourceFiles(srcDir);

  it('scans the real source tree', () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it('never uses dangerouslySetInnerHTML, innerHTML or raw-HTML markdown plugins', () => {
    const banned =
      /dangerouslySetInnerHTML|\.innerHTML\s*=|insertAdjacentHTML|rehype-raw|rehypeRaw/;
    const offenders = files.filter((f) => banned.test(readFileSync(f, 'utf8')));
    expect(offenders.map((f) => path.relative(srcDir, f))).toEqual([]);
  });

  it('renders chat text only through react-markdown', () => {
    const bubble = readFileSync(path.join(srcDir, 'components/chat/MessageBubble.tsx'), 'utf8');
    expect(bubble).toContain('react-markdown');
    expect(bubble).not.toContain('allowDangerousHtml');
  });

  it('holds no API key in source', () => {
    const offenders = files.filter((f) =>
      /sk-ant-|VOYAGE_API_KEY|ANTHROPIC_API_KEY/.test(readFileSync(f, 'utf8')),
    );
    expect(offenders.map((f) => path.relative(srcDir, f))).toEqual([]);
  });
});
