import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder): void {
  pgm.sql(`
    CREATE INDEX orders_created_at_idx ON orders (created_at);
    CREATE INDEX orders_status_created_at_idx ON orders (status, created_at);
    CREATE INDEX order_items_order_id_idx ON order_items (order_id);
    CREATE INDEX order_items_product_id_idx ON order_items (product_id);
    CREATE INDEX products_category_id_idx ON products (category_id);
    CREATE INDEX returns_order_id_idx ON returns (order_id);
    CREATE INDEX returns_created_at_idx ON returns (created_at);
  `);
}

export function down(pgm: MigrationBuilder): void {
  pgm.sql(`
    DROP INDEX IF EXISTS returns_created_at_idx, returns_order_id_idx, products_category_id_idx,
      order_items_product_id_idx, order_items_order_id_idx, orders_status_created_at_idx,
      orders_created_at_idx;
  `);
}
