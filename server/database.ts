import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CustomerOrderRecord,
  OrderPrivateShippingInfo,
  Product,
  RightsProfileDefinition,
  SalesInvoiceRecord,
  ShipmentTrackingRecord,
  StockAlarm,
  StoreCommerceConfig,
  SyncLogEntry,
} from '../src/types/store.ts';
import type {
  CustomerProfileData,
  PaynowSavedConfig,
  PaynowTransactionRecord,
  PersistedOrderEntry,
  ProductVariantPatch,
  StoredSuperuserRecord,
  StoredUserRecord,
  WooSyncState,
} from './authStore.ts';

import {
  clearMysqlTablesAndRecreateSchema,
  clearRuntimeMysqlConnectionString,
  connectMysqlPool,
  enqueueMysqlOps,
  enqueueMysqlStatement,
  flushMysqlQueue,
  getMysqlStatus,
  MYSQL_SCHEMA_DDL,
  MYSQL_SYNC_TABLES,
  readAllTablesFromMysql,
  replaceAllTablesInMysql,
  saveRuntimeMysqlConnectionString,
  testMysqlConnection,
  withMysqlHydrationSuspended,
  type MysqlQueryOp,
  type MysqlStatusSummary,
  type MysqlSyncTableName,
} from './mysqlSync.ts';

export interface DatabaseStats {
  engine: string;
  status: 'connected';
  migratedFromJson: boolean;
  lastUpdatedAt: string;
  mysql?: MysqlStatusSummary;
  tableCounts: {
    users: number;
    customerProfiles: number;
    rightsProfiles: number;
    products: number;
    productPatches: number;
    deletedProducts: number;
    orders: number;
    invoices: number;
    stockAlarms: number;
    paynowTransactions: number;
    syncLogs: number;
    wooProductLinks: number;
    wooOrderLinks: number;
  };
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const LEGACY_JSON_FILE = path.resolve(DATA_DIR, 'store.json');
let databasePathWarningLogged = false;

function isInvalidSqlitePathTarget(raw: string): boolean {
  const lower = raw.toLowerCase();
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(lower)) return true; // URLs like mysql:// or https://
  if (/^\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?$/.test(raw)) return true; // IPv4 (with optional :port)
  if (/^\[?[0-9a-f:]+:[0-9a-f:]+\]?(?::\d+)?$/i.test(raw)) return true; // IPv6
  const hasSeparator = raw.includes('/') || raw.includes('\\');
  const hasSqliteExt = /\.(db|sqlite|sqlite3)$/i.test(raw);
  if (!hasSeparator && !hasSqliteExt) {
    return true; // Bare hostname/token like "localhost" or "db.example.com"
  }
  return false;
}

function resolveDatabasePath(): string {
  const configured = (process.env.DATABASE_PATH || '').trim();
  if (!configured) {
    return path.resolve(DATA_DIR, 'offside.db');
  }
  if (isInvalidSqlitePathTarget(configured)) {
    if (!databasePathWarningLogged) {
      databasePathWarningLogged = true;
      console.warn(
        `[database] Ignoring DATABASE_PATH="${configured}" because it looks like a host/IP/URL instead of a local SQLite file path. Using .data/offside.db (configure MYSQL_HOST/MYSQL_DATABASE/MYSQL_USER/MYSQL_PASSWORD for cPanel MySQL).`
      );
    }
    return path.resolve(DATA_DIR, 'offside.db');
  }
  return path.resolve(configured);
}

let dbInstance: DatabaseSync | null = null;
let transactionDepth = 0;

export function getDefaultCommerceConfig(): StoreCommerceConfig {
  return {
    storeName: 'Offside Apparell',
    currency: 'USD',
    taxRatePercent: 8,
    expressShippingFee: 24,
    standardShippingFee: 12,
    freeShippingThreshold: 150,
    autoDeductStock: true,
    syncStatus: 'synced',
    lastAuditAt: new Date().toISOString(),
    itemsCount: 0,
  };
}

export function getDefaultWooSyncState(): WooSyncState {
  return {
    autoSyncOrders: true,
    lastSyncAt: null,
    lastSyncDirection: null,
    lastError: null,
    productLinks: {},
    orderLinks: {},
  };
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS schema_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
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
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users(LOWER(username));
    CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email));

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

    CREATE TABLE IF NOT EXISTS rights_profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      permissions_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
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
    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
    CREATE INDEX IF NOT EXISTS idx_products_sort ON products(sort_order ASC);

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
    CREATE INDEX IF NOT EXISTS idx_promotions_sort ON promotions(sort_order ASC);

    CREATE TABLE IF NOT EXISTS product_patches (
      product_id TEXT PRIMARY KEY,
      patch_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS deleted_products (
      product_id TEXT PRIMARY KEY,
      deleted_at TEXT NOT NULL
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
    CREATE INDEX IF NOT EXISTS idx_stock_alarms_created ON stock_alarms(created_at_millis DESC);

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
    CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at_millis DESC);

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
    CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON invoices(user_id);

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

    CREATE TABLE IF NOT EXISTS sync_logs (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      timestamp TEXT NOT NULL,
      event TEXT NOT NULL,
      details TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at_millis INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sync_logs_seq ON sync_logs(seq DESC);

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
    CREATE INDEX IF NOT EXISTS idx_paynow_user ON paynow_transactions(user_id);

    CREATE TABLE IF NOT EXISTS integration_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS woo_product_links (
      local_product_id TEXT PRIMARY KEY,
      woo_product_id INTEGER NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS woo_order_links (
      order_number TEXT PRIMARY KEY,
      woo_order_id INTEGER NOT NULL UNIQUE
    );
  `);
}

function ensureDefaultRows(db: DatabaseSync): void {
  const existingCfg = db.prepare('SELECT id FROM commerce_config WHERE id = 1').get();
  if (!existingCfg) {
    const def = getDefaultCommerceConfig();
    saveCommerceConfigInternal(db, def);
  }
  const existingWoo = db
    .prepare("SELECT key FROM integration_settings WHERE key = 'woo_sync'")
    .get();
  if (!existingWoo) {
    db.prepare(
      "INSERT INTO integration_settings (key, value_json, updated_at) VALUES ('woo_sync', ?, ?)"
    ).run(
      JSON.stringify({
        autoSyncOrders: true,
        lastSyncAt: null,
        lastSyncDirection: null,
        lastError: null,
      }),
      new Date().toISOString()
    );
  }
}

interface LegacyJsonShape {
  superuser?: StoredSuperuserRecord | null;
  users?: StoredUserRecord[];
  customRightsProfiles?: RightsProfileDefinition[];
  createdProducts?: Product[];
  productPatches?: Record<string, ProductVariantPatch>;
  deletedProductIds?: string[];
  stockAlarms?: StockAlarm[];
  orders?: PersistedOrderEntry[];
  commerceConfig?: StoreCommerceConfig;
  syncLogs?: SyncLogEntry[];
  paynowTransactions?: PaynowTransactionRecord[];
  wooSync?: Partial<WooSyncState>;
  paynowConfig?: PaynowSavedConfig;
}

function migrateLegacyJsonIfNeeded(db: DatabaseSync): void {
  const metaRow = db
    .prepare("SELECT value FROM schema_meta WHERE key = 'migrated_from_json'")
    .get() as { value?: string } | undefined;
  if (metaRow?.value) {
    return;
  }

  const now = new Date().toISOString();
  if (!fs.existsSync(LEGACY_JSON_FILE)) {
    db.prepare(
      "INSERT OR REPLACE INTO schema_meta (key, value, updated_at) VALUES ('migrated_from_json', 'none', ?)"
    ).run(now);
    return;
  }

  let parsed: LegacyJsonShape | null = null;
  try {
    const raw = fs.readFileSync(LEGACY_JSON_FILE, 'utf8');
    parsed = JSON.parse(raw) as LegacyJsonShape;
  } catch {
    db.prepare(
      "INSERT OR REPLACE INTO schema_meta (key, value, updated_at) VALUES ('migrated_from_json', 'error', ?)"
    ).run(now);
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    if (parsed.superuser) {
      upsertSuperuserInternal(db, parsed.superuser);
    }

    if (Array.isArray(parsed.users)) {
      for (const u of parsed.users) {
        if (u && u.id) upsertUserInternal(db, u);
      }
    }

    if (Array.isArray(parsed.customRightsProfiles)) {
      for (const prof of parsed.customRightsProfiles) {
        if (prof && prof.id) {
          upsertRightsProfileInternal(db, prof);
        }
      }
    }

    if (Array.isArray(parsed.createdProducts)) {
      parsed.createdProducts.forEach((p, idx) => {
        if (!p || !p.id) return;
        const legacy = p as Product & { shopifyId?: string };
        const { shopifyId: _leg, ...rest } = legacy;
        upsertProductInternal(
          db,
          {
            ...rest,
            skuCode: legacy.skuCode || `OFF-SKU-${legacy.id.slice(-5).toUpperCase()}`,
          },
          Date.now() - idx
        );
      });
    }

    if (parsed.productPatches && typeof parsed.productPatches === 'object') {
      for (const [prodId, patch] of Object.entries(parsed.productPatches)) {
        if (prodId && patch) {
          upsertProductPatchInternal(db, prodId, patch);
        }
      }
    }

    if (Array.isArray(parsed.deletedProductIds)) {
      for (const id of parsed.deletedProductIds) {
        if (id) markProductDeletedInternal(db, String(id));
      }
    }

    if (Array.isArray(parsed.stockAlarms)) {
      for (const alarm of parsed.stockAlarms) {
        if (alarm && alarm.id) insertStockAlarmInternal(db, alarm);
      }
    }

    if (Array.isArray(parsed.orders)) {
      for (const entry of parsed.orders) {
        if (!entry?.order?.orderNumber) continue;
        const ord = entry.order as CustomerOrderRecord & { shopifyOrderRef?: string };
        const trk = entry.tracking as ShipmentTrackingRecord & { shopifyOrderRef?: string };
        const legacyRef = ord.shopifyOrderRef || trk?.shopifyOrderRef || `OF-REF-${ord.orderNumber}`;
        const { shopifyOrderRef: _oLeg, ...restOrd } = ord;
        const { shopifyOrderRef: _tLeg, ...restTrk } = trk;
        const rawPay = String(restOrd.paymentMethod || 'card');
        const paymentMethod: CustomerOrderRecord['paymentMethod'] =
          rawPay === 'paynow'
            ? 'paynow'
            : rawPay === 'apple_pay'
            ? 'apple_pay'
            : rawPay === 'offside_vault' || rawPay === 'shopify_pay'
            ? 'offside_vault'
            : 'card';
        upsertOrderEntryInternal(db, {
          order: { ...restOrd, orderRef: restOrd.orderRef || legacyRef, paymentMethod },
          shipping: entry.shipping,
          tracking: { ...restTrk, orderRef: restTrk?.orderRef || legacyRef },
        });
      }
    }

    if (parsed.commerceConfig) {
      saveCommerceConfigInternal(db, {
        ...getDefaultCommerceConfig(),
        ...parsed.commerceConfig,
      });
    }

    if (Array.isArray(parsed.syncLogs)) {
      // Reverse so oldest gets lowest seq and newest gets highest seq
      const chronological = [...parsed.syncLogs].reverse();
      chronological.forEach((log, idx) => {
        if (!log || !log.id) return;
        db.prepare(
          `INSERT OR IGNORE INTO sync_logs (id, timestamp, event, details, status, created_at_millis)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          String(log.id),
          String(log.timestamp || ''),
          String(log.event || 'MIGRATED_EVENT'),
          String(log.details || ''),
          log.status === 'success' || log.status === 'warning' ? log.status : 'info',
          Date.now() + idx
        );
      });
    }

    if (Array.isArray(parsed.paynowTransactions)) {
      for (const tx of parsed.paynowTransactions) {
        if (tx && tx.reference) upsertPaynowTxInternal(db, tx);
      }
    }

    if (parsed.wooSync && typeof parsed.wooSync === 'object') {
      const mergedWoo: WooSyncState = {
        ...getDefaultWooSyncState(),
        ...parsed.wooSync,
        productLinks:
          parsed.wooSync.productLinks && typeof parsed.wooSync.productLinks === 'object'
            ? parsed.wooSync.productLinks
            : {},
        orderLinks:
          parsed.wooSync.orderLinks && typeof parsed.wooSync.orderLinks === 'object'
            ? parsed.wooSync.orderLinks
            : {},
      };
      saveWooSyncSettingsAndLinksInternal(db, mergedWoo);
    }

    if (parsed.paynowConfig && typeof parsed.paynowConfig === 'object') {
      savePaynowConfigInternal(db, {
        integrationId:
          typeof parsed.paynowConfig.integrationId === 'string'
            ? parsed.paynowConfig.integrationId.trim()
            : undefined,
        integrationKey:
          typeof parsed.paynowConfig.integrationKey === 'string'
            ? parsed.paynowConfig.integrationKey.trim()
            : undefined,
      });
    }

    appendSyncLogInternal(db, {
      event: 'SQLITE_DATABASE_INITIALIZED',
      details: 'Migrated existing store data into transactional SQLite database (.data/offside.db).',
      status: 'success',
    });

    db.prepare(
      "INSERT OR REPLACE INTO schema_meta (key, value, updated_at) VALUES ('migrated_from_json', '1', ?)"
    ).run(now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const dbPath = resolveDatabasePath();
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  ensureDefaultRows(db);
  migrateLegacyJsonIfNeeded(db);
  dbInstance = db;
  return dbInstance;
}

export function runInTransaction<T>(fn: () => T): T {
  const db = getDb();
  if (transactionDepth > 0) {
    return fn();
  }
  db.exec('BEGIN IMMEDIATE');
  transactionDepth += 1;
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error
    }
    throw err;
  } finally {
    transactionDepth -= 1;
  }
}

// ================= INTERNAL WRITE HELPERS =================

function upsertSuperuserInternal(db: DatabaseSync, rec: StoredSuperuserRecord): void {
  const activeVal = rec.active ? 1 : 0;
  db.prepare(
    `INSERT OR REPLACE INTO superuser_accounts
     (id, username, email, full_name, role, password_hash, salt, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    rec.id,
    rec.username,
    rec.email,
    rec.fullName,
    rec.role,
    rec.passwordHash,
    rec.salt,
    activeVal,
    rec.createdAt
  );
  enqueueMysqlStatement(
    `REPLACE INTO \`superuser_accounts\`
     (\`id\`, \`username\`, \`email\`, \`full_name\`, \`role\`, \`password_hash\`, \`salt\`, \`active\`, \`created_at\`)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [rec.id, rec.username, rec.email, rec.fullName, rec.role, rec.passwordHash, rec.salt, activeVal, rec.createdAt]
  );
}

function upsertUserInternal(db: DatabaseSync, rec: StoredUserRecord): void {
  const activeVal = rec.active ? 1 : 0;
  const createdByVal = rec.createdBy ?? null;
  const permsJson = JSON.stringify(rec.permissions ?? []);
  const profileNameVal = rec.rightsProfileName ?? null;
  db.prepare(
    `INSERT OR REPLACE INTO users
     (id, username, email, full_name, role, password_hash, salt, active, created_at, created_by, permissions_json, rights_profile_name)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    rec.id,
    rec.username,
    rec.email,
    rec.fullName,
    rec.role,
    rec.passwordHash,
    rec.salt,
    activeVal,
    rec.createdAt,
    createdByVal,
    permsJson,
    profileNameVal
  );
  enqueueMysqlStatement(
    `REPLACE INTO \`users\`
     (\`id\`, \`username\`, \`email\`, \`full_name\`, \`role\`, \`password_hash\`, \`salt\`, \`active\`, \`created_at\`, \`created_by\`, \`permissions_json\`, \`rights_profile_name\`)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      rec.id,
      rec.username,
      rec.email,
      rec.fullName,
      rec.role,
      rec.passwordHash,
      rec.salt,
      activeVal,
      rec.createdAt,
      createdByVal,
      permsJson,
      profileNameVal,
    ]
  );
}

function upsertRightsProfileInternal(db: DatabaseSync, prof: RightsProfileDefinition): void {
  const permsJson = JSON.stringify(prof.permissions ?? []);
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO rights_profiles
     (id, name, description, permissions_json, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(prof.id, prof.name, prof.description, permsJson, createdAt);
  enqueueMysqlStatement(
    `REPLACE INTO \`rights_profiles\`
     (\`id\`, \`name\`, \`description\`, \`permissions_json\`, \`created_at\`)
     VALUES (?, ?, ?, ?, ?)`,
    [prof.id, prof.name, prof.description, permsJson, createdAt]
  );
}

function upsertProductInternal(db: DatabaseSync, p: Product, sortOrder = Date.now()): void {
  const params = [
    p.id,
    p.skuCode,
    p.title,
    p.handle,
    p.tagline,
    p.description,
    Number(p.price),
    typeof p.compareAtPrice === 'number' ? p.compareAtPrice : null,
    p.currency || 'USD',
    p.category,
    p.sizingType ?? null,
    p.discipline || 'All',
    p.image,
    p.detailImage ?? null,
    JSON.stringify(p.sizes ?? ['M']),
    JSON.stringify(p.colors ?? [{ name: 'Pitch Carbon', hex: '#0F1115' }]),
    p.inStock ? 1 : 0,
    Math.max(0, Math.floor(Number(p.inventoryQuantity ?? 0))),
    JSON.stringify(p.stockBySize ?? {}),
    Math.max(0, Math.floor(Number(p.stockFloor ?? 10))),
    Math.max(1, Math.floor(Number(p.stockCeiling ?? 80))),
    Number(p.weightGsm ?? 145),
    JSON.stringify(p.fabricSpecs ?? {}),
    p.athleteFitNotes || '',
    p.featured ? 1 : 0,
    sortOrder,
    new Date().toISOString(),
  ];
  db.prepare(
    `INSERT OR REPLACE INTO products (
      id, sku_code, title, handle, tagline, description, price, compare_at_price,
      currency, category, sizing_type, discipline, image, detail_image,
      sizes_json, colors_json, in_stock, inventory_quantity, stock_by_size_json,
      stock_floor, stock_ceiling, weight_gsm, fabric_specs_json, athlete_fit_notes,
      featured, sort_order, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(...params);
  enqueueMysqlStatement(
    `REPLACE INTO \`products\` (
      \`id\`, \`sku_code\`, \`title\`, \`handle\`, \`tagline\`, \`description\`, \`price\`, \`compare_at_price\`,
      \`currency\`, \`category\`, \`sizing_type\`, \`discipline\`, \`image\`, \`detail_image\`,
      \`sizes_json\`, \`colors_json\`, \`in_stock\`, \`inventory_quantity\`, \`stock_by_size_json\`,
      \`stock_floor\`, \`stock_ceiling\`, \`weight_gsm\`, \`fabric_specs_json\`, \`athlete_fit_notes\`,
      \`featured\`, \`sort_order\`, \`updated_at\`
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params
  );
}

function upsertProductPatchInternal(
  db: DatabaseSync,
  productId: string,
  patch: ProductVariantPatch
): void {
  const patchJson = JSON.stringify(patch);
  const updatedAt = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO product_patches (product_id, patch_json, updated_at)
     VALUES (?, ?, ?)`
  ).run(productId, patchJson, updatedAt);
  enqueueMysqlStatement(
    `REPLACE INTO \`product_patches\` (\`product_id\`, \`patch_json\`, \`updated_at\`) VALUES (?, ?, ?)`,
    [productId, patchJson, updatedAt]
  );
}

function markProductDeletedInternal(db: DatabaseSync, productId: string): void {
  const deletedAt = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO deleted_products (product_id, deleted_at) VALUES (?, ?)`
  ).run(productId, deletedAt);
  enqueueMysqlStatement(
    `REPLACE INTO \`deleted_products\` (\`product_id\`, \`deleted_at\`) VALUES (?, ?)`,
    [productId, deletedAt]
  );
}

function insertStockAlarmInternal(db: DatabaseSync, alarm: StockAlarm): void {
  const params = [
    alarm.id,
    alarm.productId,
    alarm.productTitle,
    alarm.alarmType,
    alarm.triggerScope,
    alarm.size ?? null,
    Math.max(0, Math.floor(Number(alarm.currentQuantity ?? 0))),
    Math.max(0, Math.floor(Number(alarm.threshold ?? 0))),
    alarm.acknowledged ? 1 : 0,
    alarm.recipientEmail,
    alarm.message,
    Number(alarm.createdAtMillis || Date.now()),
  ];
  db.prepare(
    `INSERT OR REPLACE INTO stock_alarms (
      id, product_id, product_title, alarm_type, trigger_scope, size,
      current_quantity, threshold, acknowledged, recipient_email, message, created_at_millis
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(...params);
  // Keep latest 60 alarms
  db.prepare(
    `DELETE FROM stock_alarms WHERE id NOT IN (
      SELECT id FROM stock_alarms ORDER BY created_at_millis DESC LIMIT 60
    )`
  ).run();
  enqueueMysqlOps([
    {
      sql: `REPLACE INTO \`stock_alarms\` (
        \`id\`, \`product_id\`, \`product_title\`, \`alarm_type\`, \`trigger_scope\`, \`size\`,
        \`current_quantity\`, \`threshold\`, \`acknowledged\`, \`recipient_email\`, \`message\`, \`created_at_millis\`
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params,
    },
    {
      sql: `DELETE FROM \`stock_alarms\` WHERE \`id\` NOT IN (
        SELECT \`id\` FROM (SELECT \`id\` FROM \`stock_alarms\` ORDER BY \`created_at_millis\` DESC LIMIT 60) AS keep_alarms
      )`,
    },
  ]);
}

function upsertOrderEntryInternal(db: DatabaseSync, entry: PersistedOrderEntry): void {
  const { order, shipping, tracking } = entry;
  const orderParams = [
    order.orderNumber,
    order.userId,
    order.orderRef,
    order.date,
    JSON.stringify(order.items ?? []),
    order.shippingMethod,
    order.paymentMethod,
    order.discountCode ?? null,
    typeof order.discountPercentage === 'number' ? order.discountPercentage : null,
    Number(order.subtotal ?? 0),
    Number(order.discountAmount ?? 0),
    Number(order.shippingAmount ?? 0),
    Number(order.taxAmount ?? 0),
    Number(order.total ?? 0),
    order.estimatedDelivery,
    order.status,
    order.dispatchCourier ?? null,
    order.trackingNumber ?? null,
    order.dispatchNotes ?? null,
    order.dispatchedAt ?? null,
    typeof order.stockDeducted === 'boolean' ? (order.stockDeducted ? 1 : 0) : null,
    Number(order.createdAtMillis || Date.now()),
  ];
  const shipParams = [
    order.orderNumber,
    shipping.email,
    shipping.firstName,
    shipping.lastName,
    shipping.athleteId ?? null,
    shipping.clubOrTeam ?? null,
    shipping.address,
    shipping.apartment ?? null,
    shipping.city,
    shipping.postalCode || '00000',
    shipping.country || 'Zimbabwe',
    shipping.phone,
  ];
  const trackParams = [
    order.orderNumber,
    tracking.orderRef || order.orderRef,
    tracking.currentStatus,
    tracking.courier,
    tracking.trackingNumber,
    tracking.orderDate,
    tracking.estimatedDelivery,
    tracking.athleteName,
    tracking.athleteId ?? null,
    tracking.destination,
    JSON.stringify(tracking.items ?? []),
    JSON.stringify(tracking.checkpoints ?? []),
  ];

  db.prepare(
    `INSERT OR REPLACE INTO orders (
      order_number, user_id, order_ref, order_date, items_json, shipping_method,
      payment_method, discount_code, discount_percentage, subtotal, discount_amount,
      shipping_amount, tax_amount, total, estimated_delivery, status,
      dispatch_courier, tracking_number, dispatch_notes, dispatched_at,
      stock_deducted, created_at_millis
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(...orderParams);

  db.prepare(
    `INSERT OR REPLACE INTO order_shipping (
      order_number, email, first_name, last_name, athlete_id, club_or_team,
      address, apartment, city, postal_code, country, phone
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(...shipParams);

  db.prepare(
    `INSERT OR REPLACE INTO order_tracking (
      order_number, order_ref, current_status, courier, tracking_number,
      order_date, estimated_delivery, athlete_name, athlete_id, destination,
      items_json, checkpoints_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(...trackParams);

  enqueueMysqlOps([
    {
      sql: `REPLACE INTO \`orders\` (
        \`order_number\`, \`user_id\`, \`order_ref\`, \`order_date\`, \`items_json\`, \`shipping_method\`,
        \`payment_method\`, \`discount_code\`, \`discount_percentage\`, \`subtotal\`, \`discount_amount\`,
        \`shipping_amount\`, \`tax_amount\`, \`total\`, \`estimated_delivery\`, \`status\`,
        \`dispatch_courier\`, \`tracking_number\`, \`dispatch_notes\`, \`dispatched_at\`,
        \`stock_deducted\`, \`created_at_millis\`
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: orderParams,
    },
    {
      sql: `REPLACE INTO \`order_shipping\` (
        \`order_number\`, \`email\`, \`first_name\`, \`last_name\`, \`athlete_id\`, \`club_or_team\`,
        \`address\`, \`apartment\`, \`city\`, \`postal_code\`, \`country\`, \`phone\`
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: shipParams,
    },
    {
      sql: `REPLACE INTO \`order_tracking\` (
        \`order_number\`, \`order_ref\`, \`current_status\`, \`courier\`, \`tracking_number\`,
        \`order_date\`, \`estimated_delivery\`, \`athlete_name\`, \`athlete_id\`, \`destination\`,
        \`items_json\`, \`checkpoints_json\`
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: trackParams,
    },
  ]);
}

function saveCommerceConfigInternal(db: DatabaseSync, cfg: StoreCommerceConfig): void {
  const params = [
    cfg.storeName,
    cfg.currency,
    Number(cfg.taxRatePercent),
    Number(cfg.expressShippingFee),
    Number(cfg.standardShippingFee),
    Number(cfg.freeShippingThreshold),
    cfg.autoDeductStock ? 1 : 0,
    cfg.syncStatus || 'synced',
    cfg.lastAuditAt ?? null,
    Math.max(0, Math.floor(Number(cfg.itemsCount ?? 0))),
  ];
  db.prepare(
    `INSERT OR REPLACE INTO commerce_config (
      id, store_name, currency, tax_rate_percent, express_shipping_fee,
      standard_shipping_fee, free_shipping_threshold, auto_deduct_stock,
      sync_status, last_audit_at, items_count
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(...params);
  enqueueMysqlStatement(
    `REPLACE INTO \`commerce_config\` (
      \`id\`, \`store_name\`, \`currency\`, \`tax_rate_percent\`, \`express_shipping_fee\`,
      \`standard_shipping_fee\`, \`free_shipping_threshold\`, \`auto_deduct_stock\`,
      \`sync_status\`, \`last_audit_at\`, \`items_count\`
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params
  );
}

function appendSyncLogInternal(
  db: DatabaseSync,
  log: Omit<SyncLogEntry, 'id' | 'timestamp'> & { id?: string; timestamp?: string }
): void {
  const id = log.id || `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const timestamp =
    log.timestamp ||
    new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  const createdAtMillis = Date.now();
  const eventVal = log.event.slice(0, 120);
  const detailsVal = log.details.slice(0, 500);
  db.prepare(
    `INSERT OR IGNORE INTO sync_logs (id, timestamp, event, details, status, created_at_millis)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, timestamp, eventVal, detailsVal, log.status, createdAtMillis);
  // Keep latest 100 audit log entries
  db.prepare(
    `DELETE FROM sync_logs WHERE seq NOT IN (
      SELECT seq FROM sync_logs ORDER BY seq DESC LIMIT 100
    )`
  ).run();
  enqueueMysqlOps([
    {
      sql: `INSERT IGNORE INTO \`sync_logs\` (\`id\`, \`timestamp\`, \`event\`, \`details\`, \`status\`, \`created_at_millis\`) VALUES (?, ?, ?, ?, ?, ?)`,
      params: [id, timestamp, eventVal, detailsVal, log.status, createdAtMillis],
    },
    {
      sql: `DELETE FROM \`sync_logs\` WHERE \`seq\` NOT IN (
        SELECT \`seq\` FROM (SELECT \`seq\` FROM \`sync_logs\` ORDER BY \`seq\` DESC LIMIT 100) AS keep_logs
      )`,
    },
  ]);
}

function upsertPaynowTxInternal(db: DatabaseSync, tx: PaynowTransactionRecord): void {
  const params = [
    tx.reference,
    tx.userId,
    tx.email,
    tx.mode,
    tx.phone ?? null,
    Number(tx.amount),
    tx.currency || 'USD',
    tx.pollUrl,
    tx.redirectUrl ?? null,
    tx.instructions ?? null,
    tx.status,
    tx.paid ? 1 : 0,
    tx.paynowReference ?? null,
    tx.consumed ? 1 : 0,
    tx.orderNumber ?? null,
    Number(tx.createdAtMillis || Date.now()),
    Number(tx.updatedAtMillis || Date.now()),
  ];
  db.prepare(
    `INSERT OR REPLACE INTO paynow_transactions (
      reference, user_id, email, mode, phone, amount, currency, poll_url,
      redirect_url, instructions, status, paid, paynow_reference, consumed,
      order_number, created_at_millis, updated_at_millis
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(...params);
  enqueueMysqlStatement(
    `REPLACE INTO \`paynow_transactions\` (
      \`reference\`, \`user_id\`, \`email\`, \`mode\`, \`phone\`, \`amount\`, \`currency\`, \`poll_url\`,
      \`redirect_url\`, \`instructions\`, \`status\`, \`paid\`, \`paynow_reference\`, \`consumed\`,
      \`order_number\`, \`created_at_millis\`, \`updated_at_millis\`
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params
  );
}

function saveWooSyncSettingsAndLinksInternal(db: DatabaseSync, state: WooSyncState): void {
  const { productLinks, orderLinks, ...settingsOnly } = state;
  const settingsJson = JSON.stringify(settingsOnly);
  const updatedAt = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO integration_settings (key, value_json, updated_at)
     VALUES ('woo_sync', ?, ?)`
  ).run(settingsJson, updatedAt);

  const mysqlOps: MysqlQueryOp[] = [
    {
      sql: `REPLACE INTO \`integration_settings\` (\`key\`, \`value_json\`, \`updated_at\`) VALUES ('woo_sync', ?, ?)`,
      params: [settingsJson, updatedAt],
    },
    { sql: 'DELETE FROM `woo_product_links`' },
  ];

  db.prepare('DELETE FROM woo_product_links').run();
  const insertProdLink = db.prepare(
    'INSERT OR REPLACE INTO woo_product_links (local_product_id, woo_product_id) VALUES (?, ?)'
  );
  for (const [localId, wooId] of Object.entries(productLinks || {})) {
    if (localId && typeof wooId === 'number') {
      insertProdLink.run(localId, wooId);
      mysqlOps.push({
        sql: 'REPLACE INTO `woo_product_links` (`local_product_id`, `woo_product_id`) VALUES (?, ?)',
        params: [localId, wooId],
      });
    }
  }

  mysqlOps.push({ sql: 'DELETE FROM `woo_order_links`' });
  db.prepare('DELETE FROM woo_order_links').run();
  const insertOrdLink = db.prepare(
    'INSERT OR REPLACE INTO woo_order_links (order_number, woo_order_id) VALUES (?, ?)'
  );
  for (const [ordNum, wooOrdId] of Object.entries(orderLinks || {})) {
    if (ordNum && typeof wooOrdId === 'number') {
      insertOrdLink.run(ordNum, wooOrdId);
      mysqlOps.push({
        sql: 'REPLACE INTO `woo_order_links` (`order_number`, `woo_order_id`) VALUES (?, ?)',
        params: [ordNum, wooOrdId],
      });
    }
  }

  enqueueMysqlOps(mysqlOps);
}

function savePaynowConfigInternal(db: DatabaseSync, cfg: PaynowSavedConfig): void {
  const valueJson = JSON.stringify(cfg);
  const updatedAt = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO integration_settings (key, value_json, updated_at)
     VALUES ('paynow_config', ?, ?)`
  ).run(valueJson, updatedAt);
  enqueueMysqlStatement(
    `REPLACE INTO \`integration_settings\` (\`key\`, \`value_json\`, \`updated_at\`) VALUES ('paynow_config', ?, ?)`,
    [valueJson, updatedAt]
  );
}

// ================= ROW MAPPERS =================

function mapSuperuserRow(row: Record<string, unknown>): StoredSuperuserRecord {
  return {
    id: String(row.id),
    username: String(row.username),
    email: String(row.email),
    fullName: String(row.full_name),
    role: 'superuser',
    passwordHash: String(row.password_hash),
    salt: String(row.salt),
    active: Number(row.active) === 1,
    createdAt: String(row.created_at),
  };
}

function mapUserRow(row: Record<string, unknown>): StoredUserRecord {
  return {
    id: String(row.id),
    username: String(row.username),
    email: String(row.email),
    fullName: String(row.full_name),
    role: row.role === 'staff' ? 'staff' : 'customer',
    passwordHash: String(row.password_hash),
    salt: String(row.salt),
    active: Number(row.active) === 1,
    createdAt: String(row.created_at),
    createdBy: row.created_by ? String(row.created_by) : undefined,
    permissions: safeJsonParse(row.permissions_json, []),
    rightsProfileName: row.rights_profile_name ? String(row.rights_profile_name) : undefined,
  };
}

function mapProductRow(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    skuCode: String(row.sku_code),
    title: String(row.title),
    handle: String(row.handle),
    tagline: String(row.tagline),
    description: String(row.description),
    price: Number(row.price),
    compareAtPrice: row.compare_at_price !== null ? Number(row.compare_at_price) : undefined,
    currency: String(row.currency || 'USD'),
    category: String(row.category),
    sizingType: row.sizing_type ? (String(row.sizing_type) as Product['sizingType']) : undefined,
    discipline: String(row.discipline || 'All') as Product['discipline'],
    image: String(row.image),
    detailImage: row.detail_image ? String(row.detail_image) : undefined,
    sizes: safeJsonParse(row.sizes_json, ['M']),
    colors: safeJsonParse(row.colors_json, [{ name: 'Pitch Carbon', hex: '#0F1115' }]),
    inStock: Number(row.in_stock) === 1,
    inventoryQuantity: Number(row.inventory_quantity ?? 0),
    stockBySize: safeJsonParse(row.stock_by_size_json, {}),
    stockFloor: Number(row.stock_floor ?? 10),
    stockCeiling: Number(row.stock_ceiling ?? 80),
    weightGsm: Number(row.weight_gsm ?? 145),
    fabricSpecs: safeJsonParse(row.fabric_specs_json, {
      composition: 'Performance Knit',
      treatment: 'Moisture-Wicking',
      seamType: 'Reinforced Seam',
      breathabilityRating: 'High',
    }),
    athleteFitNotes: String(row.athlete_fit_notes || ''),
    featured: Number(row.featured) === 1,
  };
}

function mapStockAlarmRow(row: Record<string, unknown>): StockAlarm {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    productTitle: String(row.product_title),
    alarmType: String(row.alarm_type) as StockAlarm['alarmType'],
    triggerScope: row.trigger_scope === 'size' ? 'size' : 'total',
    size: row.size ? String(row.size) : undefined,
    currentQuantity: Number(row.current_quantity ?? 0),
    threshold: Number(row.threshold ?? 0),
    acknowledged: Number(row.acknowledged) === 1,
    recipientEmail: String(row.recipient_email),
    message: String(row.message),
    createdAtMillis: Number(row.created_at_millis ?? 0),
  };
}

function mapOrderRow(row: Record<string, unknown>): CustomerOrderRecord {
  return {
    orderNumber: String(row.order_number),
    userId: String(row.user_id),
    orderRef: String(row.order_ref),
    date: String(row.order_date),
    items: safeJsonParse(row.items_json, []),
    shippingMethod: row.shipping_method === 'standard' ? 'standard' : 'express',
    paymentMethod: String(row.payment_method) as CustomerOrderRecord['paymentMethod'],
    discountCode: row.discount_code ? String(row.discount_code) : undefined,
    discountPercentage:
      row.discount_percentage !== null ? Number(row.discount_percentage) : undefined,
    subtotal: Number(row.subtotal ?? 0),
    discountAmount: Number(row.discount_amount ?? 0),
    shippingAmount: Number(row.shipping_amount ?? 0),
    taxAmount: Number(row.tax_amount ?? 0),
    total: Number(row.total ?? 0),
    estimatedDelivery: String(row.estimated_delivery),
    status: String(row.status) as CustomerOrderRecord['status'],
    dispatchCourier: row.dispatch_courier ? String(row.dispatch_courier) : undefined,
    trackingNumber: row.tracking_number ? String(row.tracking_number) : undefined,
    dispatchNotes: row.dispatch_notes ? String(row.dispatch_notes) : undefined,
    dispatchedAt: row.dispatched_at ? String(row.dispatched_at) : undefined,
    stockDeducted: row.stock_deducted !== null ? Number(row.stock_deducted) === 1 : undefined,
    createdAtMillis: Number(row.created_at_millis ?? 0),
    source: 'server',
  };
}

function mapShippingRow(row: Record<string, unknown>): OrderPrivateShippingInfo {
  return {
    email: String(row.email),
    firstName: String(row.first_name),
    lastName: String(row.last_name),
    athleteId: row.athlete_id ? String(row.athlete_id) : undefined,
    clubOrTeam: row.club_or_team ? String(row.club_or_team) : undefined,
    address: String(row.address),
    apartment: row.apartment ? String(row.apartment) : undefined,
    city: String(row.city),
    postalCode: String(row.postal_code || '00000'),
    country: String(row.country || 'Zimbabwe'),
    phone: String(row.phone),
  };
}

function mapTrackingRow(row: Record<string, unknown>): ShipmentTrackingRecord {
  return {
    orderNumber: String(row.order_number),
    orderRef: String(row.order_ref),
    currentStatus: String(row.current_status) as ShipmentTrackingRecord['currentStatus'],
    courier: String(row.courier),
    trackingNumber: String(row.tracking_number),
    orderDate: String(row.order_date),
    estimatedDelivery: String(row.estimated_delivery),
    athleteName: String(row.athlete_name),
    athleteId: row.athlete_id ? String(row.athlete_id) : '',
    destination: String(row.destination),
    items: safeJsonParse(row.items_json, []),
    checkpoints: safeJsonParse(row.checkpoints_json, []),
  };
}

function mapPaynowTxRow(row: Record<string, unknown>): PaynowTransactionRecord {
  return {
    reference: String(row.reference),
    userId: String(row.user_id),
    email: String(row.email),
    mode: String(row.mode) as PaynowTransactionRecord['mode'],
    phone: row.phone ? String(row.phone) : undefined,
    amount: Number(row.amount),
    currency: String(row.currency || 'USD'),
    pollUrl: String(row.poll_url),
    redirectUrl: row.redirect_url ? String(row.redirect_url) : undefined,
    instructions: row.instructions ? String(row.instructions) : undefined,
    status: String(row.status),
    paid: Number(row.paid) === 1,
    paynowReference: row.paynow_reference ? String(row.paynow_reference) : undefined,
    consumed: Number(row.consumed) === 1,
    orderNumber: row.order_number ? String(row.order_number) : undefined,
    createdAtMillis: Number(row.created_at_millis),
    updatedAtMillis: Number(row.updated_at_millis),
  };
}

// ================= PUBLIC DAO OPERATIONS =================

export function dbGetSuperuser(): StoredSuperuserRecord | null {
  const row = getDb().prepare('SELECT * FROM superuser_accounts LIMIT 1').get() as
    | Record<string, unknown>
    | undefined;
  return row ? mapSuperuserRow(row) : null;
}

export function dbSaveSuperuser(rec: StoredSuperuserRecord): void {
  upsertSuperuserInternal(getDb(), rec);
}

export function dbGetUserById(id: string): StoredUserRecord | null {
  const row = getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapUserRow(row) : null;
}

export function dbFindUserByIdentifier(identifier: string): StoredUserRecord | null {
  const clean = identifier.trim().toLowerCase();
  const row = getDb()
    .prepare('SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? LIMIT 1')
    .get(clean, clean) as Record<string, unknown> | undefined;
  return row ? mapUserRow(row) : null;
}

export function dbHasUsernameOrEmail(username: string, email: string): boolean {
  const uClean = username.trim().toLowerCase();
  const eClean = email.trim().toLowerCase();
  const superMatch = getDb()
    .prepare('SELECT id FROM superuser_accounts WHERE LOWER(username) = ? OR LOWER(email) = ? LIMIT 1')
    .get(uClean, eClean);
  if (superMatch) return true;
  const userMatch = getDb()
    .prepare('SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? LIMIT 1')
    .get(uClean, eClean);
  return Boolean(userMatch);
}

export function dbSaveUser(user: StoredUserRecord): void {
  upsertUserInternal(getDb(), user);
}

export function dbDeleteStaffUser(id: string): boolean {
  const res = getDb().prepare("DELETE FROM users WHERE id = ? AND role = 'staff'").run(id);
  if (res.changes > 0) {
    enqueueMysqlStatement("DELETE FROM `users` WHERE `id` = ? AND `role` = 'staff'", [id]);
  }
  return res.changes > 0;
}

export function dbListStaffUsers(): StoredUserRecord[] {
  const rows = getDb()
    .prepare("SELECT * FROM users WHERE role = 'staff' ORDER BY created_at DESC")
    .all() as Record<string, unknown>[];
  return rows.map(mapUserRow);
}

export function dbListAllUserRecords(): StoredUserRecord[] {
  const rows = getDb()
    .prepare('SELECT * FROM users ORDER BY created_at ASC')
    .all() as Record<string, unknown>[];
  return rows.map(mapUserRow);
}

export interface RegisteredUserSummaryRow {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: 'superuser' | 'staff' | 'customer';
  active: boolean;
  createdAt: string;
  rightsProfileName?: string;
  orderCount: number;
}

export function dbListAllUsers(): RegisteredUserSummaryRow[] {
  const db = getDb();
  const orderCountRows = db
    .prepare('SELECT user_id, COUNT(*) AS cnt FROM orders GROUP BY user_id')
    .all() as Array<{ user_id: string; cnt: number }>;
  const orderCountMap = new Map<string, number>();
  for (const r of orderCountRows) {
    orderCountMap.set(String(r.user_id), Number(r.cnt) || 0);
  }

  const superRows = db
    .prepare(
      'SELECT id, username, email, full_name, role, active, created_at FROM superuser_accounts ORDER BY created_at DESC'
    )
    .all() as Array<Record<string, unknown>>;

  const userRows = db
    .prepare(
      'SELECT id, username, email, full_name, role, active, created_at, rights_profile_name FROM users ORDER BY created_at DESC'
    )
    .all() as Array<Record<string, unknown>>;

  const combined: RegisteredUserSummaryRow[] = [
    ...superRows.map((row) => ({
      id: String(row.id),
      username: String(row.username),
      email: String(row.email),
      fullName: String(row.full_name),
      role: 'superuser' as const,
      active: Number(row.active) === 1,
      createdAt: String(row.created_at),
      orderCount: orderCountMap.get(String(row.id)) ?? 0,
    })),
    ...userRows.map((row) => ({
      id: String(row.id),
      username: String(row.username),
      email: String(row.email),
      fullName: String(row.full_name),
      role: (row.role === 'staff' ? 'staff' : 'customer') as 'staff' | 'customer',
      active: Number(row.active) === 1,
      createdAt: String(row.created_at),
      rightsProfileName: row.rights_profile_name ? String(row.rights_profile_name) : undefined,
      orderCount: orderCountMap.get(String(row.id)) ?? 0,
    })),
  ];

  combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return combined;
}

export function dbListCustomRightsProfiles(): RightsProfileDefinition[] {
  const rows = getDb()
    .prepare('SELECT * FROM rights_profiles ORDER BY created_at ASC')
    .all() as Record<string, unknown>[];
  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    description: String(row.description),
    permissions: safeJsonParse(row.permissions_json, []),
    builtIn: false,
  }));
}

export function dbSaveCustomRightsProfile(prof: RightsProfileDefinition): void {
  upsertRightsProfileInternal(getDb(), prof);
}

export function dbDeleteCustomRightsProfile(id: string): RightsProfileDefinition | null {
  const row = getDb().prepare('SELECT * FROM rights_profiles WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  getDb().prepare('DELETE FROM rights_profiles WHERE id = ?').run(id);
  enqueueMysqlStatement('DELETE FROM `rights_profiles` WHERE `id` = ?', [id]);
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description),
    permissions: safeJsonParse(row.permissions_json, []),
    builtIn: false,
  };
}

// Customer saved delivery profiles
export function dbGetCustomerProfile(userId: string): CustomerProfileData | null {
  const row = getDb()
    .prepare('SELECT * FROM customer_profiles WHERE user_id = ?')
    .get(userId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    email: String(row.email),
    firstName: String(row.first_name),
    lastName: String(row.last_name),
    phone: String(row.phone),
    clubOrTeam: row.club_or_team ? String(row.club_or_team) : undefined,
    address: String(row.address),
    apartment: row.apartment ? String(row.apartment) : undefined,
    city: String(row.city),
    country: String(row.country || 'Zimbabwe'),
    updatedAt: String(row.updated_at),
  };
}

export function dbSaveCustomerProfile(userId: string, profile: CustomerProfileData): CustomerProfileData {
  const updatedAt = new Date().toISOString();
  const params = [
    userId,
    profile.email.slice(0, 160),
    profile.firstName.slice(0, 80),
    profile.lastName.slice(0, 80),
    profile.phone.slice(0, 32),
    profile.clubOrTeam ? profile.clubOrTeam.slice(0, 120) : null,
    profile.address.slice(0, 200),
    profile.apartment ? profile.apartment.slice(0, 100) : null,
    profile.city.slice(0, 80),
    (profile.country || 'Zimbabwe').slice(0, 80),
    updatedAt,
  ];
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO customer_profiles (
        user_id, email, first_name, last_name, phone, club_or_team,
        address, apartment, city, country, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(...params);
  enqueueMysqlStatement(
    `REPLACE INTO \`customer_profiles\` (
      \`user_id\`, \`email\`, \`first_name\`, \`last_name\`, \`phone\`, \`club_or_team\`,
      \`address\`, \`apartment\`, \`city\`, \`country\`, \`updated_at\`
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params
  );
  return { ...profile, country: profile.country || 'Zimbabwe', updatedAt };
}

// Products, Patches & Deletions
export function dbListCreatedProducts(): Product[] {
  const rows = getDb()
    .prepare('SELECT * FROM products ORDER BY sort_order DESC')
    .all() as Record<string, unknown>[];
  return rows.map(mapProductRow);
}

export function dbGetCreatedProductById(id: string): Product | null {
  const row = getDb().prepare('SELECT * FROM products WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapProductRow(row) : null;
}

export function dbSaveCreatedProduct(product: Product, prepend = true): void {
  const db = getDb();
  const existing = db.prepare('SELECT sort_order FROM products WHERE id = ?').get(product.id) as
    | { sort_order?: number }
    | undefined;
  let sortOrder: number;
  if (typeof existing?.sort_order === 'number') {
    sortOrder = existing.sort_order;
  } else if (prepend) {
    const maxRow = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM products').get() as {
      max_sort?: number;
    };
    sortOrder = Number(maxRow?.max_sort ?? 0) + 1;
  } else {
    sortOrder = Date.now();
  }
  upsertProductInternal(db, product, sortOrder);
}

export function dbDeleteCreatedProduct(productId: string): void {
  getDb().prepare('DELETE FROM products WHERE id = ?').run(productId);
  enqueueMysqlStatement('DELETE FROM `products` WHERE `id` = ?', [productId]);
}

export function dbGetProductPatches(): Record<string, ProductVariantPatch> {
  const rows = getDb()
    .prepare('SELECT product_id, patch_json FROM product_patches')
    .all() as Record<string, unknown>[];
  const result: Record<string, ProductVariantPatch> = {};
  for (const r of rows) {
    result[String(r.product_id)] = safeJsonParse(r.patch_json, {});
  }
  return result;
}

export function dbGetProductPatch(productId: string): ProductVariantPatch | null {
  const row = getDb()
    .prepare('SELECT patch_json FROM product_patches WHERE product_id = ?')
    .get(productId) as { patch_json?: string } | undefined;
  return row?.patch_json ? safeJsonParse(row.patch_json, null) : null;
}

export function dbSaveProductPatch(productId: string, patch: ProductVariantPatch): void {
  upsertProductPatchInternal(getDb(), productId, patch);
}

export function dbDeleteProductPatch(productId: string): void {
  getDb().prepare('DELETE FROM product_patches WHERE product_id = ?').run(productId);
  enqueueMysqlStatement('DELETE FROM `product_patches` WHERE `product_id` = ?', [productId]);
}

export function dbListDeletedProductIds(): string[] {
  const rows = getDb().prepare('SELECT product_id FROM deleted_products').all() as {
    product_id: string;
  }[];
  return rows.map((r) => String(r.product_id));
}

export function dbMarkProductDeleted(productId: string): void {
  markProductDeletedInternal(getDb(), productId);
}

export function dbUnmarkProductDeleted(productId: string): void {
  getDb().prepare('DELETE FROM deleted_products WHERE product_id = ?').run(productId);
  enqueueMysqlStatement('DELETE FROM `deleted_products` WHERE `product_id` = ?', [productId]);
}

// Stock Alarms
export function dbListStockAlarms(): StockAlarm[] {
  const rows = getDb()
    .prepare('SELECT * FROM stock_alarms ORDER BY created_at_millis DESC')
    .all() as Record<string, unknown>[];
  return rows.map(mapStockAlarmRow);
}

export function dbInsertStockAlarm(alarm: StockAlarm): void {
  insertStockAlarmInternal(getDb(), alarm);
}

export function dbAcknowledgeStockAlarm(alarmId: string): void {
  getDb().prepare('UPDATE stock_alarms SET acknowledged = 1 WHERE id = ?').run(alarmId);
  enqueueMysqlStatement('UPDATE `stock_alarms` SET `acknowledged` = 1 WHERE `id` = ?', [alarmId]);
}

export function dbDeleteStockAlarm(alarmId: string): void {
  getDb().prepare('DELETE FROM stock_alarms WHERE id = ?').run(alarmId);
  enqueueMysqlStatement('DELETE FROM `stock_alarms` WHERE `id` = ?', [alarmId]);
}

// Orders, Shipping & Tracking
export function dbSaveOrderEntry(entry: PersistedOrderEntry): void {
  upsertOrderEntryInternal(getDb(), entry);
}

export function dbListOrders(): CustomerOrderRecord[] {
  const rows = getDb()
    .prepare('SELECT * FROM orders ORDER BY created_at_millis DESC')
    .all() as Record<string, unknown>[];
  return rows.map(mapOrderRow);
}

export function dbListOrdersForUser(userId: string): CustomerOrderRecord[] {
  const rows = getDb()
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at_millis DESC')
    .all(userId) as Record<string, unknown>[];
  return rows.map(mapOrderRow);
}

export function dbGetOrderEntry(orderNumber: string): PersistedOrderEntry | null {
  const clean = orderNumber.trim().toUpperCase();
  const db = getDb();
  const orderRow = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(clean) as
    | Record<string, unknown>
    | undefined;
  if (!orderRow) return null;

  const shipRow = db.prepare('SELECT * FROM order_shipping WHERE order_number = ?').get(clean) as
    | Record<string, unknown>
    | undefined;
  const trackRow = db.prepare('SELECT * FROM order_tracking WHERE order_number = ?').get(clean) as
    | Record<string, unknown>
    | undefined;

  if (!shipRow || !trackRow) return null;
  return {
    order: mapOrderRow(orderRow),
    shipping: mapShippingRow(shipRow),
    tracking: mapTrackingRow(trackRow),
  };
}

function mapInvoiceRow(row: Record<string, unknown>): SalesInvoiceRecord {
  const currency: SalesInvoiceRecord['currency'] =
    row.currency === 'EUR' || row.currency === 'GBP' ? row.currency : 'USD';
  const paymentStatus: SalesInvoiceRecord['paymentStatus'] =
    row.payment_status === 'PENDING' || row.payment_status === 'REFUNDED'
      ? row.payment_status
      : 'PAID';
  return {
    invoiceNumber: String(row.invoice_number),
    orderNumber: String(row.order_number),
    userId: String(row.user_id),
    orderRef: String(row.order_ref),
    issueDate: String(row.issue_date),
    storeName: String(row.store_name),
    currency,
    customerName: String(row.customer_name),
    destination: String(row.destination),
    items: safeJsonParse(row.items_json, []),
    shippingMethod: row.shipping_method === 'standard' ? 'standard' : 'express',
    paymentMethod: String(row.payment_method) as SalesInvoiceRecord['paymentMethod'],
    discountCode: row.discount_code ? String(row.discount_code) : undefined,
    discountPercentage:
      row.discount_percentage !== null ? Number(row.discount_percentage) : undefined,
    taxRatePercent: row.tax_rate_percent !== null ? Number(row.tax_rate_percent) : undefined,
    subtotal: Number(row.subtotal ?? 0),
    discountAmount: Number(row.discount_amount ?? 0),
    shippingAmount: Number(row.shipping_amount ?? 0),
    taxAmount: Number(row.tax_amount ?? 0),
    total: Number(row.total ?? 0),
    estimatedDelivery: String(row.estimated_delivery),
    paymentStatus,
    orderStatus: String(row.order_status) as SalesInvoiceRecord['orderStatus'],
    dispatchCourier: row.dispatch_courier ? String(row.dispatch_courier) : undefined,
    trackingNumber: row.tracking_number ? String(row.tracking_number) : undefined,
    createdAtMillis: Number(row.created_at_millis ?? 0),
    updatedAtMillis: Number(row.updated_at_millis ?? 0),
  };
}

export function dbSaveInvoice(invoice: SalesInvoiceRecord): void {
  const params = [
    invoice.invoiceNumber,
    invoice.orderNumber,
    invoice.userId,
    invoice.orderRef,
    invoice.issueDate,
    invoice.storeName,
    invoice.currency,
    invoice.customerName,
    invoice.destination,
    JSON.stringify(invoice.items),
    invoice.shippingMethod,
    invoice.paymentMethod,
    invoice.discountCode ?? null,
    invoice.discountPercentage ?? null,
    invoice.taxRatePercent ?? null,
    invoice.subtotal,
    invoice.discountAmount,
    invoice.shippingAmount,
    invoice.taxAmount,
    invoice.total,
    invoice.estimatedDelivery,
    invoice.paymentStatus,
    invoice.orderStatus,
    invoice.dispatchCourier ?? null,
    invoice.trackingNumber ?? null,
    invoice.createdAtMillis,
    invoice.updatedAtMillis,
  ];
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO invoices (
        invoice_number, order_number, user_id, order_ref, issue_date,
        store_name, currency, customer_name, destination, items_json,
        shipping_method, payment_method, discount_code, discount_percentage,
        tax_rate_percent, subtotal, discount_amount, shipping_amount,
        tax_amount, total, estimated_delivery, payment_status, order_status,
        dispatch_courier, tracking_number, created_at_millis, updated_at_millis
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(...params);
  enqueueMysqlStatement(
    `REPLACE INTO \`invoices\` (
      \`invoice_number\`, \`order_number\`, \`user_id\`, \`order_ref\`, \`issue_date\`,
      \`store_name\`, \`currency\`, \`customer_name\`, \`destination\`, \`items_json\`,
      \`shipping_method\`, \`payment_method\`, \`discount_code\`, \`discount_percentage\`,
      \`tax_rate_percent\`, \`subtotal\`, \`discount_amount\`, \`shipping_amount\`,
      \`tax_amount\`, \`total\`, \`estimated_delivery\`, \`payment_status\`, \`order_status\`,
      \`dispatch_courier\`, \`tracking_number\`, \`created_at_millis\`, \`updated_at_millis\`
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params
  );
}

export function dbGetInvoiceByOrderNumber(orderNumber: string): SalesInvoiceRecord | null {
  const clean = orderNumber.trim().toUpperCase();
  const row = getDb()
    .prepare('SELECT * FROM invoices WHERE order_number = ? OR invoice_number = ? LIMIT 1')
    .get(clean, clean) as Record<string, unknown> | undefined;
  return row ? mapInvoiceRow(row) : null;
}

export function dbUpdateInvoiceStatus(params: {
  orderNumber: string;
  orderStatus: SalesInvoiceRecord['orderStatus'];
  dispatchCourier?: string;
  trackingNumber?: string;
}): void {
  const clean = params.orderNumber.trim().toUpperCase();
  const now = Date.now();
  getDb()
    .prepare(
      `UPDATE invoices
       SET order_status = ?, dispatch_courier = ?, tracking_number = ?, updated_at_millis = ?
       WHERE order_number = ?`
    )
    .run(
      params.orderStatus,
      params.dispatchCourier ?? null,
      params.trackingNumber ?? null,
      now,
      clean
    );
  enqueueMysqlStatement(
    'UPDATE `invoices` SET `order_status` = ?, `dispatch_courier` = ?, `tracking_number` = ?, `updated_at_millis` = ? WHERE `order_number` = ?',
    [
      params.orderStatus,
      params.dispatchCourier ?? null,
      params.trackingNumber ?? null,
      now,
      clean,
    ]
  );
}

// Commerce Config & Sync Logs
export function dbGetCommerceConfig(): StoreCommerceConfig {
  const row = getDb().prepare('SELECT * FROM commerce_config WHERE id = 1').get() as
    | Record<string, unknown>
    | undefined;
  if (!row) return getDefaultCommerceConfig();
  return {
    storeName: String(row.store_name),
    currency:
      row.currency === 'EUR' || row.currency === 'GBP' ? row.currency : 'USD',
    taxRatePercent: Number(row.tax_rate_percent ?? 8),
    expressShippingFee: Number(row.express_shipping_fee ?? 24),
    standardShippingFee: Number(row.standard_shipping_fee ?? 12),
    freeShippingThreshold: Number(row.free_shipping_threshold ?? 150),
    autoDeductStock: Number(row.auto_deduct_stock) === 1,
    syncStatus:
      row.sync_status === 'idle' || row.sync_status === 'syncing' || row.sync_status === 'error'
        ? row.sync_status
        : 'synced',
    lastAuditAt: row.last_audit_at ? String(row.last_audit_at) : null,
    itemsCount: Number(row.items_count ?? 6),
  };
}

export function dbSaveCommerceConfig(cfg: StoreCommerceConfig): void {
  saveCommerceConfigInternal(getDb(), cfg);
}

export function dbListSyncLogs(limitCount = 40): SyncLogEntry[] {
  const rows = getDb()
    .prepare('SELECT id, timestamp, event, details, status FROM sync_logs ORDER BY seq DESC LIMIT ?')
    .all(limitCount) as Record<string, unknown>[];
  return rows.map((row) => ({
    id: String(row.id),
    timestamp: String(row.timestamp),
    event: String(row.event),
    details: String(row.details),
    status:
      row.status === 'success' || row.status === 'warning' ? row.status : 'info',
  }));
}

export function dbAppendSyncLog(
  event: string,
  details: string,
  status: 'success' | 'info' | 'warning'
): void {
  appendSyncLogInternal(getDb(), {
    id: `log-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    event,
    details,
    status,
  });
}

// Paynow Transactions & Config
export function dbSavePaynowTx(tx: PaynowTransactionRecord): PaynowTransactionRecord {
  upsertPaynowTxInternal(getDb(), tx);
  return tx;
}

export function dbGetPaynowTx(reference: string): PaynowTransactionRecord | null {
  const cleanRef = reference.trim();
  if (!cleanRef) return null;
  const row = getDb()
    .prepare('SELECT * FROM paynow_transactions WHERE reference = ?')
    .get(cleanRef) as Record<string, unknown> | undefined;
  return row ? mapPaynowTxRow(row) : null;
}

export function dbGetPaynowConfig(): PaynowSavedConfig {
  const row = getDb()
    .prepare("SELECT value_json FROM integration_settings WHERE key = 'paynow_config'")
    .get() as { value_json?: string } | undefined;
  return row?.value_json ? safeJsonParse<PaynowSavedConfig>(row.value_json, {}) : {};
}

export function dbSavePaynowConfig(cfg: PaynowSavedConfig): void {
  savePaynowConfigInternal(getDb(), cfg);
}

// WooCommerce Settings & Relational Links
export function dbGetWooSyncState(): WooSyncState {
  const db = getDb();
  const settingsRow = db
    .prepare("SELECT value_json FROM integration_settings WHERE key = 'woo_sync'")
    .get() as { value_json?: string } | undefined;
  const parsed = settingsRow?.value_json
    ? safeJsonParse<Partial<WooSyncState>>(settingsRow.value_json, {})
    : {};

  const prodRows = db.prepare('SELECT local_product_id, woo_product_id FROM woo_product_links').all() as {
    local_product_id: string;
    woo_product_id: number;
  }[];
  const productLinks: Record<string, number> = {};
  for (const r of prodRows) {
    productLinks[String(r.local_product_id)] = Number(r.woo_product_id);
  }

  const ordRows = db.prepare('SELECT order_number, woo_order_id FROM woo_order_links').all() as {
    order_number: string;
    woo_order_id: number;
  }[];
  const orderLinks: Record<string, number> = {};
  for (const r of ordRows) {
    orderLinks[String(r.order_number)] = Number(r.woo_order_id);
  }

  return {
    ...getDefaultWooSyncState(),
    ...parsed,
    productLinks,
    orderLinks,
  };
}

export function dbSaveWooSyncState(state: WooSyncState): void {
  saveWooSyncSettingsAndLinksInternal(getDb(), state);
}

export function dbGetWooLinkedLocalProductId(wooProductId: number): string | undefined {
  const row = getDb()
    .prepare('SELECT local_product_id FROM woo_product_links WHERE woo_product_id = ?')
    .get(wooProductId) as { local_product_id?: string } | undefined;
  return row?.local_product_id ? String(row.local_product_id) : undefined;
}

export function dbLinkWooProduct(localProductId: string, wooProductId: number): void {
  getDb()
    .prepare('INSERT OR REPLACE INTO woo_product_links (local_product_id, woo_product_id) VALUES (?, ?)')
    .run(localProductId, wooProductId);
  enqueueMysqlStatement(
    'REPLACE INTO `woo_product_links` (`local_product_id`, `woo_product_id`) VALUES (?, ?)',
    [localProductId, wooProductId]
  );
}

export function dbUnlinkWooProduct(localProductId: string): void {
  getDb().prepare('DELETE FROM woo_product_links WHERE local_product_id = ?').run(localProductId);
  enqueueMysqlStatement('DELETE FROM `woo_product_links` WHERE `local_product_id` = ?', [
    localProductId,
  ]);
}

export function dbGetWooLinkedOrderNumber(wooOrderId: number): string | undefined {
  const row = getDb()
    .prepare('SELECT order_number FROM woo_order_links WHERE woo_order_id = ?')
    .get(wooOrderId) as { order_number?: string } | undefined;
  return row?.order_number ? String(row.order_number) : undefined;
}

export function dbLinkWooOrder(orderNumber: string, wooOrderId: number): void {
  getDb()
    .prepare('INSERT OR REPLACE INTO woo_order_links (order_number, woo_order_id) VALUES (?, ?)')
    .run(orderNumber, wooOrderId);
  enqueueMysqlStatement(
    'REPLACE INTO `woo_order_links` (`order_number`, `woo_order_id`) VALUES (?, ?)',
    [orderNumber, wooOrderId]
  );
}

// Snapshot & cPanel MySQL Bootstrap / Sync Helpers
function exportAllRowsSnapshot(): Record<MysqlSyncTableName, Array<Record<string, unknown>>> {
  const db = getDb();
  const snapshot = {} as Record<MysqlSyncTableName, Array<Record<string, unknown>>>;
  for (const table of MYSQL_SYNC_TABLES) {
    snapshot[table] = db.prepare(`SELECT * FROM "${table}"`).all() as Array<
      Record<string, unknown>
    >;
  }
  return snapshot;
}

function applyRowsSnapshotToLocalSqlite(
  snapshot: Record<MysqlSyncTableName, Array<Record<string, unknown>>>
): void {
  const db = getDb();
  withMysqlHydrationSuspended(() => {
    db.exec('PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;');
    try {
      for (const table of MYSQL_SYNC_TABLES) {
        const rows = snapshot[table] || [];
        db.exec(`DELETE FROM "${table}"`);
        if (rows.length === 0) continue;

        const cols = Object.keys(rows[0]).filter((c) => {
          if (!/^[a-zA-Z0-9_]+$/.test(c)) return false;
          if (table === 'sync_logs' && c === 'seq') return false;
          return true;
        });
        if (cols.length === 0) continue;

        const colList = cols.map((c) => `"${c}"`).join(', ');
        const placeholders = cols.map(() => '?').join(', ');
        const stmt = db.prepare(
          `INSERT OR REPLACE INTO "${table}" (${colList}) VALUES (${placeholders})`
        );
        for (const row of rows) {
          stmt.run(
            ...cols.map((c) => {
              const v = row[c];
              if (v === undefined || v === null) return null;
              if (typeof v === 'boolean') return v ? 1 : 0;
              if (typeof v === 'bigint') return Number(v);
              if (v instanceof Date) return v.toISOString();
              if (typeof v === 'object' && !(v instanceof Uint8Array)) {
                return JSON.stringify(v);
              }
              return v as string | number | Uint8Array;
            })
          );
        }
      }
      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback error
      }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  });
}

function hasDomainData(
  snapshot: Record<MysqlSyncTableName, Array<Record<string, unknown>>>
): boolean {
  return (
    snapshot.products.length > 0 ||
    snapshot.orders.length > 0 ||
    snapshot.users.length > 0 ||
    snapshot.superuser_accounts.length > 0 ||
    snapshot.integration_settings.length > 0
  );
}

export async function dbPullFromMysql(): Promise<{
  pulledRows: number;
  mysql: MysqlStatusSummary;
}> {
  const snapshot = await readAllTablesFromMysql();
  if (!snapshot) {
    throw new Error('MySQL is not configured or unreachable.');
  }
  applyRowsSnapshotToLocalSqlite(snapshot);
  const pulledRows = MYSQL_SYNC_TABLES.reduce(
    (sum, table) => sum + (snapshot[table]?.length ?? 0),
    0
  );
  return { pulledRows, mysql: getMysqlStatus() };
}

export async function dbPushToMysql(): Promise<{
  pushedRows: number;
  mysql: MysqlStatusSummary;
}> {
  const snapshot = exportAllRowsSnapshot();
  await replaceAllTablesInMysql(snapshot);
  const pushedRows = MYSQL_SYNC_TABLES.reduce(
    (sum, table) => sum + (snapshot[table]?.length ?? 0),
    0
  );
  return { pushedRows, mysql: getMysqlStatus() };
}

export async function dbFlushMysql(): Promise<MysqlStatusSummary> {
  await flushMysqlQueue();
  return getMysqlStatus();
}

export async function dbTestMysqlConnection(): Promise<{
  ok: boolean;
  message: string;
  mysql: MysqlStatusSummary;
}> {
  return testMysqlConnection();
}

export async function dbSaveAndConnectMysqlUrl(rawUrl: string): Promise<{
  ok: boolean;
  message: string;
  mysql: MysqlStatusSummary;
}> {
  const cfg = saveRuntimeMysqlConnectionString(rawUrl);
  const activePool = await connectMysqlPool(true);
  if (!activePool) {
    const status = getMysqlStatus();
    return {
      ok: false,
      message:
        status.lastError ||
        `Saved connection link for ${cfg.host}:${cfg.port}/${cfg.database}, but connection failed.`,
      mysql: status,
    };
  }
  const status = getMysqlStatus();
  return {
    ok: true,
    message: `Connected & saved MySQL link (${cfg.host}:${cfg.port}/${cfg.database}).`,
    mysql: status,
  };
}

export async function dbClearSavedMysqlUrl(): Promise<{
  ok: boolean;
  message: string;
  mysql: MysqlStatusSummary;
}> {
  clearRuntimeMysqlConnectionString();
  const activePool = await connectMysqlPool(true);
  const status = getMysqlStatus();
  return {
    ok: Boolean(activePool) || !status.configured,
    message: status.configured
      ? `Cleared saved link. Reverted to environment variables (${status.host}/${status.database}).`
      : 'Cleared saved MySQL connection link.',
    mysql: status,
  };
}

export async function dbResetDatabaseAfresh(options?: {
  preserveAccounts?: boolean;
}): Promise<{ stats: DatabaseStats; mysqlReset: boolean }> {
  const preserveAccounts = options?.preserveAccounts !== false;
  const db = getDb();
  const tablesToClear: ReadonlyArray<MysqlSyncTableName> = preserveAccounts
    ? [
        'invoices',
        'order_tracking',
        'order_shipping',
        'orders',
        'paynow_transactions',
        'stock_alarms',
        'product_patches',
        'deleted_products',
        'products',
        'promotions',
        'woo_order_links',
        'woo_product_links',
        'sync_logs',
        'commerce_config',
        'schema_meta',
      ]
    : [...MYSQL_SYNC_TABLES].reverse();

  withMysqlHydrationSuspended(() => {
    db.exec('PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;');
    try {
      for (const table of tablesToClear) {
        db.exec(`DELETE FROM "${table}"`);
      }
      const nowIso = new Date().toISOString();
      db.prepare(
        `INSERT OR REPLACE INTO schema_meta (key, value, updated_at) VALUES ('migrated_from_json', '0', ?)`
      ).run(nowIso);
      db.prepare(
        `INSERT OR REPLACE INTO schema_meta (key, value, updated_at) VALUES ('reset_afresh_at', ?, ?)`
      ).run(nowIso, nowIso);
      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback error
      }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  });

  const defaultCfg = getDefaultCommerceConfig();
  saveCommerceConfigInternal(db, defaultCfg);
  appendSyncLogInternal(db, {
    id: `log-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    event: 'DATABASE_RESET_AFRESH',
    details: preserveAccounts
      ? 'Database environment reset afresh (admin/user accounts preserved).'
      : 'Database environment reset afresh (all tables cleared).',
    status: 'info',
  });

  let mysqlReset = false;
  if (getMysqlStatus().configured) {
    try {
      const recreated = await clearMysqlTablesAndRecreateSchema();
      if (recreated) {
        await replaceAllTablesInMysql(exportAllRowsSnapshot());
        mysqlReset = true;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[database] MySQL fresh reset warning: ${msg}`);
    }
  }

  return { stats: dbGetStats(), mysqlReset };
}

export async function initDatabaseBackend(): Promise<void> {
  // Always ensure local server SQLite cache/vault is initialized first
  getDb();

  // MySQL is the primary relational database unless explicitly opted out via DATABASE_BACKEND=firestore
  if ((process.env.DATABASE_BACKEND || '').trim().toLowerCase() === 'firestore') {
    return;
  }

  const activePool = await connectMysqlPool();
  if (!activePool) return;

  try {
    const remoteSnapshot = await readAllTablesFromMysql();
    if (!remoteSnapshot) return;

    if (hasDomainData(remoteSnapshot)) {
      applyRowsSnapshotToLocalSqlite(remoteSnapshot);
      console.log(
        `[database] Hydrated local cache from MySQL (${remoteSnapshot.products.length} products, ${remoteSnapshot.orders.length} orders)`
      );
      return;
    }

    const localSnapshot = exportAllRowsSnapshot();
    if (hasDomainData(localSnapshot)) {
      await replaceAllTablesInMysql(localSnapshot);
      console.log(
        `[database] Seeded empty MySQL database (${localSnapshot.products.length} products, ${localSnapshot.orders.length} orders)`
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[database] Initial MySQL sync warning: ${msg}`);
  }
}

// Database Stats (safe, zero PII/secrets)
export function dbGetStats(): DatabaseStats {
  const db = getDb();
  const countTable = (table: string): number => {
    const r = db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt?: number };
    return Number(r?.cnt ?? 0);
  };
  const migRow = db
    .prepare("SELECT value, updated_at FROM schema_meta WHERE key = 'migrated_from_json'")
    .get() as { value?: string; updated_at?: string } | undefined;

  const mysql = getMysqlStatus();
  const engine =
    mysql.configured && mysql.status === 'connected'
      ? 'MySQL (primary) + SQLite cache'
      : mysql.configured && mysql.status === 'error'
        ? 'SQLite cache (MySQL unreachable)'
        : 'SQLite local vault (MySQL ready)';

  return {
    engine,
    status: 'connected',
    migratedFromJson: migRow?.value === '1',
    lastUpdatedAt: mysql.lastSyncedAt || migRow?.updated_at || new Date().toISOString(),
    mysql,
    tableCounts: {
      users: countTable('users') + countTable('superuser_accounts'),
      customerProfiles: countTable('customer_profiles'),
      rightsProfiles: countTable('rights_profiles'),
      products: countTable('products'),
      productPatches: countTable('product_patches'),
      deletedProducts: countTable('deleted_products'),
      orders: countTable('orders'),
      invoices: countTable('invoices'),
      stockAlarms: countTable('stock_alarms'),
      paynowTransactions: countTable('paynow_transactions'),
      syncLogs: countTable('sync_logs'),
      wooProductLinks: countTable('woo_product_links'),
      wooOrderLinks: countTable('woo_order_links'),
    },
  };
}

export function dbCreateSqliteBackupFile(): string {
  const db = getDb();
  const tempPath = path.join(
    os.tmpdir(),
    `offside-backup-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.db`
  );
  const escaped = tempPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  return tempPath;
}

function escapeSqlString(val: string, dialect: 'mysql' | 'sqlite'): string {
  if (dialect === 'mysql') {
    return val
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n')
      .replace(/\u0000/g, '\\0')
      .replace(/\u001a/g, '\\Z');
  }
  return val.replace(/'/g, "''");
}

function escapeSqlValue(val: unknown, dialect: 'mysql' | 'sqlite'): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  if (typeof val === 'bigint') return String(val);
  if (val instanceof Uint8Array) return `X'${Buffer.from(val).toString('hex')}'`;
  return `'${escapeSqlString(String(val), dialect)}'`;
}

export function dbExportMySqlDump(): string {
  const db = getDb();
  const lines: string[] = [
    '-- Offside Apparell Database Export (MySQL / MariaDB / phpMyAdmin compatible)',
    `-- Generated: ${new Date().toISOString()}`,
    'SET NAMES utf8mb4;',
    'SET FOREIGN_KEY_CHECKS = 0;',
    '',
  ];

  for (const ddl of MYSQL_SCHEMA_DDL) {
    lines.push(`${ddl};`);
    lines.push('');
  }

  const exportTableOrder = [
    'commerce_config',
    'customer_profiles',
    'deleted_products',
    'integration_settings',
    'orders',
    'order_shipping',
    'order_tracking',
    'invoices',
    'paynow_transactions',
    'product_patches',
    'products',
    'promotions',
    'rights_profiles',
    'schema_meta',
    'stock_alarms',
    'sync_logs',
    'woo_order_links',
    'woo_product_links',
  ];

  for (const table of exportTableOrder) {
    const rows = db.prepare(`SELECT * FROM \`${table}\``).all() as Array<Record<string, unknown>>;
    if (rows.length === 0) continue;
    lines.push(`-- Data for ${table}`);
    for (const row of rows) {
      if (
        table === 'integration_settings' &&
        typeof row.key === 'string' &&
        (row.key.includes('credential') || row.key.includes('paynow'))
      ) {
        continue;
      }
      const cols = Object.keys(row);
      const vals = cols.map((c) => escapeSqlValue(row[c], 'mysql'));
      lines.push(
        `REPLACE INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(', ')}) VALUES (${vals.join(', ')});`
      );
    }
    lines.push('');
  }

  lines.push('SET FOREIGN_KEY_CHECKS = 1;');
  lines.push('');
  return lines.join('\n');
}

export function dbExportSqlDump(dialect: 'mysql' | 'sqlite' = 'mysql'): string {
  if (dialect === 'mysql') {
    return dbExportMySqlDump();
  }
  const db = getDb();
  const lines: string[] = [
    '-- Offside Apparell Relational Database Export (SQLite)',
    `-- Generated: ${new Date().toISOString()}`,
    'PRAGMA foreign_keys = OFF;',
    'BEGIN TRANSACTION;',
    '',
  ];

  const objects = db
    .prepare(
      "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 ELSE 1 END, name"
    )
    .all() as Array<{ type: string; name: string; sql: string }>;

  for (const obj of objects) {
    if (obj.type === 'table') {
      lines.push(`${obj.sql.replace(/^CREATE TABLE /i, 'CREATE TABLE IF NOT EXISTS ')};`);
      lines.push('');
    }
  }

  for (const obj of objects) {
    if (obj.type !== 'table') continue;
    const table = obj.name;
    const safeTable = `"${table.replace(/"/g, '""')}"`;
    const rows = db.prepare(`SELECT * FROM ${safeTable}`).all() as Array<Record<string, unknown>>;
    if (rows.length === 0) continue;
    lines.push(`-- Data for ${table}`);
    for (const row of rows) {
      if (
        table === 'integration_settings' &&
        typeof row.key === 'string' &&
        (row.key.includes('credential') || row.key.includes('paynow'))
      ) {
        continue;
      }
      const cols = Object.keys(row);
      const vals = cols.map((c) => escapeSqlValue(row[c], 'sqlite'));
      lines.push(
        `INSERT OR REPLACE INTO ${safeTable} (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${vals.join(', ')});`
      );
    }
    lines.push('');
  }

  for (const obj of objects) {
    if (obj.type === 'index') {
      lines.push(
        `${obj.sql.replace(/^CREATE (UNIQUE )?INDEX /i, (_m, u) => `CREATE ${u || ''}INDEX IF NOT EXISTS `)};`
      );
    }
  }

  lines.push('');
  lines.push('COMMIT;');
  lines.push('PRAGMA foreign_keys = ON;');
  lines.push('');
  return lines.join('\n');
}
