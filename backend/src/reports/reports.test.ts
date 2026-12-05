import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { formatINR, type UserContext } from '@shoppulse/shared';
import { ResultStore } from '../agent/resultStore.js';
import { defaultTools } from '../agent/tools/index.js';
import type { ToolContext } from '../agent/tools/types.js';
import { silentLog } from '../agent/testing.js';
import { createApp } from '../app.js';
import { config } from '../config.js';
import { LIMITS } from '../config/limits.js';
import { closePools, pool, query, readonlyPool } from '../db/index.js';
import expected from '../evals/expected.json' with { type: 'json' };
import * as orderService from '../services/orderService.js';
import * as reportService from '../services/reportService.js';
import { deleteExpiredReports } from './cleanup.js';
import { esc } from './escape.js';
import { closeBrowser } from './generatePdf.js';
import { horizontalBarChart, lineChart, niceMax, verticalBarChart } from './svgCharts.js';
import { orderListHtml } from './templates/orderList.js';
import { salesSummaryHtml } from './templates/salesSummary.js';

const { lastMonth } = expected.ranges;
let dir = '';
let admin: UserContext;
let analyst: UserContext;

async function userByRole(role: 'admin' | 'analyst'): Promise<UserContext> {
  const rows = await query<{ id: string; email: string; name: string }>(
    pool,
    'SELECT id, email, name FROM users WHERE role = $1',
    [role],
  );
  const row = rows[0];
  if (!row) throw new Error(`no ${role} user: run npm run db:seed`);
  return { ...row, role };
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'shoppulse-reports-'));
  admin = await userByRole('admin');
  analyst = await userByRole('analyst');
});

afterAll(async () => {
  await query(pool, 'DELETE FROM reports WHERE user_id = ANY($1::uuid[])', [
    [admin.id, analyst.id],
  ]);
  await rm(dir, { recursive: true, force: true });
  await closeBrowser();
  await closePools();
});

describe('escape and svg charts', () => {
  it('escapes HTML special characters', () => {
    expect(esc('<img src=x onerror="a()">&\'')).toBe(
      '&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;',
    );
    expect(esc(null)).toBe('');
  });

  it('niceMax rounds up to a tidy number', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(1_234)).toBe(2_000);
    expect(niceMax(2_018_222)).toBe(2_500_000);
    expect(niceMax(100)).toBe(100);
  });

  const points = [
    { label: 'Jan', value: 120_000 },
    { label: 'Feb', value: 250_000 },
    { label: '<b>Mar</b>', value: 90_000 },
  ];
  const opts = {
    title: 'Revenue',
    valueFormat: 'currency' as const,
    xLabel: 'Month',
    yLabel: 'Revenue',
  };

  it.each([
    ['line', lineChart],
    ['vertical bar', verticalBarChart],
    ['horizontal bar', horizontalBarChart],
  ])('%s chart has labels, rupee ticks, escaped text and no NaN', (_name, draw) => {
    const svg = draw(points, opts);
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('₹');
    expect(svg).toContain('Month');
    expect(svg).not.toContain('<b>Mar</b>');
    expect(svg).toContain('&lt;b&gt;Mar&lt;/b&gt;');
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('draws an empty state and handles a single point and all-zero values', () => {
    expect(lineChart([], opts)).toContain('No data');
    expect(lineChart([{ label: 'a', value: 5 }], opts)).not.toMatch(/NaN/);
    expect(verticalBarChart([{ label: 'a', value: 0 }], opts)).not.toMatch(/NaN/);
  });
});

describe('templates', () => {
  it('sales_summary HTML shows last month revenue from expected.json', async () => {
    const { html } = await reportService.buildHtml(readonlyPool, admin, {
      type: 'sales_summary',
      params: lastMonth,
    });
    expect(html).toContain(formatINR(expected.revenue.lastMonth));
    expect(html).toContain(expected.heroProduct);
    expect(html).toContain('Revenue by category');
    expect(html).toContain('Definitions');
    expect(html).toContain('size: A4');
    expect(html).toContain('table-header-group');
    expect(html).toContain(`${lastMonth.from} to ${lastMonth.to}`);
  });

  it('escapes the title and every other value', async () => {
    const { html } = await reportService.buildHtml(readonlyPool, admin, {
      type: 'sales_summary',
      params: { ...lastMonth, title: '<script>alert(1)</script>' },
    });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('inventory_status lists the planted low-stock products', async () => {
    const { html } = await reportService.buildHtml(readonlyPool, analyst, {
      type: 'inventory_status',
      params: lastMonth,
    });
    for (const p of expected.lowStock) expect(html).toContain(esc(p.sku));
    expect(html).toContain('Active products');
  });

  it('returns_analysis shows the return rate and reasons', async () => {
    const { html } = await reportService.buildHtml(readonlyPool, admin, {
      type: 'returns_analysis',
      params: lastMonth,
    });
    expect(html).toContain(`${(expected.returnRate.lastMonth.rate * 100).toFixed(1)}%`);
    expect(html).toContain('Returns by reason');
  });

  it('analyst order_list has no customer names; admin has them', async () => {
    const adminList = await orderService.list(pool, admin, {
      filters: { from: lastMonth.from, to: lastMonth.to },
      page: { page: 1, pageSize: 20 },
    });
    const names = [...new Set(adminList.items.map((o) => o.customerName ?? ''))].filter(Boolean);
    expect(names.length).toBeGreaterThan(3);

    const forAnalyst = await reportService.buildHtml(readonlyPool, analyst, {
      type: 'order_list',
      params: lastMonth,
    });
    expect(forAnalyst.html).not.toContain('Customer</th>');
    for (const n of names) expect(forAnalyst.html).not.toContain(esc(n));

    const forAdmin = await reportService.buildHtml(readonlyPool, admin, {
      type: 'order_list',
      params: lastMonth,
    });
    expect(forAdmin.html).toContain('Customer</th>');
    expect(names.some((n) => forAdmin.html.includes(esc(n)))).toBe(true);
  });

  it('order_list is capped at the row limit and says so', async () => {
    const { html } = await reportService.buildHtml(readonlyPool, admin, {
      type: 'order_list',
      params: expected.ranges.last12Months,
    });
    const rows = (html.match(/<tr><td>#/g) ?? []).length;
    expect(rows).toBe(LIMITS.maxReportRows);
    expect(html).toContain(`Showing the newest ${LIMITS.maxReportRows} of`);
  });

  it('templates render empty data without throwing', () => {
    const meta = { title: 'T', range: lastMonth, generatedBy: 'x', generatedOn: 'today' };
    const html = orderListHtml(
      { orders: [], totalCount: 0, listedRevenue: 0, showCustomer: false },
      meta,
    );
    expect(html).toContain('No data for this period');
    const sales = salesSummaryHtml(
      {
        kpis: {
          from: lastMonth.from,
          to: lastMonth.to,
          revenue: { value: 0, previous: 0, changePct: null },
          orders: { value: 0, previous: 0, changePct: null },
          aov: { value: 0, previous: 0, changePct: null },
          returnRate: { value: 0, previous: 0, changePct: null },
        },
        trend: [],
        trendGrain: 'day',
        categories: [],
        topProducts: [],
      },
      meta,
    );
    expect(sales).toContain('No previous period data');
  });
});

describe('PDF generation', () => {
  it('creates a real PDF in under 5 s, stores the file and a 24 h row', async () => {
    const started = Date.now();
    const report = await reportService.generate(readonlyPool, admin, {
      type: 'sales_summary',
      params: lastMonth,
      appDb: pool,
      dir,
    });
    expect(Date.now() - started).toBeLessThan(LIMITS.reportPdfTargetMs);
    const file = path.join(dir, `${report.id}.pdf`);
    const bytes = await readFile(file);
    expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
    expect(bytes.length).toBeGreaterThan(5_000);
    expect(report.filename).toBe(`sales-summary-${lastMonth.from}-to-${lastMonth.to}.pdf`);
    expect(report.downloadUrl).toBe(`/api/reports/${report.id}/download`);
    const hours = (Date.parse(report.expiresAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(LIMITS.reportExpiryHours - 0.1);
    expect(hours).toBeLessThanOrEqual(LIMITS.reportExpiryHours);
  });

  it('renders all four report types as PDFs', async () => {
    for (const type of ['inventory_status', 'returns_analysis', 'order_list'] as const) {
      const report = await reportService.generate(readonlyPool, analyst, {
        type,
        params: lastMonth,
        appDb: pool,
        dir,
      });
      const bytes = await readFile(path.join(dir, `${report.id}.pdf`));
      expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
    }
  });

  it('rejects a title that is too long and a range over 366 days', async () => {
    await expect(
      reportService.generate(readonlyPool, admin, {
        type: 'sales_summary',
        params: { ...lastMonth, title: 'x'.repeat(LIMITS.reportTitleMaxChars + 1) },
        appDb: pool,
        dir,
      }),
    ).rejects.toThrow(/title/);
    await expect(
      reportService.buildHtml(readonlyPool, admin, {
        type: 'sales_summary',
        params: { from: '2025-01-01', to: '2026-12-01' },
      }),
    ).rejects.toThrow();
  });
});

describe('REST: list and download', () => {
  const app = createApp({
    logger: silentLog,
    limits: { restPerMinute: 1000, loginPerMinute: 1000 },
  });
  let adminToken = '';
  let analystToken = '';

  async function login(email: string | undefined, password: string | undefined): Promise<string> {
    const res = await request(app).post('/api/auth/login').send({ email, password });
    return (res.body as { token: string }).token;
  }

  beforeAll(async () => {
    adminToken = await login(config.ADMIN_EMAIL, config.ADMIN_PASSWORD);
    analystToken = await login(config.ANALYST_EMAIL, config.ANALYST_PASSWORD);
  });

  it('needs a token', async () => {
    expect((await request(app).get('/api/reports')).status).toBe(401);
  });

  it('lists only the owner’s non-expired reports and streams the PDF with a filename', async () => {
    // Written to the default folder because the route reads from there.
    const mine = await reportService.generate(readonlyPool, admin, {
      type: 'order_list',
      params: { from: lastMonth.from, to: '2026-11-05' },
      appDb: pool,
    });
    const expiredOne = await reportService.generate(readonlyPool, admin, {
      type: 'inventory_status',
      params: lastMonth,
      appDb: pool,
    });
    await query(pool, "UPDATE reports SET expires_at = now() - interval '1 minute' WHERE id = $1", [
      expiredOne.id,
    ]);

    const list = await request(app)
      .get('/api/reports')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(list.status).toBe(200);
    const ids = (list.body as { items: { id: string }[] }).items.map((r) => r.id);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(expiredOne.id);

    const other = await request(app)
      .get('/api/reports')
      .set('Authorization', `Bearer ${analystToken}`);
    expect((other.body as { items: { id: string }[] }).items.map((r) => r.id)).not.toContain(
      mine.id,
    );

    const dl = await request(app)
      .get(mine.downloadUrl)
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(dl.status).toBe(200);
    expect(dl.headers['content-type']).toContain('application/pdf');
    expect(dl.headers['content-disposition']).toContain(`filename="${mine.filename}"`);
    expect((dl.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');

    // Another user's download and an expired report are both a plain 404.
    const stolen = await request(app)
      .get(mine.downloadUrl)
      .set('Authorization', `Bearer ${analystToken}`);
    expect(stolen.status).toBe(404);
    const late = await request(app)
      .get(expiredOne.downloadUrl)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(late.status).toBe(404);
    expect((late.body as { error: { code: string } }).error.code).toBe('not_found');
  });

  it('rejects an id that is not a UUID', async () => {
    const res = await request(app)
      .get('/api/reports/not-a-uuid/download')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(400);
  });
});

describe('cleanup', () => {
  it('one file that cannot be unlinked does not block the other expired rows (R07-05)', async () => {
    const stuck = await reportService.generate(readonlyPool, admin, {
      type: 'inventory_status',
      params: lastMonth,
      appDb: pool,
      dir,
    });
    const fine = await reportService.generate(readonlyPool, admin, {
      type: 'inventory_status',
      params: lastMonth,
      appDb: pool,
      dir,
    });
    // A directory where the file should be: unlink fails with EISDIR or EPERM, not ENOENT.
    await rm(path.join(dir, `${stuck.id}.pdf`));
    await mkdir(path.join(dir, `${stuck.id}.pdf`));
    await query(
      pool,
      "UPDATE reports SET expires_at = now() - interval '1 hour' WHERE id = ANY($1::uuid[])",
      [[stuck.id, fine.id]],
    );
    await deleteExpiredReports(pool, dir);
    const left = await query<{ id: string }>(
      pool,
      'SELECT id FROM reports WHERE id = ANY($1::uuid[])',
      [[stuck.id, fine.id]],
    );
    expect(left.map((r) => r.id)).toEqual([stuck.id]);
    expect(existsSync(path.join(dir, `${fine.id}.pdf`))).toBe(false);
    await rm(path.join(dir, `${stuck.id}.pdf`), { recursive: true });
    await query(pool, 'DELETE FROM reports WHERE id = $1', [stuck.id]);
  });

  it('deletes expired files and rows but keeps live ones', async () => {
    const live = await reportService.generate(readonlyPool, admin, {
      type: 'inventory_status',
      params: lastMonth,
      appDb: pool,
      dir,
    });
    const old = await reportService.generate(readonlyPool, admin, {
      type: 'inventory_status',
      params: lastMonth,
      appDb: pool,
      dir,
    });
    await query(pool, "UPDATE reports SET expires_at = now() - interval '1 hour' WHERE id = $1", [
      old.id,
    ]);
    // A row whose file is already gone must not stop the run.
    const ghost = await reportService.generate(readonlyPool, admin, {
      type: 'inventory_status',
      params: lastMonth,
      appDb: pool,
      dir,
    });
    await rm(path.join(dir, `${ghost.id}.pdf`));
    await query(pool, "UPDATE reports SET expires_at = now() - interval '1 hour' WHERE id = $1", [
      ghost.id,
    ]);

    const removed = await deleteExpiredReports(pool, dir);
    expect(removed).toBeGreaterThanOrEqual(2);
    expect(existsSync(path.join(dir, `${old.id}.pdf`))).toBe(false);
    expect(existsSync(path.join(dir, `${live.id}.pdf`))).toBe(true);
    const rows = await query<{ id: string }>(
      pool,
      'SELECT id FROM reports WHERE id = ANY($1::uuid[])',
      [[live.id, old.id, ghost.id]],
    );
    expect(rows.map((r) => r.id)).toEqual([live.id]);
  });

  it('never reads outside the reports folder, whatever file_path says', async () => {
    const r = await reportService.generate(readonlyPool, admin, {
      type: 'inventory_status',
      params: lastMonth,
      appDb: pool,
      dir,
    });
    await query(pool, 'UPDATE reports SET file_path = $2 WHERE id = $1', [
      r.id,
      '../../etc/passwd',
    ]);
    await expect(reportService.getFile(pool, admin, { id: r.id, dir })).rejects.toThrow(
      /not found/i,
    );
    await writeFile(path.join(dir, 'passwd'), 'x');
    await expect(reportService.getFile(pool, admin, { id: r.id, dir })).resolves.toBeTruthy();
  });
});

describe('generate_pdf_report tool', () => {
  const tool = defaultTools.find((t) => t.name === 'generate_pdf_report');
  const ctx = (user: UserContext): ToolContext => ({
    user,
    db: readonlyPool,
    appDb: pool,
    results: new ResultStore(),
    conversationId: 'c',
    signal: new AbortController().signal,
    log: silentLog,
  });

  it('is registered with a longer timeout than other tools', () => {
    expect(tool).toBeDefined();
    expect(tool?.timeoutMs).toBe(LIMITS.reportToolTimeoutMs);
    expect(tool?.timeoutMs).toBeGreaterThan(LIMITS.toolTimeoutMs);
  });

  it('returns the link the model may quote and a matching report artifact', async () => {
    const out = await tool!.execute(
      { report_type: 'returns_analysis', from: lastMonth.from, to: lastMonth.to },
      ctx(admin),
    );
    const fm = out.forModel as {
      ok: boolean;
      report_id: string;
      filename: string;
      download_url: string;
      expires_at: string;
    };
    expect(fm.ok).toBe(true);
    expect(fm.download_url).toBe(`/api/reports/${fm.report_id}/download`);
    expect(out.artifacts).toEqual([
      {
        kind: 'report',
        reportId: fm.report_id,
        filename: fm.filename,
        downloadUrl: fm.download_url,
        expiresAt: fm.expires_at,
      },
    ]);
    const rows = await query<{ n: string }>(
      pool,
      'SELECT COUNT(*) AS n FROM reports WHERE id = $1',
      [fm.report_id],
    );
    expect(rows[0]?.n).toBe('1');
  });

  it('fails without a link on a bad range (so the model cannot claim success)', async () => {
    await expect(
      tool!.execute(
        { report_type: 'sales_summary', from: '2026-11-30', to: '2026-11-01' },
        ctx(admin),
      ),
    ).rejects.toThrow();
    await expect(
      tool!.execute({ report_type: 'nope', from: lastMonth.from, to: lastMonth.to }, ctx(admin)),
    ).rejects.toThrow();
  });
});
