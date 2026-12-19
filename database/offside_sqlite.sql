-- Offside Apparell Relational Database Export (SQLite)
-- Generated: 2026-12-19T06:37:32.401Z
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
INSERT OR REPLACE INTO "commerce_config" ("id", "store_name", "currency", "tax_rate_percent", "express_shipping_fee", "standard_shipping_fee", "free_shipping_threshold", "auto_deduct_stock", "sync_status", "last_audit_at", "items_count") VALUES (1, 'Offside Apparell', 'USD', 8, 24, 12, 150, 1, 'synced', '2026-12-19T06:07:11.954Z', 6);

-- Data for integration_settings
INSERT OR REPLACE INTO "integration_settings" ("key", "value_json", "updated_at") VALUES ('woo_sync', '{"autoSyncOrders":true,"lastSyncAt":"2026-12-19T06:30:07.152Z","lastSyncDirection":"pull_products","lastError":null}', '2026-12-19T06:30:07.153Z');

-- Data for products
INSERT OR REPLACE INTO "products" ("id", "sku_code", "title", "handle", "tagline", "description", "price", "compare_at_price", "currency", "category", "sizing_type", "discipline", "image", "detail_image", "sizes_json", "colors_json", "in_stock", "inventory_quantity", "stock_by_size_json", "stock_floor", "stock_ceiling", "weight_gsm", "fabric_specs_json", "athlete_fit_notes", "featured", "sort_order", "updated_at") VALUES ('offside-woo-1392', 'Black: MAK-EMB-SWT-BLK', 'Makokoba Sweaters', 'makokoba-sweaters', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 34.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Sweater-Black.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 1, '2026-12-19T06:30:07.111Z');
INSERT OR REPLACE INTO "products" ("id", "sku_code", "title", "handle", "tagline", "description", "price", "compare_at_price", "currency", "category", "sizing_type", "discipline", "image", "detail_image", "sizes_json", "colors_json", "in_stock", "inventory_quantity", "stock_by_size_json", "stock_floor", "stock_ceiling", "weight_gsm", "fabric_specs_json", "athlete_fit_notes", "featured", "sort_order", "updated_at") VALUES ('offside-woo-1390', 'MAK-EMB-POL-WHT', 'Makokoba Polo Shirts', 'makokoba-polo-shirts', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 19.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-White-Polo-Shirt.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 2, '2026-12-19T06:30:07.139Z');
INSERT OR REPLACE INTO "products" ("id", "sku_code", "title", "handle", "tagline", "description", "price", "compare_at_price", "currency", "category", "sizing_type", "discipline", "image", "detail_image", "sizes_json", "colors_json", "in_stock", "inventory_quantity", "stock_by_size_json", "stock_floor", "stock_ceiling", "weight_gsm", "fabric_specs_json", "athlete_fit_notes", "featured", "sort_order", "updated_at") VALUES ('offside-woo-1388', 'MAK-EMB-HD-WHT', 'Makokoba Hoodies', 'makokoba-hoodies', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 34.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Hoodie-Black.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 3, '2026-12-19T06:30:07.141Z');
INSERT OR REPLACE INTO "products" ("id", "sku_code", "title", "handle", "tagline", "description", "price", "compare_at_price", "currency", "category", "sizing_type", "discipline", "image", "detail_image", "sizes_json", "colors_json", "in_stock", "inventory_quantity", "stock_by_size_json", "stock_floor", "stock_ceiling", "weight_gsm", "fabric_specs_json", "athlete_fit_notes", "featured", "sort_order", "updated_at") VALUES ('offside-woo-1387', 'WC-1387', 'Bucket Hat Pro', 'product', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 12.5, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Bucket-Hat-White.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 24, '{"S":6,"M":6,"L":6,"XL":6}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 4, '2026-12-19T06:30:07.142Z');
INSERT OR REPLACE INTO "products" ("id", "sku_code", "title", "handle", "tagline", "description", "price", "compare_at_price", "currency", "category", "sizing_type", "discipline", "image", "detail_image", "sizes_json", "colors_json", "in_stock", "inventory_quantity", "stock_by_size_json", "stock_floor", "stock_ceiling", "weight_gsm", "fabric_specs_json", "athlete_fit_notes", "featured", "sort_order", "updated_at") VALUES ('offside-woo-1386', 'MAK-EMB-CN-WHT', 'Makokoba Crew Neck with Embroidery', 'makokoba-crew-neck-with-embroidery', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 14.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Crew-White.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 5, '2026-12-19T06:30:07.143Z');
INSERT OR REPLACE INTO "products" ("id", "sku_code", "title", "handle", "tagline", "description", "price", "compare_at_price", "currency", "category", "sizing_type", "discipline", "image", "detail_image", "sizes_json", "colors_json", "in_stock", "inventory_quantity", "stock_by_size_json", "stock_floor", "stock_ceiling", "weight_gsm", "fabric_specs_json", "athlete_fit_notes", "featured", "sort_order", "updated_at") VALUES ('offside-woo-1384', 'MAK-EMB-CAP-WHT-OS', 'Makokoba Caps', 'makokoba-caps', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 10.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Cap-Black.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 10, '{"S":3,"M":3,"L":2,"XL":2}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 6, '2026-12-19T06:30:07.146Z');
INSERT OR REPLACE INTO "products" ("id", "sku_code", "title", "handle", "tagline", "description", "price", "compare_at_price", "currency", "category", "sizing_type", "discipline", "image", "detail_image", "sizes_json", "colors_json", "in_stock", "inventory_quantity", "stock_by_size_json", "stock_floor", "stock_ceiling", "weight_gsm", "fabric_specs_json", "athlete_fit_notes", "featured", "sort_order", "updated_at") VALUES ('offside-woo-1382', 'MAK-EMB-BN-WHT-OS', 'Makokoba Bucket Hats', 'makokoba-bucket-hats', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 12.5, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-Bucket-Hat-White.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 7, '2026-12-19T06:30:07.148Z');
INSERT OR REPLACE INTO "products" ("id", "sku_code", "title", "handle", "tagline", "description", "price", "compare_at_price", "currency", "category", "sizing_type", "discipline", "image", "detail_image", "sizes_json", "colors_json", "in_stock", "inventory_quantity", "stock_by_size_json", "stock_floor", "stock_ceiling", "weight_gsm", "fabric_specs_json", "athlete_fit_notes", "featured", "sort_order", "updated_at") VALUES ('offside-woo-1381', 'MAK-EMB-BN-MAR-OS', 'Makokoba Beanies', 'makokoba-beanies', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 14.99, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Makokoba-University-Beanies.jpeg', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 1, '{"S":1,"M":0,"L":0,"XL":0}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 8, '2026-12-19T06:30:07.149Z');
INSERT OR REPLACE INTO "products" ("id", "sku_code", "title", "handle", "tagline", "description", "price", "compare_at_price", "currency", "category", "sizing_type", "discipline", "image", "detail_image", "sizes_json", "colors_json", "in_stock", "inventory_quantity", "stock_by_size_json", "stock_floor", "stock_ceiling", "weight_gsm", "fabric_specs_json", "athlete_fit_notes", "featured", "sort_order", "updated_at") VALUES ('offside-woo-1359', 'WC-1359', 'Makokoba University Tshirt', 'makokoba-university-tshirt', 'Makokoba University Collection', 'Official Makokoba University apparel crafted for quality, identity, and everyday performance.', 20, NULL, 'USD', 'Makokoba University', 'apparel_alpha', 'All', 'https://store.offsideapparell.com/wp-content/uploads/2026/12/Screenshot-2026-12-03-224224.png', NULL, '["S","M","L","XL"]', '[{"name":"Pitch Carbon","hex":"#0F1115"}]', 1, 24, '{"S":6,"M":6,"L":6,"XL":6}', 8, 80, 145, '{"composition":"Performance Technical Knit","treatment":"Moisture-Wicking Finish","seamType":"Reinforced Twin-Needle Seam","breathabilityRating":"Breathable Weave"}', 'Standard tailored sizing with verified per-size warehouse stock.', 0, 9, '2026-12-19T06:30:07.151Z');

-- Data for schema_meta
INSERT OR REPLACE INTO "schema_meta" ("key", "value", "updated_at") VALUES ('migrated_from_json', 'none', '2026-12-19T06:07:11.955Z');

-- Data for sync_logs
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (1, 'log-1797660450664-1f45', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'success', 1797660450673);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (2, 'log-1797660450674-1037', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'success', 1797660450674);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (3, 'log-1797660450675-947c', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'success', 1797660450675);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (4, 'log-1797660450676-1bd0', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'success', 1797660450676);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (5, 'log-1797660450676-98e1', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'success', 1797660450677);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (6, 'log-1797660450677-8a9d', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Caps" from WooCommerce #1384 (10 units).', 'success', 1797660450677);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (7, 'log-1797660450678-84bd', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'success', 1797660450678);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (8, 'log-1797660450679-69c8', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'success', 1797660450679);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (9, 'log-1797660450680-206e', '06:07:30 AM', 'WOO_PRODUCT_IMPORTED', 'Storefront Auto-Sync imported "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'success', 1797660450680);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (10, 'log-1797660450681-6984', '06:07:30 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 9 new and updated 0 WooCommerce products (0 skipped).', 'success', 1797660450681);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (11, 'log-1797661797205-642d', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'info', 1797661797222);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (12, 'log-1797661797224-1b3d', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'info', 1797661797224);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (13, 'log-1797661797224-be7f', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'info', 1797661797225);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (14, 'log-1797661797225-f0bc', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'info', 1797661797225);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (15, 'log-1797661797226-df5e', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'info', 1797661797226);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (16, 'log-1797661797227-18bc', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Caps" from WooCommerce #1384 (10 units).', 'info', 1797661797228);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (17, 'log-1797661797228-b16b', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'info', 1797661797229);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (18, 'log-1797661797229-3733', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797661797229);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (19, 'log-1797661797231-5223', '06:29:57 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797661797231);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (20, 'log-1797661797232-f2ca', '06:29:57 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797661797232);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (21, 'log-1797661807112-673e', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Sweaters" from WooCommerce #1392 (1 units).', 'info', 1797661807137);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (22, 'log-1797661807139-709c', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Polo Shirts" from WooCommerce #1390 (1 units).', 'info', 1797661807140);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (23, 'log-1797661807141-9551', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Hoodies" from WooCommerce #1388 (1 units).', 'info', 1797661807141);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (24, 'log-1797661807142-b91e', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Bucket Hat Pro" from WooCommerce #1387 (24 units).', 'info', 1797661807142);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (25, 'log-1797661807143-6e6e', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Crew Neck with Embroidery" from WooCommerce #1386 (1 units).', 'info', 1797661807144);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (26, 'log-1797661807147-8358', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Caps" from WooCommerce #1384 (10 units).', 'info', 1797661807147);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (27, 'log-1797661807148-de4c', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Bucket Hats" from WooCommerce #1382 (1 units).', 'info', 1797661807148);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (28, 'log-1797661807149-c16f', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba Beanies" from WooCommerce #1381 (1 units).', 'info', 1797661807149);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (29, 'log-1797661807152-77ad', '06:30:07 AM', 'WOO_PRODUCT_UPDATED', 'Storefront Auto-Sync synced "Makokoba University Tshirt" from WooCommerce #1359 (24 units).', 'info', 1797661807152);
INSERT OR REPLACE INTO "sync_logs" ("seq", "id", "timestamp", "event", "details", "status", "created_at_millis") VALUES (30, 'log-1797661807154-1354', '06:30:07 AM', 'WOO_PULL_PRODUCTS', 'Storefront Auto-Sync: Imported 0 new and updated 9 WooCommerce products (0 skipped).', 'success', 1797661807167);

-- Data for woo_product_links
INSERT OR REPLACE INTO "woo_product_links" ("local_product_id", "woo_product_id") VALUES ('offside-woo-1392', 1392);
INSERT OR REPLACE INTO "woo_product_links" ("local_product_id", "woo_product_id") VALUES ('offside-woo-1390', 1390);
INSERT OR REPLACE INTO "woo_product_links" ("local_product_id", "woo_product_id") VALUES ('offside-woo-1388', 1388);
INSERT OR REPLACE INTO "woo_product_links" ("local_product_id", "woo_product_id") VALUES ('offside-woo-1387', 1387);
INSERT OR REPLACE INTO "woo_product_links" ("local_product_id", "woo_product_id") VALUES ('offside-woo-1386', 1386);
INSERT OR REPLACE INTO "woo_product_links" ("local_product_id", "woo_product_id") VALUES ('offside-woo-1384', 1384);
INSERT OR REPLACE INTO "woo_product_links" ("local_product_id", "woo_product_id") VALUES ('offside-woo-1382', 1382);
INSERT OR REPLACE INTO "woo_product_links" ("local_product_id", "woo_product_id") VALUES ('offside-woo-1381', 1381);
INSERT OR REPLACE INTO "woo_product_links" ("local_product_id", "woo_product_id") VALUES ('offside-woo-1359', 1359);

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at_millis DESC);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_paynow_user ON paynow_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_sort ON products(sort_order ASC);
CREATE INDEX IF NOT EXISTS idx_stock_alarms_created ON stock_alarms(created_at_millis DESC);
CREATE INDEX IF NOT EXISTS idx_sync_logs_seq ON sync_logs(seq DESC);
CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users(LOWER(username));

COMMIT;
PRAGMA foreign_keys = ON;
