import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';

type SqlParam = string | number | bigint | boolean | Date | Buffer | Uint8Array | null | undefined;

export type MysqlConnectionState = 'not_configured' | 'connecting' | 'connected' | 'error';
export type MysqlConfigSource = 'env' | 'saved' | 'none';

export interface MysqlStatusSummary {
  configured: boolean;
  status: MysqlConnectionState;
  source: MysqlConfigSource;
  host: string | null;
  database: string | null;
  pendingWrites: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface MysqlQueryOp {
  sql: string;
  params?: ReadonlyArray<unknown>;
}

function toMysqlParams(params?: ReadonlyArray<unknown>): SqlParam[] {
  if (!params) return [];
  return params.map((v) => {
    if (v === undefined || v === null) return null;
    if (
      typeof v === 'string' ||
      typeof v === 'number' ||
      typeof v === 'bigint' ||
      typeof v === 'boolean' ||
      v instanceof Date ||
      v instanceof Uint8Array
    ) {
      return v;
    }
    return JSON.stringify(v);
  });
}

interface ParsedMysqlConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ssl?: { rejectUnauthorized: boolean };
  source: MysqlConfigSource;
}

const RUNTIME_MYSQL_CONFIG_FILE = path.resolve(process.cwd(), '.data', 'mysql-connection.json');

// Strict FK-safe ordering for table hydration & seed pushes
export const MYSQL_SYNC_TABLES = [
  'schema_meta',
  'commerce_config',
  'integration_settings',
  'superuser_accounts',
  'users',
  'rights_profiles',
  'customer_profiles',
  'products',
  'promotions',
  'product_patches',
  'deleted_products',
  'stock_alarms',
  'orders',
  'order_shipping',
  'order_tracking',
  'invoices',
  'paynow_transactions',
  'sync_logs',
  'woo_product_links',
  'woo_order_links',
] as const;

export type MysqlSyncTableName = (typeof MYSQL_SYNC_TABLES)[number];

export const MYSQL_SCHEMA_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS \`commerce_config\` (
  \`id\` INT NOT NULL,
  \`store_name\` VARCHAR(191) NOT NULL,
  \`currency\` VARCHAR(16) NOT NULL,
  \`tax_rate_percent\` DOUBLE NOT NULL,
  \`express_shipping_fee\` DOUBLE NOT NULL,
  \`standard_shipping_fee\` DOUBLE NOT NULL,
  \`free_shipping_threshold\` DOUBLE NOT NULL,
  \`auto_deduct_stock\` TINYINT(1) NOT NULL,
  \`sync_status\` VARCHAR(32) NOT NULL,
  \`last_audit_at\` VARCHAR(64) NULL,
  \`items_count\` INT NOT NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`customer_profiles\` (
  \`user_id\` VARCHAR(128) NOT NULL,
  \`email\` VARCHAR(191) NOT NULL,
  \`first_name\` VARCHAR(120) NOT NULL,
  \`last_name\` VARCHAR(120) NOT NULL,
  \`phone\` VARCHAR(64) NOT NULL,
  \`club_or_team\` VARCHAR(191) NULL,
  \`address\` VARCHAR(255) NOT NULL,
  \`apartment\` VARCHAR(120) NULL,
  \`city\` VARCHAR(120) NOT NULL,
  \`country\` VARCHAR(120) NOT NULL DEFAULT 'Zimbabwe',
  \`updated_at\` VARCHAR(64) NOT NULL,
  PRIMARY KEY (\`user_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`deleted_products\` (
  \`product_id\` VARCHAR(128) NOT NULL,
  \`deleted_at\` VARCHAR(64) NOT NULL,
  PRIMARY KEY (\`product_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`integration_settings\` (
  \`key\` VARCHAR(128) NOT NULL,
  \`value_json\` LONGTEXT NOT NULL,
  \`updated_at\` VARCHAR(64) NOT NULL,
  PRIMARY KEY (\`key\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`orders\` (
  \`order_number\` VARCHAR(64) NOT NULL,
  \`user_id\` VARCHAR(128) NOT NULL,
  \`order_ref\` VARCHAR(128) NOT NULL,
  \`order_date\` VARCHAR(64) NOT NULL,
  \`items_json\` LONGTEXT NOT NULL,
  \`shipping_method\` VARCHAR(32) NOT NULL,
  \`payment_method\` VARCHAR(32) NOT NULL,
  \`discount_code\` VARCHAR(64) NULL,
  \`discount_percentage\` DOUBLE NULL,
  \`subtotal\` DOUBLE NOT NULL,
  \`discount_amount\` DOUBLE NOT NULL,
  \`shipping_amount\` DOUBLE NOT NULL,
  \`tax_amount\` DOUBLE NOT NULL,
  \`total\` DOUBLE NOT NULL,
  \`estimated_delivery\` VARCHAR(64) NOT NULL,
  \`status\` VARCHAR(64) NOT NULL,
  \`dispatch_courier\` VARCHAR(120) NULL,
  \`tracking_number\` VARCHAR(120) NULL,
  \`dispatch_notes\` TEXT NULL,
  \`dispatched_at\` VARCHAR(64) NULL,
  \`stock_deducted\` TINYINT(1) NULL,
  \`created_at_millis\` BIGINT NOT NULL,
  PRIMARY KEY (\`order_number\`),
  KEY \`idx_orders_created_at\` (\`created_at_millis\`),
  KEY \`idx_orders_user_id\` (\`user_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`order_shipping\` (
  \`order_number\` VARCHAR(64) NOT NULL,
  \`email\` VARCHAR(191) NOT NULL,
  \`first_name\` VARCHAR(120) NOT NULL,
  \`last_name\` VARCHAR(120) NOT NULL,
  \`athlete_id\` VARCHAR(64) NULL,
  \`club_or_team\` VARCHAR(191) NULL,
  \`address\` VARCHAR(255) NOT NULL,
  \`apartment\` VARCHAR(120) NULL,
  \`city\` VARCHAR(120) NOT NULL,
  \`postal_code\` VARCHAR(32) NOT NULL,
  \`country\` VARCHAR(120) NOT NULL,
  \`phone\` VARCHAR(64) NOT NULL,
  PRIMARY KEY (\`order_number\`),
  CONSTRAINT \`fk_order_shipping_order\` FOREIGN KEY (\`order_number\`) REFERENCES \`orders\` (\`order_number\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`order_tracking\` (
  \`order_number\` VARCHAR(64) NOT NULL,
  \`order_ref\` VARCHAR(128) NOT NULL,
  \`current_status\` VARCHAR(64) NOT NULL,
  \`courier\` VARCHAR(120) NOT NULL,
  \`tracking_number\` VARCHAR(120) NOT NULL,
  \`order_date\` VARCHAR(64) NOT NULL,
  \`estimated_delivery\` VARCHAR(64) NOT NULL,
  \`athlete_name\` VARCHAR(191) NOT NULL,
  \`athlete_id\` VARCHAR(64) NULL,
  \`destination\` VARCHAR(191) NOT NULL,
  \`items_json\` LONGTEXT NOT NULL,
  \`checkpoints_json\` LONGTEXT NOT NULL,
  PRIMARY KEY (\`order_number\`),
  CONSTRAINT \`fk_order_tracking_order\` FOREIGN KEY (\`order_number\`) REFERENCES \`orders\` (\`order_number\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`invoices\` (
  \`invoice_number\` VARCHAR(64) NOT NULL,
  \`order_number\` VARCHAR(64) NOT NULL,
  \`user_id\` VARCHAR(128) NOT NULL,
  \`order_ref\` VARCHAR(128) NOT NULL,
  \`issue_date\` VARCHAR(64) NOT NULL,
  \`store_name\` VARCHAR(191) NOT NULL,
  \`currency\` VARCHAR(16) NOT NULL,
  \`customer_name\` VARCHAR(191) NOT NULL,
  \`destination\` VARCHAR(191) NOT NULL,
  \`items_json\` LONGTEXT NOT NULL,
  \`shipping_method\` VARCHAR(32) NOT NULL,
  \`payment_method\` VARCHAR(32) NOT NULL,
  \`discount_code\` VARCHAR(64) NULL,
  \`discount_percentage\` DOUBLE NULL,
  \`tax_rate_percent\` DOUBLE NULL,
  \`subtotal\` DOUBLE NOT NULL,
  \`discount_amount\` DOUBLE NOT NULL,
  \`shipping_amount\` DOUBLE NOT NULL,
  \`tax_amount\` DOUBLE NOT NULL,
  \`total\` DOUBLE NOT NULL,
  \`estimated_delivery\` VARCHAR(64) NOT NULL,
  \`payment_status\` VARCHAR(32) NOT NULL,
  \`order_status\` VARCHAR(64) NOT NULL,
  \`dispatch_courier\` VARCHAR(120) NULL,
  \`tracking_number\` VARCHAR(120) NULL,
  \`created_at_millis\` BIGINT NOT NULL,
  \`updated_at_millis\` BIGINT NOT NULL,
  PRIMARY KEY (\`invoice_number\`),
  UNIQUE KEY \`uq_invoices_order_number\` (\`order_number\`),
  KEY \`idx_invoices_user_id\` (\`user_id\`),
  CONSTRAINT \`fk_invoices_order\` FOREIGN KEY (\`order_number\`) REFERENCES \`orders\` (\`order_number\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`paynow_transactions\` (
  \`reference\` VARCHAR(128) NOT NULL,
  \`user_id\` VARCHAR(128) NOT NULL,
  \`email\` VARCHAR(191) NOT NULL,
  \`mode\` VARCHAR(32) NOT NULL,
  \`phone\` VARCHAR(64) NULL,
  \`amount\` DOUBLE NOT NULL,
  \`currency\` VARCHAR(16) NOT NULL,
  \`poll_url\` TEXT NOT NULL,
  \`redirect_url\` TEXT NULL,
  \`instructions\` TEXT NULL,
  \`status\` VARCHAR(64) NOT NULL,
  \`paid\` TINYINT(1) NOT NULL DEFAULT 0,
  \`paynow_reference\` VARCHAR(128) NULL,
  \`consumed\` TINYINT(1) NOT NULL DEFAULT 0,
  \`order_number\` VARCHAR(64) NULL,
  \`created_at_millis\` BIGINT NOT NULL,
  \`updated_at_millis\` BIGINT NOT NULL,
  PRIMARY KEY (\`reference\`),
  KEY \`idx_paynow_user\` (\`user_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`product_patches\` (
  \`product_id\` VARCHAR(128) NOT NULL,
  \`patch_json\` LONGTEXT NOT NULL,
  \`updated_at\` VARCHAR(64) NOT NULL,
  PRIMARY KEY (\`product_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`products\` (
  \`id\` VARCHAR(128) NOT NULL,
  \`sku_code\` VARCHAR(128) NOT NULL,
  \`title\` VARCHAR(191) NOT NULL,
  \`handle\` VARCHAR(191) NOT NULL,
  \`tagline\` VARCHAR(255) NOT NULL,
  \`description\` LONGTEXT NOT NULL,
  \`price\` DOUBLE NOT NULL,
  \`compare_at_price\` DOUBLE NULL,
  \`currency\` VARCHAR(16) NOT NULL DEFAULT 'USD',
  \`category\` VARCHAR(120) NOT NULL,
  \`sizing_type\` VARCHAR(64) NULL,
  \`discipline\` VARCHAR(64) NOT NULL DEFAULT 'All',
  \`image\` TEXT NOT NULL,
  \`detail_image\` TEXT NULL,
  \`sizes_json\` LONGTEXT NOT NULL,
  \`colors_json\` LONGTEXT NOT NULL,
  \`in_stock\` TINYINT(1) NOT NULL DEFAULT 1,
  \`inventory_quantity\` INT NOT NULL DEFAULT 0,
  \`stock_by_size_json\` LONGTEXT NOT NULL,
  \`stock_floor\` INT NOT NULL DEFAULT 10,
  \`stock_ceiling\` INT NOT NULL DEFAULT 80,
  \`weight_gsm\` DOUBLE NOT NULL DEFAULT 145,
  \`fabric_specs_json\` LONGTEXT NOT NULL,
  \`athlete_fit_notes\` TEXT NOT NULL,
  \`featured\` TINYINT(1) NOT NULL DEFAULT 0,
  \`sort_order\` INT NOT NULL DEFAULT 0,
  \`updated_at\` VARCHAR(64) NOT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`idx_products_category\` (\`category\`),
  KEY \`idx_products_sort\` (\`sort_order\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`promotions\` (
  \`id\` VARCHAR(128) NOT NULL,
  \`badge\` VARCHAR(120) NOT NULL,
  \`tagline\` VARCHAR(160) NOT NULL,
  \`title\` VARCHAR(191) NOT NULL,
  \`description\` TEXT NOT NULL,
  \`promo_code\` VARCHAR(64) NOT NULL,
  \`discount_value\` VARCHAR(64) NOT NULL,
  \`discount_percent\` DOUBLE NOT NULL DEFAULT 0,
  \`valid_until\` VARCHAR(160) NOT NULL,
  \`image\` TEXT NOT NULL,
  \`highlight_pill\` VARCHAR(120) NOT NULL,
  \`category_link\` VARCHAR(120) NOT NULL,
  \`active\` TINYINT(1) NOT NULL DEFAULT 1,
  \`sort_order\` INT NOT NULL DEFAULT 0,
  \`created_at\` VARCHAR(64) NULL,
  \`updated_at\` VARCHAR(64) NULL,
  PRIMARY KEY (\`id\`),
  KEY \`idx_promotions_sort\` (\`sort_order\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`rights_profiles\` (
  \`id\` VARCHAR(128) NOT NULL,
  \`name\` VARCHAR(191) NOT NULL,
  \`description\` TEXT NOT NULL,
  \`permissions_json\` LONGTEXT NOT NULL,
  \`created_at\` VARCHAR(64) NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_rights_profiles_name\` (\`name\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`schema_meta\` (
  \`key\` VARCHAR(128) NOT NULL,
  \`value\` VARCHAR(255) NOT NULL,
  \`updated_at\` VARCHAR(64) NOT NULL,
  PRIMARY KEY (\`key\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`stock_alarms\` (
  \`id\` VARCHAR(128) NOT NULL,
  \`product_id\` VARCHAR(128) NOT NULL,
  \`product_title\` VARCHAR(191) NOT NULL,
  \`alarm_type\` VARCHAR(64) NOT NULL,
  \`trigger_scope\` VARCHAR(32) NOT NULL,
  \`size\` VARCHAR(32) NULL,
  \`current_quantity\` INT NOT NULL,
  \`threshold\` INT NOT NULL,
  \`acknowledged\` TINYINT(1) NOT NULL DEFAULT 0,
  \`recipient_email\` VARCHAR(191) NOT NULL,
  \`message\` TEXT NOT NULL,
  \`created_at_millis\` BIGINT NOT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`idx_stock_alarms_created\` (\`created_at_millis\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`superuser_accounts\` (
  \`id\` VARCHAR(128) NOT NULL,
  \`username\` VARCHAR(120) NOT NULL,
  \`email\` VARCHAR(191) NOT NULL,
  \`full_name\` VARCHAR(191) NOT NULL,
  \`role\` VARCHAR(32) NOT NULL,
  \`password_hash\` VARCHAR(255) NOT NULL,
  \`salt\` VARCHAR(255) NOT NULL,
  \`active\` TINYINT(1) NOT NULL DEFAULT 1,
  \`created_at\` VARCHAR(64) NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_superuser_username\` (\`username\`),
  UNIQUE KEY \`uq_superuser_email\` (\`email\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`sync_logs\` (
  \`seq\` BIGINT NOT NULL AUTO_INCREMENT,
  \`id\` VARCHAR(128) NOT NULL,
  \`timestamp\` VARCHAR(64) NOT NULL,
  \`event\` VARCHAR(120) NOT NULL,
  \`details\` TEXT NOT NULL,
  \`status\` VARCHAR(32) NOT NULL,
  \`created_at_millis\` BIGINT NOT NULL,
  PRIMARY KEY (\`seq\`),
  UNIQUE KEY \`uq_sync_logs_id\` (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`users\` (
  \`id\` VARCHAR(128) NOT NULL,
  \`username\` VARCHAR(120) NOT NULL,
  \`email\` VARCHAR(191) NOT NULL,
  \`full_name\` VARCHAR(191) NOT NULL,
  \`role\` VARCHAR(32) NOT NULL,
  \`password_hash\` VARCHAR(255) NOT NULL,
  \`salt\` VARCHAR(255) NOT NULL,
  \`active\` TINYINT(1) NOT NULL DEFAULT 1,
  \`created_at\` VARCHAR(64) NOT NULL,
  \`created_by\` VARCHAR(128) NULL,
  \`permissions_json\` LONGTEXT NOT NULL,
  \`rights_profile_name\` VARCHAR(191) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_users_username\` (\`username\`),
  UNIQUE KEY \`uq_users_email\` (\`email\`),
  KEY \`idx_users_role\` (\`role\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`woo_order_links\` (
  \`order_number\` VARCHAR(64) NOT NULL,
  \`woo_order_id\` BIGINT NOT NULL,
  PRIMARY KEY (\`order_number\`),
  UNIQUE KEY \`uq_woo_order_id\` (\`woo_order_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS \`woo_product_links\` (
  \`local_product_id\` VARCHAR(128) NOT NULL,
  \`woo_product_id\` BIGINT NOT NULL,
  PRIMARY KEY (\`local_product_id\`),
  UNIQUE KEY \`uq_woo_product_id\` (\`woo_product_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

let pool: Pool | null = null;
let parsedConfig: ParsedMysqlConfig | null = null;
let statusState: MysqlConnectionState = 'not_configured';
let lastSyncedAt: string | null = null;
let lastError: string | null = null;
let pendingWrites = 0;
let writeChain: Promise<void> = Promise.resolve();
let hydratingDepth = 0;

function sanitizeErrorMessage(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const raw = err instanceof Error ? err.message : String(err || 'MySQL error');
  const clean = raw.replace(/mysql2?:\/\/[^\s]+/gi, 'mysql://[redacted]').slice(0, 180);

  switch (code) {
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return `${clean} (Check MYSQL_HOST — on GoDaddy cPanel hosting try "localhost" or "127.0.0.1".)`;
    case 'ECONNREFUSED':
    case 'ETIMEDOUT':
      return `${clean} (Port 3306 blocked or unreachable — whitelist your app server IP in cPanel → Remote MySQL, or use "localhost" if hosted on the same server.)`;
    case 'ER_ACCESS_DENIED_ERROR':
      return `${clean} (Check MYSQL_USER / MYSQL_PASSWORD and assign ALL PRIVILEGES to the database in cPanel → MySQL Databases.)`;
    case 'ER_BAD_DB_ERROR':
      return `${clean} (Database not found — on cPanel include your account prefix, e.g. cpuser_offside.)`;
    case 'ECONNRESET':
      return `${clean} (Connection dropped by MySQL host — verify MYSQL_SSL setting and Remote MySQL allowlist.)`;
    default:
      return clean;
  }
}

function parseSslOption(rawFlag: string | undefined): { rejectUnauthorized: boolean } | undefined {
  const val = (rawFlag || '').trim().toLowerCase();
  if (val === 'true' || val === '1' || val === 'require' || val === 'required') {
    const rejectUnauthorized =
      (process.env.MYSQL_SSL_REJECT_UNAUTHORIZED || '').trim().toLowerCase() !== 'false';
    return { rejectUnauthorized };
  }
  return undefined;
}

export function parseMysqlConnectionString(rawUrl: string): ParsedMysqlConfig {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Please paste a MySQL connection string.');
  }
  if (!/^mysql2?:\/\//i.test(trimmed)) {
    throw new Error(
      'Connection string must start with mysql:// (e.g. mysql://user:password@host:3306/database).'
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      'Invalid MySQL URL format. If your password contains special characters (@, #, :, /), URL-encode them.'
    );
  }
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, '')).trim();
  const user = decodeURIComponent(parsed.username || '').trim();
  const password = decodeURIComponent(parsed.password || '');
  const port = parsed.port ? Number(parsed.port) : 3306;
  const sslParam = parsed.searchParams.get('ssl') || parsed.searchParams.get('sslmode');
  if (!parsed.hostname) {
    throw new Error('MySQL connection string is missing a hostname.');
  }
  if (!user) {
    throw new Error('MySQL connection string is missing a database username.');
  }
  if (!dbName) {
    throw new Error('MySQL connection string is missing a database name at the end (e.g. /cpuser_offside).');
  }
  if (!Number.isFinite(port) || port <= 0 || port > 65535) {
    throw new Error('MySQL port must be between 1 and 65535.');
  }
  return {
    host: parsed.hostname,
    port,
    database: dbName,
    user,
    password,
    ssl: parseSslOption(sslParam || process.env.MYSQL_SSL),
    source: 'saved',
  };
}

function readSavedRuntimeMysqlConfig(): ParsedMysqlConfig | null {
  try {
    if (!fs.existsSync(RUNTIME_MYSQL_CONFIG_FILE)) return null;
    const raw = fs.readFileSync(RUNTIME_MYSQL_CONFIG_FILE, 'utf8');
    const json = JSON.parse(raw) as { connectionString?: unknown };
    if (typeof json.connectionString !== 'string' || !json.connectionString.trim()) return null;
    const cfg = parseMysqlConnectionString(json.connectionString);
    return { ...cfg, source: 'saved' };
  } catch {
    return null;
  }
}

export function saveRuntimeMysqlConnectionString(rawUrl: string): ParsedMysqlConfig {
  const cfg = parseMysqlConnectionString(rawUrl);
  const dir = path.dirname(RUNTIME_MYSQL_CONFIG_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  fs.writeFileSync(
    RUNTIME_MYSQL_CONFIG_FILE,
    JSON.stringify({ connectionString: rawUrl.trim(), updatedAt: new Date().toISOString() }),
    { encoding: 'utf8', mode: 0o600 }
  );
  try {
    fs.chmodSync(RUNTIME_MYSQL_CONFIG_FILE, 0o600);
  } catch {
    // Ignore on filesystems that don't support chmod
  }
  return cfg;
}

export function clearRuntimeMysqlConnectionString(): void {
  try {
    if (fs.existsSync(RUNTIME_MYSQL_CONFIG_FILE)) {
      fs.unlinkSync(RUNTIME_MYSQL_CONFIG_FILE);
    }
  } catch {
    // Ignore unlink failure
  }
}

export function resolveMysqlConfig(): ParsedMysqlConfig | null {
  const savedCfg = readSavedRuntimeMysqlConfig();
  if (savedCfg) {
    return savedCfg;
  }

  const urlCandidate = (
    process.env.MYSQL_URL ||
    process.env.DATABASE_URL ||
    ''
  ).trim();

  if (urlCandidate && /^mysql2?:\/\//i.test(urlCandidate)) {
    try {
      const cfg = parseMysqlConnectionString(urlCandidate);
      return { ...cfg, source: 'env' };
    } catch {
      lastError = 'Invalid MYSQL_URL / DATABASE_URL format.';
      return null;
    }
  }

  const host = (process.env.MYSQL_HOST || '').trim();
  const database = (process.env.MYSQL_DATABASE || process.env.MYSQL_DB || '').trim();
  const user = (process.env.MYSQL_USER || process.env.MYSQL_USERNAME || '').trim();
  const password = process.env.MYSQL_PASSWORD ?? '';
  const portRaw = (process.env.MYSQL_PORT || '3306').trim();
  const port = Number(portRaw) || 3306;

  if (!host || !database || !user) {
    return null;
  }

  return {
    host,
    port,
    database,
    user,
    password,
    ssl: parseSslOption(process.env.MYSQL_SSL),
    source: 'env',
  };
}

export function isMysqlConfigured(): boolean {
  return resolveMysqlConfig() !== null;
}

export function isMysqlHydrating(): boolean {
  return hydratingDepth > 0;
}

export function withMysqlHydrationSuspended<T>(fn: () => T): T {
  hydratingDepth += 1;
  try {
    return fn();
  } finally {
    hydratingDepth -= 1;
  }
}

export function getMysqlStatus(): MysqlStatusSummary {
  const cfg = parsedConfig || resolveMysqlConfig();
  return {
    configured: Boolean(cfg),
    status: cfg ? statusState : 'not_configured',
    source: cfg ? cfg.source : 'none',
    host: cfg ? `${cfg.host}:${cfg.port}` : null,
    database: cfg ? cfg.database : null,
    pendingWrites,
    lastSyncedAt,
    lastError,
  };
}

export async function connectMysqlPool(forceReconnect = false): Promise<Pool | null> {
  const cfg = resolveMysqlConfig();
  if (!cfg) {
    parsedConfig = null;
    statusState = 'not_configured';
    return null;
  }

  if (pool && !forceReconnect) {
    return pool;
  }

  if (pool && forceReconnect) {
    await closeMysqlPool();
  }

  parsedConfig = cfg;
  statusState = 'connecting';
  lastError = null;

  try {
    const nextPool = mysql.createPool({
      host: cfg.host,
      port: cfg.port,
      database: cfg.database,
      user: cfg.user,
      password: cfg.password,
      ssl: cfg.ssl,
      charset: 'utf8mb4',
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 50,
      connectTimeout: 5000,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
      multipleStatements: false,
    });

    const conn = await nextPool.getConnection();
    try {
      await conn.ping();
      for (const ddl of MYSQL_SCHEMA_DDL) {
        await conn.query(ddl);
      }
    } finally {
      conn.release();
    }

    pool = nextPool;
    statusState = 'connected';
    lastSyncedAt = new Date().toISOString();
    lastError = null;
    console.log(`[database] Connected to cPanel MySQL (${cfg.host}:${cfg.port}/${cfg.database})`);
    return pool;
  } catch (err) {
    statusState = 'error';
    lastError = sanitizeErrorMessage(err);
    console.error(`[database] cPanel MySQL connection failed: ${lastError}`);
    return null;
  }
}

export function enqueueMysqlOps(ops: ReadonlyArray<MysqlQueryOp>): void {
  if (!pool || hydratingDepth > 0 || ops.length === 0) return;

  pendingWrites += 1;
  writeChain = writeChain
    .then(async () => {
      if (!pool) return;
      const conn: PoolConnection = await pool.getConnection();
      try {
        await conn.beginTransaction();
        for (const op of ops) {
          await conn.execute(op.sql, toMysqlParams(op.params) as never);
        }
        await conn.commit();
        statusState = 'connected';
        lastSyncedAt = new Date().toISOString();
        lastError = null;
      } catch (err) {
        try {
          await conn.rollback();
        } catch {
          // Ignore rollback error
        }
        statusState = 'error';
        lastError = sanitizeErrorMessage(err);
        console.error(`[database] MySQL write sync failed: ${lastError}`);
      } finally {
        conn.release();
      }
    })
    .finally(() => {
      pendingWrites = Math.max(0, pendingWrites - 1);
    });
}

export function enqueueMysqlStatement(sql: string, params: ReadonlyArray<unknown> = []): void {
  enqueueMysqlOps([{ sql, params }]);
}

export async function flushMysqlQueue(): Promise<void> {
  try {
    await writeChain;
  } catch {
    // Individual errors already recorded on statusState / lastError
  }
}

export async function readAllTablesFromMysql(): Promise<Record<
  MysqlSyncTableName,
  Array<Record<string, unknown>>
> | null> {
  const activePool = await connectMysqlPool();
  if (!activePool) return null;

  const snapshot = {} as Record<MysqlSyncTableName, Array<Record<string, unknown>>>;
  const conn = await activePool.getConnection();
  try {
    for (const table of MYSQL_SYNC_TABLES) {
      const [rows] = await conn.query<RowDataPacket[]>(`SELECT * FROM \`${table}\``);
      snapshot[table] = rows as Array<Record<string, unknown>>;
    }
    statusState = 'connected';
    lastSyncedAt = new Date().toISOString();
    lastError = null;
    return snapshot;
  } catch (err) {
    statusState = 'error';
    lastError = sanitizeErrorMessage(err);
    throw new Error(`Failed reading from MySQL: ${lastError}`);
  } finally {
    conn.release();
  }
}

export async function replaceAllTablesInMysql(
  snapshot: Record<MysqlSyncTableName, Array<Record<string, unknown>>>
): Promise<void> {
  const activePool = await connectMysqlPool();
  if (!activePool) {
    throw new Error('MySQL is not configured or unreachable.');
  }

  await flushMysqlQueue();
  const conn = await activePool.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    await conn.beginTransaction();

    for (const table of MYSQL_SYNC_TABLES) {
      const rows = snapshot[table] || [];
      await conn.query(`DELETE FROM \`${table}\``);
      if (rows.length === 0) continue;

      const cols = Object.keys(rows[0]).filter((c) => {
        if (!/^[a-zA-Z0-9_]+$/.test(c)) return false;
        if (table === 'sync_logs' && c === 'seq') return false;
        return true;
      });
      if (cols.length === 0) continue;

      const colSql = cols.map((c) => `\`${c}\``).join(', ');
      const placeholderSql = cols.map(() => '?').join(', ');
      const stmtSql = `REPLACE INTO \`${table}\` (${colSql}) VALUES (${placeholderSql})`;

      for (const row of rows) {
        await conn.execute(
          stmtSql,
          toMysqlParams(cols.map((c) => row[c])) as never
        );
      }
    }

    await conn.commit();
    statusState = 'connected';
    lastSyncedAt = new Date().toISOString();
    lastError = null;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      // Ignore rollback error
    }
    statusState = 'error';
    lastError = sanitizeErrorMessage(err);
    throw new Error(`Failed pushing data to MySQL: ${lastError}`);
  } finally {
    try {
      await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    } catch {
      // Ignore cleanup error
    }
    conn.release();
  }
}

export async function testMysqlConnection(): Promise<{
  ok: boolean;
  message: string;
  mysql: MysqlStatusSummary;
}> {
  const cfg = resolveMysqlConfig();
  if (!cfg) {
    return {
      ok: false,
      message:
        'MySQL environment variables are not set. Add MYSQL_HOST, MYSQL_PORT (3306), MYSQL_DATABASE, MYSQL_USER, and MYSQL_PASSWORD in your host dashboard.',
      mysql: getMysqlStatus(),
    };
  }
  const activePool = await connectMysqlPool();
  if (!activePool) {
    const status = getMysqlStatus();
    return {
      ok: false,
      message: status.lastError || 'Unable to connect to cPanel MySQL.',
      mysql: status,
    };
  }
  try {
    const conn = await activePool.getConnection();
    try {
      await conn.ping();
    } finally {
      conn.release();
    }
    statusState = 'connected';
    lastSyncedAt = new Date().toISOString();
    lastError = null;
    return {
      ok: true,
      message: `Connected to cPanel MySQL (${cfg.host}:${cfg.port}/${cfg.database}).`,
      mysql: getMysqlStatus(),
    };
  } catch (err) {
    statusState = 'error';
    lastError = sanitizeErrorMessage(err);
    return {
      ok: false,
      message: lastError,
      mysql: getMysqlStatus(),
    };
  }
}

export async function clearMysqlTablesAndRecreateSchema(): Promise<boolean> {
  const activePool = await connectMysqlPool();
  if (!activePool) return false;

  await flushMysqlQueue();
  const conn = await activePool.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const table of [...MYSQL_SYNC_TABLES].reverse()) {
      await conn.query(`DROP TABLE IF EXISTS \`${table}\``);
    }
    for (const ddl of MYSQL_SCHEMA_DDL) {
      await conn.query(ddl);
    }
    statusState = 'connected';
    lastSyncedAt = new Date().toISOString();
    lastError = null;
    return true;
  } catch (err) {
    statusState = 'error';
    lastError = sanitizeErrorMessage(err);
    throw new Error(`Failed resetting MySQL schema: ${lastError}`);
  } finally {
    try {
      await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    } catch {
      // Ignore cleanup error
    }
    conn.release();
  }
}

export async function closeMysqlPool(): Promise<void> {
  await flushMysqlQueue();
  if (pool) {
    const active = pool;
    pool = null;
    try {
      await active.end();
    } catch {
      // Ignore close error
    }
  }
}
