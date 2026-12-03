import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  artifactSchema,
  chatEventSchema,
  chatRequestSchema,
  customersResponseSchema,
  dateRangeQuerySchema,
  errorResponseSchema,
  healthResponseSchema,
  kpisResponseSchema,
  loginRequestSchema,
  loginResponseSchema,
  orderDetailSchema,
  ordersQuerySchema,
  ordersResponseSchema,
  productsQuerySchema,
  productsResponseSchema,
  reportsResponseSchema,
  revenueQuerySchema,
  revenueResponseSchema,
  tableArtifactSchema,
  toolLabel,
  topProductsQuerySchema,
  topProductsResponseSchema,
  userContextSchema,
} from './index.js';

const uuid = '123e4567-e89b-42d3-a456-426614174000';
const user = { id: uuid, email: 'a@b.co', name: 'A', role: 'admin' };
const kpi = { value: 1, previous: 2, changePct: -0.5 };
const order = {
  id: 1,
  createdAt: '2026-12-01T10:00:00Z',
  status: 'placed',
  totalInr: 999,
  city: 'Pune',
  paymentMethod: 'upi',
  customerName: null,
};
const product = {
  id: 1,
  sku: 'S1',
  name: 'Kurta',
  category: 'Kurtas',
  priceInr: 1200,
  stockQty: 3,
  reorderLevel: 5,
  isActive: true,
  unitsSold30d: 7,
};

const cases: [string, z.ZodType, unknown, unknown][] = [
  ['user context', userContextSchema, user, { ...user, role: 'root' }],
  [
    'login request',
    loginRequestSchema,
    { email: 'a@b.co', password: 'x' },
    { email: 'nope', password: 'x' },
  ],
  ['login response', loginResponseSchema, { token: 't', user }, { token: '', user }],
  ['error', errorResponseSchema, { error: { code: 'X', message: 'm' } }, { error: 'm' }],
  [
    'date range query',
    dateRangeQuerySchema,
    { from: '2026-01-01', to: '2026-01-31' },
    { from: '1/1/26', to: '2026-01-31' },
  ],
  [
    'kpis',
    kpisResponseSchema,
    { from: 'a', to: 'b', revenue: kpi, orders: kpi, aov: kpi, returnRate: kpi },
    { from: 'a' },
  ],
  [
    'revenue query',
    revenueQuerySchema,
    { from: '2026-01-01', to: '2026-01-31', grain: 'week' },
    { from: '2026-01-01', to: '2026-01-31', grain: 'year' },
  ],
  [
    'revenue',
    revenueResponseSchema,
    { grain: 'day', points: [{ period: '2026-01-01', revenue: 1, orders: 1 }] },
    { grain: 'day', points: [{}] },
  ],
  [
    'top products query',
    topProductsQuerySchema,
    { from: '2026-01-01', to: '2026-01-31', limit: '5' },
    { from: '2026-01-01', to: '2026-01-31', limit: '99' },
  ],
  [
    'top products',
    topProductsResponseSchema,
    { items: [{ rank: 1, productId: 1, name: 'n', category: 'c', revenue: 1, units: 1 }] },
    { items: [{ rank: 1 }] },
  ],
  ['orders query', ordersQuerySchema, { status: 'shipped', page: '2' }, { pageSize: '500' }],
  [
    'orders',
    ordersResponseSchema,
    { items: [order], page: 1, pageSize: 20, totalCount: 1 },
    { items: [order], page: 0, pageSize: 20, totalCount: 1 },
  ],
  [
    'order detail',
    orderDetailSchema,
    {
      ...order,
      state: 'MH',
      deliveredAt: null,
      customerEmail: null,
      customerPhone: null,
      items: [],
      returns: [],
    },
    order,
  ],
  ['products query', productsQuerySchema, { lowStock: 'true' }, { lowStock: 'yes' }],
  [
    'products',
    productsResponseSchema,
    { items: [product], page: 1, pageSize: 20, totalCount: 1 },
    { items: [{ id: 1 }], page: 1, pageSize: 20, totalCount: 1 },
  ],
  [
    'customers',
    customersResponseSchema,
    {
      items: [{ id: 1, name: 'n', email: 'e', city: 'c', orderCount: 1, lifetimeValueInr: 1 }],
      page: 1,
      pageSize: 20,
      totalCount: 1,
    },
    { items: [{ id: 1 }], page: 1, pageSize: 20, totalCount: 1 },
  ],
  [
    'reports',
    reportsResponseSchema,
    {
      items: [
        {
          id: uuid,
          reportType: 'order_list',
          filename: 'f.pdf',
          createdAt: 'a',
          expiresAt: 'b',
          expired: false,
          downloadUrl: '/x',
        },
      ],
    },
    { items: [{ id: 'x' }] },
  ],
  ['health', healthResponseSchema, { status: 'ok', db: 'up' }, { status: 'fine', db: 'up' }],
  [
    'chat request',
    chatRequestSchema,
    { conversationId: uuid, message: 'hi' },
    { conversationId: uuid, message: 'x'.repeat(1001) },
  ],
  [
    'table artifact',
    tableArtifactSchema,
    {
      kind: 'table',
      title: 't',
      columns: [{ key: 'a', label: 'A', type: 'text' }],
      rows: [{ a: 'x' }],
    },
    { kind: 'table', title: 't', columns: [], rows: [] },
  ],
  [
    'artifact (chart)',
    artifactSchema,
    {
      kind: 'chart',
      chartType: 'bar',
      title: 't',
      xKey: 'x',
      series: [{ key: 'y', label: 'Y' }],
      data: [{ x: 'a', y: 1 }],
      valueFormat: 'currency',
    },
    { kind: 'chart', chartType: 'radar' },
  ],
  [
    'artifact (report)',
    artifactSchema,
    { kind: 'report', reportId: uuid, filename: 'f.pdf', downloadUrl: '/d', expiresAt: 'x' },
    { kind: 'report', reportId: 'nope' },
  ],
  [
    'artifact (sources)',
    artifactSchema,
    { kind: 'sources', items: [{ document: 'd', section: 's' }] },
    { kind: 'sources', items: [{ document: 'd' }] },
  ],
];

describe('zod schemas', () => {
  it.each(cases)('%s accepts valid and rejects invalid', (_name, schema, good, bad) => {
    expect(schema.safeParse(good).success).toBe(true);
    expect(schema.safeParse(bad).success).toBe(false);
  });
});

describe('chat events', () => {
  const valid: unknown[] = [
    { type: 'text', delta: 'hi' },
    { type: 'tool_start', id: 't1', name: 'get_top_products' },
    { type: 'tool_end', id: 't1', ok: true, ms: 12 },
    { type: 'artifact', artifact: { kind: 'sources', items: [] } },
    {
      type: 'trace',
      step: 1,
      model: 'm',
      inputTokens: 1,
      outputTokens: 1,
      durationMs: 5,
      toolNames: [],
    },
    { type: 'error', code: 'X', message: 'm' },
    {
      type: 'done',
      conversationId: uuid,
      usage: { inputTokens: 1, outputTokens: 2 },
      costUsd: 0.01,
    },
  ];

  it.each(valid)('accepts %j', (event) => {
    expect(chatEventSchema.safeParse(event).success).toBe(true);
  });

  it('rejects unknown types and bad payloads', () => {
    expect(chatEventSchema.safeParse({ type: 'nope' }).success).toBe(false);
    expect(chatEventSchema.safeParse({ type: 'tool_end', id: 't', ok: 'yes', ms: 1 }).success).toBe(
      false,
    );
  });

  it('labels tools', () => {
    expect(toolLabel('get_top_products')).toBe('Ranking products');
    expect(toolLabel('unknown_tool')).toBe('Working');
  });
});
