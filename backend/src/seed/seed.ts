import bcrypt from 'bcrypt';
import pg from 'pg';
import { config } from '../config.js';
import { logger } from '../logger.js';
import { generateDataset, type Dataset } from './generate.js';

const BCRYPT_ROUNDS = 10;
const BATCH_ROWS = 5000;

function chunks<T>(rows: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += BATCH_ROWS) out.push(rows.slice(i, i + BATCH_ROWS));
  return out;
}

async function insertUsers(client: pg.PoolClient): Promise<void> {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ANALYST_EMAIL, ANALYST_PASSWORD } = config;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD || !ANALYST_EMAIL || !ANALYST_PASSWORD) {
    throw new Error('ADMIN_EMAIL, ADMIN_PASSWORD, ANALYST_EMAIL and ANALYST_PASSWORD must be set');
  }
  const accounts = [
    { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, name: 'Store Owner', role: 'admin' },
    { email: ANALYST_EMAIL, password: ANALYST_PASSWORD, name: 'Store Analyst', role: 'analyst' },
  ];
  const hashes = await Promise.all(accounts.map((a) => bcrypt.hash(a.password, BCRYPT_ROUNDS)));
  await client.query(
    `INSERT INTO users (email, password_hash, name, role)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[])`,
    [
      accounts.map((a) => a.email),
      hashes,
      accounts.map((a) => a.name),
      accounts.map((a) => a.role),
    ],
  );
}

async function insertDataset(client: pg.PoolClient, data: Dataset): Promise<void> {
  await client.query(
    `INSERT INTO categories (id, name) SELECT * FROM unnest($1::int[], $2::text[])`,
    [data.categories.map((c) => c.id), data.categories.map((c) => c.name)],
  );

  await client.query(
    `INSERT INTO products (id, sku, name, description, category_id, price_inr, cost_inr, stock_qty, reorder_level, is_active, created_at)
     SELECT * FROM unnest($1::int[], $2::text[], $3::text[], $4::text[], $5::int[], $6::numeric[], $7::numeric[], $8::int[], $9::int[], $10::boolean[], $11::timestamptz[])`,
    [
      data.products.map((p) => p.id),
      data.products.map((p) => p.sku),
      data.products.map((p) => p.name),
      data.products.map((p) => p.description),
      data.products.map((p) => p.categoryId),
      data.products.map((p) => p.priceInr),
      data.products.map((p) => p.costInr),
      data.products.map((p) => p.stockQty),
      data.products.map((p) => p.reorderLevel),
      data.products.map((p) => p.isActive),
      data.products.map((p) => p.createdAt),
    ],
  );

  await client.query(
    `INSERT INTO customers (id, name, email, phone, city, state, created_at)
     SELECT * FROM unnest($1::int[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::timestamptz[])`,
    [
      data.customers.map((c) => c.id),
      data.customers.map((c) => c.name),
      data.customers.map((c) => c.email),
      data.customers.map((c) => c.phone),
      data.customers.map((c) => c.city),
      data.customers.map((c) => c.state),
      data.customers.map((c) => c.createdAt),
    ],
  );

  for (const rows of chunks(data.orders)) {
    await client.query(
      `INSERT INTO orders (id, customer_id, status, payment_method, total_inr, city, state, created_at, delivered_at)
       SELECT * FROM unnest($1::int[], $2::int[], $3::text[], $4::text[], $5::numeric[], $6::text[], $7::text[], $8::timestamptz[], $9::timestamptz[])`,
      [
        rows.map((o) => o.id),
        rows.map((o) => o.customerId),
        rows.map((o) => o.status),
        rows.map((o) => o.paymentMethod),
        rows.map((o) => o.totalInr),
        rows.map((o) => o.city),
        rows.map((o) => o.state),
        rows.map((o) => o.createdAt),
        rows.map((o) => o.deliveredAt),
      ],
    );
  }

  for (const rows of chunks(data.orderItems)) {
    await client.query(
      `INSERT INTO order_items (id, order_id, product_id, quantity, unit_price_inr)
       SELECT * FROM unnest($1::int[], $2::int[], $3::int[], $4::int[], $5::numeric[])`,
      [
        rows.map((i) => i.id),
        rows.map((i) => i.orderId),
        rows.map((i) => i.productId),
        rows.map((i) => i.quantity),
        rows.map((i) => i.unitPriceInr),
      ],
    );
  }

  for (const rows of chunks(data.returns)) {
    await client.query(
      `INSERT INTO returns (id, order_id, order_item_id, reason, refund_inr, status, created_at)
       SELECT * FROM unnest($1::int[], $2::int[], $3::int[], $4::text[], $5::numeric[], $6::text[], $7::timestamptz[])`,
      [
        rows.map((r) => r.id),
        rows.map((r) => r.orderId),
        rows.map((r) => r.orderItemId),
        rows.map((r) => r.reason),
        rows.map((r) => r.refundInr),
        rows.map((r) => r.status),
        rows.map((r) => r.createdAt),
      ],
    );
  }

  // Ids were inserted explicitly, so move each identity sequence past them.
  await client.query(
    `SELECT setval(pg_get_serial_sequence('categories', 'id'), (SELECT MAX(id) FROM categories))`,
  );
  await client.query(
    `SELECT setval(pg_get_serial_sequence('products', 'id'), (SELECT MAX(id) FROM products))`,
  );
  await client.query(
    `SELECT setval(pg_get_serial_sequence('customers', 'id'), (SELECT MAX(id) FROM customers))`,
  );
  await client.query(
    `SELECT setval(pg_get_serial_sequence('orders', 'id'), (SELECT MAX(id) FROM orders))`,
  );
  await client.query(
    `SELECT setval(pg_get_serial_sequence('order_items', 'id'), (SELECT MAX(id) FROM order_items))`,
  );
  await client.query(
    `SELECT setval(pg_get_serial_sequence('returns', 'id'), (SELECT MAX(id) FROM returns))`,
  );
}

async function main(): Promise<void> {
  const started = Date.now();
  const data = generateDataset(config.DEMO_TODAY);
  // The owner role is needed for TRUNCATE; the app role cannot do it.
  const owner = new pg.Pool({ connectionString: config.DATABASE_URL_OWNER });
  const client = await owner.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'TRUNCATE returns, order_items, orders, products, categories, customers, users RESTART IDENTITY CASCADE',
    );
    await insertUsers(client);
    await insertDataset(client, data);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await owner.end();
  }
  logger.info(
    {
      demoToday: data.today,
      customers: data.customers.length,
      products: data.products.length,
      orders: data.orders.length,
      orderItems: data.orderItems.length,
      returns: data.returns.length,
      ms: Date.now() - started,
    },
    'seed complete',
  );
}

main().catch((err: unknown) => {
  logger.error({ err }, 'seed failed');
  process.exit(1);
});
