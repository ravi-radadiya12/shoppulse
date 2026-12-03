import type { MigrationBuilder } from 'node-pg-migrate';

// CREATE ROLE cannot take bind parameters, so the password is embedded as a literal.
// Only a conservative character set is accepted; `openssl rand -hex` values always pass.
function passwordLiteral(name: string): string {
  const value = process.env[name];
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error(`${name} must be set and contain only letters, digits, "_" or "-"`);
  }
  return `'${value}'`;
}

export function up(pgm: MigrationBuilder): void {
  const appPw = passwordLiteral('APP_DB_PASSWORD');
  const chatPw = passwordLiteral('CHAT_READONLY_PASSWORD');
  pgm.sql(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'shoppulse_app') THEN
        CREATE ROLE shoppulse_app LOGIN PASSWORD ${appPw};
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'chat_readonly') THEN
        CREATE ROLE chat_readonly LOGIN PASSWORD ${chatPw};
      END IF;
    END
    $$;

    -- Keep passwords in step with .env when the role already existed.
    ALTER ROLE shoppulse_app PASSWORD ${appPw};
    ALTER ROLE chat_readonly PASSWORD ${chatPw};

    DO $$
    BEGIN
      EXECUTE format('GRANT CONNECT ON DATABASE %I TO shoppulse_app, chat_readonly', current_database());
    END
    $$;

    -- App role: CRUD on everything, now and for future tables created by the owner.
    GRANT USAGE ON SCHEMA public TO shoppulse_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO shoppulse_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO shoppulse_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO shoppulse_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO shoppulse_app;

    -- Chat role: explicit SELECT allow-list only. Not granted: users, reports.
    -- Future tables get no default grant for this role (deny by default).
    GRANT USAGE ON SCHEMA public TO chat_readonly;
    GRANT SELECT ON categories, products, orders, order_items, returns,
                    customers, customers_masked, document_chunks TO chat_readonly;
    ALTER ROLE chat_readonly SET default_transaction_read_only = on;
    ALTER ROLE chat_readonly SET statement_timeout = '5s';
    ALTER ROLE chat_readonly SET idle_in_transaction_session_timeout = '10s';
  `);
}

export function down(pgm: MigrationBuilder): void {
  pgm.sql(`
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM shoppulse_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      REVOKE USAGE, SELECT ON SEQUENCES FROM shoppulse_app;
    DROP OWNED BY chat_readonly;
    DROP OWNED BY shoppulse_app;
    DROP ROLE IF EXISTS chat_readonly;
    DROP ROLE IF EXISTS shoppulse_app;
  `);
}
