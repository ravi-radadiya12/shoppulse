import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TracePanel } from './TracePanel';

describe('TracePanel', () => {
  it('explains steps, tools and failures', () => {
    render(
      <TracePanel
        totalCostUsd={0}
        steps={[
          {
            step: 1,
            model: 'm',
            inputTokens: 10,
            outputTokens: 5,
            durationMs: 1000,
            costUsd: 0.001,
            tools: [
              {
                name: 'get_top_products',
                args: 'limit=5',
                ok: false,
                ms: 20,
                errorCode: 'timeout',
              },
            ],
          },
          { step: 2, model: 'm', inputTokens: 20, outputTokens: 9, durationMs: 500, tools: [] },
        ]}
      />,
    );
    expect(screen.getByTestId('trace-summary').textContent).toContain('2 steps · 1 tool call');
    expect(screen.getAllByTestId('trace-why')).toHaveLength(2);
    expect(screen.getByText(/Reads the sales database to rank/)).toBeTruthy();
    expect(screen.getByText('limit: 5')).toBeTruthy();
    expect(screen.getByLabelText('failed')).toBeTruthy();
    expect(screen.getByText(/took too long/)).toBeTruthy();
    expect(screen.getByText(/final answer/)).toBeTruthy();
  });
});
