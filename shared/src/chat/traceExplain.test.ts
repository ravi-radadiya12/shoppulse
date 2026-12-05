import { describe, expect, it } from 'vitest';
import { toolLabel } from './toolLabels.js';
import {
  errorExplanation,
  explainStep,
  parseArgs,
  summarizeRun,
  toolDescription,
} from './traceExplain.js';

describe('trace explanations', () => {
  it('explains tool steps, direct answers and final answers', () => {
    expect(explainStep({ step: 1, tools: [{ name: 'get_top_products' }] }, false)).toContain(
      'ranking products',
    );
    expect(explainStep({ step: 1, tools: [] }, true)).toContain('directly');
    expect(explainStep({ step: 2, tools: [] }, true)).toContain('final answer');
    expect(explainStep({ step: 2, tools: [], stopReason: 'max_tokens' }, true)).toContain(
      'cut off',
    );
  });

  it('parses args and falls back for unknown tools', () => {
    expect(parseArgs('period=last 30 days limit=5')).toEqual([
      { key: 'period', value: 'last 30 days' },
      { key: 'limit', value: '5' },
    ]);
    expect(parseArgs('')).toEqual([]);
    expect(toolDescription('nope')).toContain('helper');
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(toolDescription(name), name).toContain('helper');
      expect(toolLabel(name), name).toBe('Working');
      expect(errorExplanation(name), name).toContain('unexpectedly');
    }
  });

  it('summarizes a run', () => {
    const steps = [
      { tools: [1], durationMs: 1500 },
      { tools: [], durationMs: 500 },
    ];
    expect(summarizeRun(steps, 0.002)).toBe('2 steps · 1 tool call · 2.0 s · ~$0.0020');
  });
});
