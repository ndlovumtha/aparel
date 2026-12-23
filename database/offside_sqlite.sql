-- Offside Apparell Relational Database Export (SQLite)
-- Generated: 2026-12-23T07:14:05.993Z
PRAGMA foreign_keys = OFF;
BEGIN TRANSACTION;

CREATE TABLE IF NOT EXISTS commerce_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      store_name TEXT NOT NULL,
      currency TEXT NOT NULL,
      tax_rate_percent REAL NOT NULL,
      express_shipping_fee REAL NOT NULL,
      standard_shipping_fee REAL NOT NULL,
      free_shipping_threshold REAL NOT NULL,
      auto_deduct_stock INTEGER NOT NULL,
      sync_status TEXT NOT NULL,
      last_audit_at TEXT,
      items_count INTEGER NOT NULL
    );

CREATE TABLE IF NOT EXISTS customer_profiles (
      user_id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      club_or_team TEXT,
      address TEXT NOT NULL,
      apartment TEXT,
      city TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'Zimbabwe',
      updated_at TEXT NOT NULL
    );

CREATE TABLE IF NOT EXISTS deleted_products (
      product_id TEXT PRIMARY KEY,
      deleted_at TEXT NOT NULL
    );

CREATE TABLE IF NOT EXISTS integration_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

CREATE TABLE IF NOT EXISTS invoices (
      invoice_number TEXT PRIMARY KEY,
      order_number TEXT UNIQUE NOT NULL REFERENCES orders(order_number) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      order_ref TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      store_name TEXT NOT NULL,
      currency TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      destination TEXT NOT NULL,
      items_json TEXT NOT NULL,
      shipping_method TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      discount_code TEXT,
      discount_percentage REAL,
      tax_rate_percent REAL,
      subtotal REAL NOT NULL,
      discount_amount REAL NOT NULL,
      shipping_amount REAL NOT NULL,
      tax_amount REAL NOT NULL,
      total REAL NOT NULL,
      estimated_delivery TEXT NOT NULL,
      payment_status TEXT NOT NULL,
      order_status TEXT NOT NULL,
      dispatch_courier TEXT,
      tracking_number TEXT,
      created_at_millis INTEGER NOT NULL,
      updated_at_millis INTEGER NOT NULL
    );

CREATE TABLE IF NOT EXISTS order_shipping (
      order_number TEXT PRIMARY KEY REFERENCES orders(order_number) ON DELETE CASCADE,
      email TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      athlete_id TEXT,
      club_or_team TEXT,
      address TEXT NOT NULL,
      apartment TEXT,
      city TEXT NOT NULL,
      postal_code TEXT NOT NULL,
      country TEXT NOT NULL,
      phone TEXT NOT NULL
    );

CREATE TABLE IF NOT EXISTS order_tracking (
      order_number TEXT PRIMARY KEY REFERENCES orders(order_number) ON DELETE CASCADE,
      order_ref TEXT NOT NULL,
      current_status TEXT NOT NULL,
      courier TEXT NOT NULL,
      tracking_number TEXT NOT NULL,
      order_date TEXT NOT NULL,
      estimated_delivery TEXT NOT NULL,
      athlete_name TEXT NOT NULL,
      athlete_id TEXT,
      destination TEXT NOT NULL,
      items_json TEXT NOT NULL,
      checkpoints_json TEXT NOT NULL
    );

CREATE TABLE IF NOT EXISTS orders (
      order_number TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      order_ref TEXT NOT NULL,
      order_date TEXT NOT NULL,
      items_json TEXT NOT NULL,
      shipping_method TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      discount_code TEXT,
      discount_percentage REAL,
      subtotal REAL NOT NULL,
      discount_amount REAL NOT NULL,
      shipping_amount REAL NOT NULL,
      tax_amount REAL NOT NULL,
      total REAL NOT NULL,
      estimated_delivery TEXT NOT NULL,
      status TEXT NOT NULL,
      dispatch_courier TEXT,
      tracking_number TEXT,
      dispatch_notes TEXT,
      dispatched_at TEXT,
      stock_deducted INTEGER,
      created_at_millis INTEGER NOT NULL
    );

CREATE TABLE IF NOT EXISTS paynow_transactions (
      reference TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      mode TEXT NOT NULL,
      phone TEXT,
      amount REAL NOT NULL,
      currency TEXT NOT NULL,
      poll_url TEXT NOT NULL,
      redirect_url TEXT,
      instructions TEXT,
      status TEXT NOT NULL,
      paid INTEGER NOT NULL DEFAULT 0,
      paynow_reference TEXT,
      consumed INTEGER NOT NULL DEFAULT 0,
      order_number TEXT,
      created_at_millis INTEGER NOT NULL,
      updated_at_millis INTEGER NOT NULL
    );

CREATE TABLE IF NOT EXISTS product_patches (
      product_id TEXT PRIMARY KEY,
      patch_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      sku_code TEXT NOT NULL,
      title TEXT NOT NULL,
      handle TEXT NOT NULL,
      tagline TEXT NOT NULL,
      description TEXT NOT NULL,
      price REAL NOT NULL,
      compare_at_price REAL,
      currency TEXT NOT NULL DEFAULT 'USD',
      category TEXT NOT NULL,
      sizing_type TEXT,
      discipline TEXT NOT NULL DEFAULT 'All',
      image TEXT NOT NULL,
      detail_image TEXT,
      sizes_json TEXT NOT NULL DEFAULT '[]',
      colors_json TEXT NOT NULL DEFAULT '[]',
      in_stock INTEGER NOT NULL DEFAULT 1,
      inventory_quantity INTEGER NOT NULL DEFAULT 0,
      stock_by_size_json TEXT NOT NULL DEFAULT '{}',
      stock_floor INTEGER NOT NULL DEFAULT 10,
      stock_ceiling INTEGER NOT NULL DEFAULT 80,
      weight_gsm REAL NOT NULL DEFAULT 145,
      fabric_specs_json TEXT NOT NULL DEFAULT '{}',
      athlete_fit_notes TEXT NOT NULL DEFAULT '',
      featured INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

CREATE TABLE IF NOT EXISTS promotions (
      id TEXT PRIMARY KEY,
      badge TEXT NOT NULL,
      tagline TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      promo_code TEXT NOT NULL,
      discount_value TEXT NOT NULL,
      discount_percent REAL NOT NULL DEFAULT 0,
      valid_until TEXT NOT NULL,
      image TEXT NOT NULL,
      highlight_pill TEXT NOT NULL,
      category_link TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT,
      updated_at TEXT
    );

CREATE TABLE IF NOT EXISTS rights_profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      permissions_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

CREATE TABLE IF NOT EXISTS schema_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

CREATE TABLE IF NOT EXISTS stock_alarms (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      product_title TEXT NOT NULL,
      alarm_type TEXT NOT NULL,
      trigger_scope TEXT NOT NULL,
      size TEXT,
      current_quantity INTEGER NOT NULL,
      threshold INTEGER NOT NULL,
      acknowledged INTEGER NOT NULL DEFAULT 0,
      recipient_email TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at_millis INTEGER NOT NULL
    );

CREATE TABLE IF NOT EXISTS superuser_accounts (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

CREATE TABLE IF NOT EXISTS sync_logs (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      timestamp TEXT NOT NULL,
      event TEXT NOT NULL,
      details TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at_millis INTEGER NOT NULL
    );

CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      created_by TEXT,
      permissions_json TEXT NOT NULL DEFAULT '[]',
      rights_profile_name TEXT
    );

CREATE TABLE IF NOT EXISTS woo_order_links (
      order_number TEXT PRIMARY KEY,
      woo_order_id INTEGER NOT NULL UNIQUE
    );

CREATE TABLE IF NOT EXISTS woo_product_links (
      local_product_id TEXT PRIMARY KEY,
      woo_product_id INTEGER NOT NULL UNIQUE
    );

-- Data for commerce_config
INSERT OR REPLACE INTO "commerce_config" ("id", "store_name", "currency", "tax_rate_percent", "express_shipping_fee", "standard_shipping_fee", "free_shipping_threshold", "auto_deduct_stock", "sync_status", "last_audit_at", "items_count") VALUES (1, 'Offside Apparell', 'USD', 8, 24, 12, 150, 1, 'synced', '2026-12-23T07:14:05.990Z', 0);

-- Data for integration_settings
INSERT OR REPLACE INTO "integration_settings" ("key", "value_json", "updated_at") VALUES ('woo_sync', '{"autoSyncOrders":true,"lastSyncAt":null,"lastSyncDirection":null,"lastError":null}', '2026-12-23T07:14:05.991Z');

-- Data for schema_meta
INSERT OR REPLACE INTO "schema_meta" ("key", "value", "updated_at") VALUES ('migrated_from_json', 'none', '2026-12-23T07:14:05.991Z');

CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at_millis DESC);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_paynow_user ON paynow_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_sort ON products(sort_order ASC);
CREATE INDEX IF NOT EXISTS idx_promotions_sort ON promotions(sort_order ASC);
CREATE INDEX IF NOT EXISTS idx_stock_alarms_created ON stock_alarms(created_at_millis DESC);
CREATE INDEX IF NOT EXISTS idx_sync_logs_seq ON sync_logs(seq DESC);
CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users(LOWER(username));

COMMIT;
PRAGMA foreign_keys = ON;
