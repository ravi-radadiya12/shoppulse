import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, apiFetch, setUnauthorizedHandler } from './apiClient';
import { formatAxisTick, formatTooltipValue, seriesColor, CHART_COLORS } from './chartTheme';
import { saveSession } from './session';

afterEach(() => vi.unstubAllGlobals());

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('apiFetch', () => {
  it('adds the bearer token and builds the query string', async () => {
    saveSession({
      token: 'abc',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'a@b.co',
        name: 'A',
        role: 'admin',
      },
    });
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(json(200, { ok: true })));
    vi.stubGlobal('fetch', fetchMock);
    await apiFetch('/api/orders', { query: { page: 2, q: undefined, status: 'placed' } });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/orders?page=2&status=placed');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer abc');
  });

  it('parses the standard error shape into ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(json(400, { error: { code: 'validation_error', message: 'Bad range' } })),
      ),
    );
    await expect(apiFetch('/api/x')).rejects.toMatchObject({
      status: 400,
      code: 'validation_error',
      message: 'Bad range',
    });
  });

  it('clears the session and calls the handler on 401', async () => {
    saveSession({
      token: 'abc',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'a@b.co',
        name: 'A',
        role: 'admin',
      },
    });
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(json(401, { error: { code: 'unauthorized', message: 'Expired' } })),
      ),
    );
    await expect(apiFetch('/api/me')).rejects.toBeInstanceOf(ApiError);
    expect(handler).toHaveBeenCalledOnce();
    expect(sessionStorage.getItem('shoppulse.token')).toBeNull();
  });

  it('rejects a response that breaks the schema in dev mode', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(json(200, { n: 'text' }))),
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(apiFetch('/api/x', { schema: z.object({ n: z.number() }) })).rejects.toMatchObject(
      {
        code: 'schema_mismatch',
      },
    );
  });

  it('reports a network failure as ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('failed'))),
    );
    await expect(apiFetch('/api/x')).rejects.toMatchObject({ status: 0, code: 'network_error' });
  });
});

describe('chartTheme', () => {
  it('uses compact rupees on axes and full rupees in tooltips', () => {
    expect(formatAxisTick(1245000, 'currency')).toBe('₹12.5L');
    expect(formatTooltipValue(1245000, 'currency')).toBe('₹12,45,000');
    expect(formatTooltipValue(0.0912, 'percent')).toBe('9.1%');
  });

  it('cycles the palette', () => {
    expect(seriesColor(0)).toBe(CHART_COLORS[0]);
    expect(seriesColor(CHART_COLORS.length)).toBe(CHART_COLORS[0]);
  });
});
