import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_SIZING_TYPES,
  ALL_STAFF_PERMISSIONS,
  DEFAULT_RIGHTS_PROFILES,
  type AccountRole,
  type CartItem,
  type CheckoutCustomerInfo,
  type ConfirmedOrder,
  type CustomerOrderRecord,
  type GarmentSize,
  type OrderPrivateShippingInfo,
  type OrderStatus,
  type PaynowPaymentMode,
  type Product,
  type ProductCategory,
  type RightsProfileDefinition,
  type SessionAccount,
  type ShipmentStatus,
  type ShipmentTrackingRecord,
  type SizingType,
  type StaffMemberSummary,
  type StaffPermission,
  type StockAlarm,
  type StockAlarmType,
  type StoreCommerceConfig,
  type SyncLogEntry,
  type TrackingCheckpoint,
} from '../src/types/store.ts';
import { INITIAL_PRODUCTS } from '../src/data/products.ts';

export interface StoredUserRecord {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: 'staff' | 'customer';
  passwordHash: string;
  salt: string;
  active: boolean;
  createdAt: string;
  createdBy?: string;
  permissions?: StaffPermission[];
  rightsProfileName?: string;
}

export interface StoredSuperuserRecord {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: 'superuser';
  passwordHash: string;
  salt: string;
  active: boolean;
  createdAt: string;
}

export interface ProductVariantPatch {
  category?: ProductCategory;
  sizingType?: SizingType;
  sizes?: GarmentSize[];
  colors?: { name: string; hex: string }[];
  stockBySize?: Partial<Record<GarmentSize, number>>;
  stockFloor?: number;
  stockCeiling?: number;
  price?: number;
  compareAtPrice?: number;
}

export interface PersistedOrderEntry {
  order: CustomerOrderRecord;
  shipping: OrderPrivateShippingInfo;
  tracking: ShipmentTrackingRecord;
}

export interface PaynowTransactionRecord {
  reference: string;
  userId: string;
  email: string;
  mode: PaynowPaymentMode;
  phone?: string;
  amount: number;
  currency: string;
  pollUrl: string;
  redirectUrl?: string;
  instructions?: string;
  status: string;
  paid: boolean;
  paynowReference?: string;
  consumed: boolean;
  orderNumber?: string;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface WooSyncState {
  autoSyncOrders: boolean;
  lastSyncAt: string | null;
  lastSyncDirection: 'pull_products' | 'push_products' | 'pull_orders' | 'webhook' | null;
  lastError: string | null;
  productLinks: Record<string, number>;
  orderLinks: Record<string, number>;
  storeUrl?: string;
  consumerKey?: string;
  consumerSecret?: string;
  webhookSecret?: string;
}

export interface PaynowSavedConfig {
  integrationId?: string;
  integrationKey?: string;
}

interface StoreData {
  superuser: StoredSuperuserRecord | null;
  users: StoredUserRecord[];
  customRightsProfiles: RightsProfileDefinition[];
  createdProducts: Product[];
  productPatches: Record<string, ProductVariantPatch>;
  deletedProductIds: string[];
  stockAlarms: StockAlarm[];
  orders: PersistedOrderEntry[];
  commerceConfig: StoreCommerceConfig;
  syncLogs: SyncLogEntry[];
  paynowTransactions: PaynowTransactionRecord[];
  wooSync: WooSyncState;
  paynowConfig?: PaynowSavedConfig;
}

export interface VerifiedTokenPayload {
  sub: string;
  role: AccountRole;
  username: string;
  jti: string;
  exp: number;
}

const ALL_SIZES: GarmentSize[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.resolve(DATA_DIR, 'store.json');

// Ephemeral high-entropy key when AUTH_SESSION_SECRET is not provided in environment
const SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const revokedTokenIds = new Set<string>();

function ensureConfinedPath(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Unsafe storage path rejected');
  }
  return resolved;
}

function getDefaultCommerceConfig(): StoreCommerceConfig {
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
    itemsCount: 6,
  };
}

function getDefaultWooSyncState(): WooSyncState {
  return {
    autoSyncOrders: true,
    lastSyncAt: null,
    lastSyncDirection: null,
    lastError: null,
    productLinks: {},
    orderLinks: {},
  };
}

function createInitialStore(): StoreData {
  return {
    superuser: null,
    users: [],
    customRightsProfiles: [],
    createdProducts: [],
    productPatches: {},
    deletedProductIds: [],
    stockAlarms: [],
    orders: [],
    commerceConfig: getDefaultCommerceConfig(),
    syncLogs: [],
    paynowTransactions: [],
    wooSync: getDefaultWooSyncState(),
    paynowConfig: {},
  };
}

function readStore(): StoreData {
  const target = ensureConfinedPath(STORE_FILE);
  if (!fs.existsSync(target)) {
    return createInitialStore();
  }
  try {
    const raw = fs.readFileSync(target, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    const normalizedProducts: Product[] = Array.isArray(parsed.createdProducts)
      ? parsed.createdProducts.map((p) => {
          const record = p as Product & { shopifyId?: string };
          const { shopifyId: _legacy, ...rest } = record;
          return {
            ...rest,
            skuCode: record.skuCode || `OFF-SKU-${record.id.slice(-5).toUpperCase()}`,
          };
        })
      : [];
    const normalizedOrders: PersistedOrderEntry[] = Array.isArray(parsed.orders)
      ? parsed.orders.map((entry) => {
          const ord = entry.order as CustomerOrderRecord & { shopifyOrderRef?: string };
          const trk = entry.tracking as ShipmentTrackingRecord & { shopifyOrderRef?: string };
          const legacyRef = ord.shopifyOrderRef || trk.shopifyOrderRef || `OF-REF-${ord.orderNumber}`;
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
          return {
            ...entry,
            order: {
              ...restOrd,
              orderRef: restOrd.orderRef || legacyRef,
              paymentMethod,
            },
            tracking: {
              ...restTrk,
              orderRef: restTrk.orderRef || legacyRef,
            },
          };
        })
      : [];
    return {
      superuser: parsed.superuser ?? null,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      customRightsProfiles: Array.isArray(parsed.customRightsProfiles)
        ? parsed.customRightsProfiles
        : [],
      createdProducts: normalizedProducts,
      productPatches:
        parsed.productPatches && typeof parsed.productPatches === 'object'
          ? parsed.productPatches
          : {},
      deletedProductIds: Array.isArray(parsed.deletedProductIds) ? parsed.deletedProductIds : [],
      stockAlarms: Array.isArray(parsed.stockAlarms) ? parsed.stockAlarms : [],
      orders: normalizedOrders,
      commerceConfig: parsed.commerceConfig
        ? { ...getDefaultCommerceConfig(), ...parsed.commerceConfig }
        : getDefaultCommerceConfig(),
      syncLogs: Array.isArray(parsed.syncLogs) ? parsed.syncLogs : [],
      paynowTransactions: Array.isArray(parsed.paynowTransactions) ? parsed.paynowTransactions : [],
      wooSync:
        parsed.wooSync && typeof parsed.wooSync === 'object'
          ? {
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
            }
          : getDefaultWooSyncState(),
      paynowConfig:
        parsed.paynowConfig && typeof parsed.paynowConfig === 'object'
          ? {
              integrationId:
                typeof parsed.paynowConfig.integrationId === 'string'
                  ? parsed.paynowConfig.integrationId.trim()
                  : undefined,
              integrationKey:
                typeof parsed.paynowConfig.integrationKey === 'string'
                  ? parsed.paynowConfig.integrationKey.trim()
                  : undefined,
            }
          : {},
    };
  } catch {
    return createInitialStore();
  }
}

function writeStore(data: StoreData): void {
  const target = ensureConfinedPath(STORE_FILE);
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  const tmpFile = ensureConfinedPath(path.join(DATA_DIR, `store.${process.pid}.tmp`));
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, target);
}

export function hashPassword(password: string): { salt: string; passwordHash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, passwordHash };
}

export function verifyPassword(password: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifySecretConstantTime(input: string, secret: string): boolean {
  const digestA = crypto.createHash('sha256').update(input).digest();
  const digestB = crypto.createHash('sha256').update(secret).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function getConfiguredSuperuserUsername(): string {
  const raw = (process.env.SUPERUSER_USERNAME || 'ndlovumtha').trim().toLowerCase();
  return /^[a-z0-9._-]{3,32}$/.test(raw) ? raw : 'ndlovumtha';
}

export function isEnvSuperuserConfigured(): boolean {
  return Boolean(process.env.SUPERUSER_PASSWORD && process.env.SUPERUSER_PASSWORD.trim().length > 0);
}

export function getBootstrapStatus(): {
  needsSuperuserClaim: boolean;
  suggestedUsername: string;
  envConfigured: boolean;
} {
  const envConfigured = isEnvSuperuserConfigured();
  const store = readStore();
  return {
    needsSuperuserClaim: !envConfigured && !store.superuser,
    suggestedUsername: getConfiguredSuperuserUsername(),
    envConfigured,
  };
}

export function issueSessionToken(account: SessionAccount): string {
  const payload: VerifiedTokenPayload = {
    sub: account.id,
    role: account.role,
    username: account.username,
    jti: crypto.randomUUID(),
    exp: Date.now() + 24 * 60 * 60 * 1000,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function revokeSessionToken(token: string): void {
  const verified = verifySessionToken(token);
  if (verified) {
    revokedTokenIds.add(verified.jti);
  }
}

export function verifySessionToken(token: string): VerifiedTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encodedPayload, providedSig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(encodedPayload)
      .digest('base64url');
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as VerifiedTokenPayload;
    if (!payload.sub || !payload.role || !payload.exp || payload.exp < Date.now()) {
      return null;
    }
    if (revokedTokenIds.has(payload.jti)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function normalizeStaffPermissions(raw: unknown): StaffPermission[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<string>(ALL_STAFF_PERMISSIONS);
  const deduped: StaffPermission[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && valid.has(item) && !deduped.includes(item as StaffPermission)) {
      deduped.push(item as StaffPermission);
    }
  }
  return deduped;
}

function resolveProfileLabel(permissions: StaffPermission[], requestedLabel?: string): string {
  const clean = (requestedLabel || '').trim().slice(0, 64);
  if (clean) return clean;
  if (permissions.length === 0) return 'Unassigned (No Access)';
  if (permissions.length === ALL_STAFF_PERMISSIONS.length) return 'Full Operations Staff';
  const matchedBuiltIn = DEFAULT_RIGHTS_PROFILES.find(
    (p) =>
      p.permissions.length === permissions.length &&
      p.permissions.every((reqPerm) => permissions.includes(reqPerm))
  );
  return matchedBuiltIn ? matchedBuiltIn.name : 'Custom Rights Profile';
}

function toSessionAccount(
  user: StoredUserRecord | StoredSuperuserRecord
): SessionAccount {
  if (user.role === 'superuser') {
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      role: 'superuser',
      active: user.active,
      createdAt: user.createdAt,
      permissions: [...ALL_STAFF_PERMISSIONS],
      rightsProfileName: 'Superuser (Unrestricted)',
    };
  }
  if (user.role === 'staff') {
    const permissions = normalizeStaffPermissions(user.permissions);
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      role: 'staff',
      active: user.active,
      createdAt: user.createdAt,
      permissions,
      rightsProfileName: resolveProfileLabel(permissions, user.rightsProfileName),
    };
  }
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    role: 'customer',
    active: user.active,
    createdAt: user.createdAt,
    permissions: [],
  };
}

function getEnvSuperuserAccount(): SessionAccount {
  const username = getConfiguredSuperuserUsername();
  return {
    id: `superuser-${username}`,
    username,
    email: `${username}@offsideapparel.internal`,
    fullName: 'Superuser Operations Lead',
    role: 'superuser',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    permissions: [...ALL_STAFF_PERMISSIONS],
    rightsProfileName: 'Superuser (Unrestricted)',
  };
}

export function getAccountById(userId: string): SessionAccount | null {
  const envUsername = getConfiguredSuperuserUsername();
  if (isEnvSuperuserConfigured() && userId === `superuser-${envUsername}`) {
    return getEnvSuperuserAccount();
  }
  const store = readStore();
  if (store.superuser && store.superuser.id === userId) {
    return store.superuser.active ? toSessionAccount(store.superuser) : null;
  }
  const found = store.users.find((u) => u.id === userId);
  if (!found || !found.active) return null;
  return toSessionAccount(found);
}

export function claimSuperuserAccount(params: {
  username: string;
  password: string;
  fullName?: string;
  email?: string;
}): { user: SessionAccount; token: string } {
  if (isEnvSuperuserConfigured()) {
    throw new HttpError(409, 'Superuser credentials are already configured in server environment.');
  }
  const store = readStore();
  if (store.superuser) {
    throw new HttpError(409, 'Superuser account has already been claimed.');
  }

  const expectedUsername = getConfiguredSuperuserUsername();
  const cleanUsername = (params.username || '').trim().toLowerCase();
  if (cleanUsername !== expectedUsername) {
    throw new HttpError(400, `Superuser username must be "${expectedUsername}".`);
  }
  const password = params.password || '';
  if (password.length < 8 || password.length > 128) {
    throw new HttpError(400, 'Superuser password must be between 8 and 128 characters.');
  }

  const cleanEmail = (params.email || `${expectedUsername}@offsideapparel.internal`)
    .trim()
    .toLowerCase();
  const cleanName = (params.fullName || 'Superuser Operations Lead').trim().slice(0, 80);

  const { salt, passwordHash } = hashPassword(password);
  const superuser: StoredSuperuserRecord = {
    id: `superuser-${expectedUsername}`,
    username: expectedUsername,
    email: cleanEmail,
    fullName: cleanName || 'Superuser Operations Lead',
    role: 'superuser',
    passwordHash,
    salt,
    active: true,
    createdAt: new Date().toISOString(),
  };

  store.superuser = superuser;
  appendLogInternal(
    store,
    'SUPERUSER_INITIALIZED',
    `Superuser account @${expectedUsername} initialized.`,
    'success'
  );
  writeStore(store);

  const sessionUser = toSessionAccount(superuser);
  return { user: sessionUser, token: issueSessionToken(sessionUser) };
}

export function authenticateUser(params: {
  identifier: string;
  password: string;
}): { user: SessionAccount; token: string } {
  const cleanId = (params.identifier || '').trim().toLowerCase();
  const password = params.password || '';
  if (!cleanId || !password) {
    throw new HttpError(400, 'Username/email and password are required.');
  }

  const expectedSuperUsername = getConfiguredSuperuserUsername();
  if (isEnvSuperuserConfigured()) {
    const envPass = (process.env.SUPERUSER_PASSWORD || '').trim();
    if (
      cleanId === expectedSuperUsername ||
      cleanId === `${expectedSuperUsername}@offsideapparel.internal`
    ) {
      if (verifySecretConstantTime(password, envPass)) {
        const account = getEnvSuperuserAccount();
        return { user: account, token: issueSessionToken(account) };
      }
      throw new HttpError(401, 'Invalid username/email or password.');
    }
  }

  const store = readStore();

  if (
    store.superuser &&
    (store.superuser.username.toLowerCase() === cleanId ||
      store.superuser.email.toLowerCase() === cleanId)
  ) {
    if (!verifyPassword(password, store.superuser.salt, store.superuser.passwordHash)) {
      throw new HttpError(401, 'Invalid username/email or password.');
    }
    const account = toSessionAccount(store.superuser);
    return { user: account, token: issueSessionToken(account) };
  }

  const matched = store.users.find(
    (u) => u.username.toLowerCase() === cleanId || u.email.toLowerCase() === cleanId
  );
  if (!matched || !verifyPassword(password, matched.salt, matched.passwordHash)) {
    throw new HttpError(401, 'Invalid username/email or password.');
  }
  if (!matched.active) {
    throw new HttpError(403, 'This account has been deactivated by an administrator.');
  }

  const account = toSessionAccount(matched);
  return { user: account, token: issueSessionToken(account) };
}

function validateUsername(raw: string): string {
  const clean = (raw || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(clean)) {
    throw new HttpError(
      400,
      'Username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.'
    );
  }
  return clean;
}

function validateEmail(raw: string): string {
  const clean = (raw || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) || clean.length > 160) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  return clean;
}

export function registerCustomerAccount(params: {
  username: string;
  email: string;
  fullName: string;
  password: string;
}): { user: SessionAccount; token: string } {
  const username = validateUsername(params.username);
  const email = validateEmail(params.email);
  const fullName = (params.fullName || '').trim().slice(0, 80);
  const password = params.password || '';

  if (fullName.length < 2) {
    throw new HttpError(400, 'Please enter your full name.');
  }
  if (password.length < 8 || password.length > 128) {
    throw new HttpError(400, 'Password must be at least 8 characters long.');
  }

  const reservedUsernames = new Set([getConfiguredSuperuserUsername(), 'ndlovumtha', 'superuser', 'admin']);
  if (reservedUsernames.has(username)) {
    throw new HttpError(409, 'That username is reserved.');
  }

  const store = readStore();
  if (
    store.superuser?.email.toLowerCase() === email ||
    store.users.some((u) => u.username.toLowerCase() === username || u.email.toLowerCase() === email)
  ) {
    throw new HttpError(409, 'An account with that username or email already exists.');
  }

  const { salt, passwordHash } = hashPassword(password);
  const customer: StoredUserRecord = {
    id: `cust-${crypto.randomUUID()}`,
    username,
    email,
    fullName,
    role: 'customer',
    passwordHash,
    salt,
    active: true,
    createdAt: new Date().toISOString(),
  };

  store.users.push(customer);
  writeStore(store);

  const sessionUser = toSessionAccount(customer);
  return { user: sessionUser, token: issueSessionToken(sessionUser) };
}

// ================= STAFF MANAGEMENT & USER RIGHTS PROFILES (SUPERUSER ONLY) =================

function toStaffSummary(u: StoredUserRecord): StaffMemberSummary {
  const permissions = normalizeStaffPermissions(u.permissions);
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    fullName: u.fullName,
    role: 'staff',
    active: u.active,
    createdAt: u.createdAt,
    createdBy: u.createdBy,
    permissions,
    rightsProfileName: resolveProfileLabel(permissions, u.rightsProfileName),
  };
}

export function listStaffAccounts(): StaffMemberSummary[] {
  const store = readStore();
  return store.users
    .filter((u) => u.role === 'staff')
    .map(toStaffSummary)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function createStaffAccount(
  params: {
    username: string;
    email: string;
    fullName: string;
    password: string;
    permissions?: StaffPermission[];
    rightsProfileName?: string;
  },
  createdByUsername: string
): StaffMemberSummary {
  const username = validateUsername(params.username);
  const email = validateEmail(params.email);
  const fullName = (params.fullName || '').trim().slice(0, 80);
  const password = params.password || '';

  if (fullName.length < 2) {
    throw new HttpError(400, 'Staff full name is required.');
  }
  if (password.length < 8 || password.length > 128) {
    throw new HttpError(400, 'Staff password must be at least 8 characters long.');
  }
  if (username === getConfiguredSuperuserUsername() || username === 'ndlovumtha') {
    throw new HttpError(409, 'Cannot reuse the superuser username for a staff account.');
  }

  const store = readStore();
  if (
    store.superuser?.email.toLowerCase() === email ||
    store.users.some((u) => u.username.toLowerCase() === username || u.email.toLowerCase() === email)
  ) {
    throw new HttpError(409, 'Username or email is already in use.');
  }

  const permissions = normalizeStaffPermissions(params.permissions);
  const rightsProfileName = resolveProfileLabel(permissions, params.rightsProfileName);

  const { salt, passwordHash } = hashPassword(password);
  const staff: StoredUserRecord = {
    id: `staff-${crypto.randomUUID()}`,
    username,
    email,
    fullName,
    role: 'staff',
    passwordHash,
    salt,
    active: true,
    createdAt: new Date().toISOString(),
    createdBy: createdByUsername,
    permissions,
    rightsProfileName,
  };

  store.users.push(staff);
  appendLogInternal(
    store,
    'SUPERUSER_STAFF_CREATED',
    `Superuser @${createdByUsername} provisioned staff account @${username} with profile "${rightsProfileName}" (${permissions.length} rights).`,
    'success'
  );
  writeStore(store);

  return toStaffSummary(staff);
}

export function updateStaffAccount(
  staffId: string,
  updates: {
    active?: boolean;
    password?: string;
    fullName?: string;
    permissions?: StaffPermission[];
    rightsProfileName?: string;
  },
  actorUsername: string
): StaffMemberSummary {
  const store = readStore();
  const staff = store.users.find((u) => u.id === staffId && u.role === 'staff');
  if (!staff) {
    throw new HttpError(404, 'Staff account not found.');
  }

  if (typeof updates.active === 'boolean') {
    staff.active = updates.active;
  }
  if (typeof updates.fullName === 'string' && updates.fullName.trim().length >= 2) {
    staff.fullName = updates.fullName.trim().slice(0, 80);
  }
  if (typeof updates.password === 'string' && updates.password.length > 0) {
    if (updates.password.length < 8 || updates.password.length > 128) {
      throw new HttpError(400, 'Replacement password must be 8–128 characters.');
    }
    const { salt, passwordHash } = hashPassword(updates.password);
    staff.salt = salt;
    staff.passwordHash = passwordHash;
  }

  let rightsChanged = false;
  if (Array.isArray(updates.permissions)) {
    staff.permissions = normalizeStaffPermissions(updates.permissions);
    staff.rightsProfileName = resolveProfileLabel(
      staff.permissions,
      typeof updates.rightsProfileName === 'string' ? updates.rightsProfileName : undefined
    );
    rightsChanged = true;
  } else if (typeof updates.rightsProfileName === 'string' && updates.rightsProfileName.trim()) {
    staff.rightsProfileName = updates.rightsProfileName.trim().slice(0, 64);
    rightsChanged = true;
  }

  const currentPerms = normalizeStaffPermissions(staff.permissions);
  appendLogInternal(
    store,
    rightsChanged ? 'SUPERUSER_RIGHTS_ASSIGNED' : 'SUPERUSER_STAFF_UPDATED',
    rightsChanged
      ? `Superuser @${actorUsername} assigned profile "${staff.rightsProfileName}" to @${staff.username} (${currentPerms.join(', ') || 'no rights'}).`
      : `Superuser @${actorUsername} updated staff account @${staff.username} (active=${staff.active}).`,
    'info'
  );
  writeStore(store);
  return toStaffSummary(staff);
}

export function deleteStaffAccount(staffId: string, actorUsername: string): void {
  const store = readStore();
  const idx = store.users.findIndex((u) => u.id === staffId && u.role === 'staff');
  if (idx === -1) {
    throw new HttpError(404, 'Staff account not found.');
  }
  const removed = store.users[idx];
  store.users.splice(idx, 1);
  appendLogInternal(
    store,
    'SUPERUSER_STAFF_REMOVED',
    `Superuser @${actorUsername} removed staff account @${removed.username}.`,
    'warning'
  );
  writeStore(store);
}

export function listRightsProfiles(): RightsProfileDefinition[] {
  const store = readStore();
  const custom = store.customRightsProfiles.map((p) => ({
    ...p,
    permissions: normalizeStaffPermissions(p.permissions),
    builtIn: false,
  }));
  return [...DEFAULT_RIGHTS_PROFILES, ...custom];
}

export function createRightsProfile(
  params: { name: string; description?: string; permissions: StaffPermission[] },
  actorUsername: string
): RightsProfileDefinition {
  const cleanName = (params.name || '').trim().slice(0, 64);
  if (cleanName.length < 2) {
    throw new HttpError(400, 'Rights profile name must be at least 2 characters.');
  }
  const cleanPermissions = normalizeStaffPermissions(params.permissions);
  if (cleanPermissions.length === 0) {
    throw new HttpError(400, 'Select at least one operational right for a profile template.');
  }

  const store = readStore();
  const duplicate =
    DEFAULT_RIGHTS_PROFILES.some((p) => p.name.toLowerCase() === cleanName.toLowerCase()) ||
    store.customRightsProfiles.some((p) => p.name.toLowerCase() === cleanName.toLowerCase());
  if (duplicate) {
    throw new HttpError(409, `A user rights profile named "${cleanName}" already exists.`);
  }

  const created: RightsProfileDefinition = {
    id: `profile-custom-${crypto.randomUUID().slice(0, 8)}`,
    name: cleanName,
    description:
      (params.description || '').trim().slice(0, 180) ||
      `Custom employee rights profile (${cleanPermissions.length} assigned rights).`,
    permissions: cleanPermissions,
    builtIn: false,
  };

  store.customRightsProfiles.push(created);
  appendLogInternal(
    store,
    'SUPERUSER_RIGHTS_PROFILE_CREATED',
    `Superuser @${actorUsername} saved user rights profile "${created.name}" (${cleanPermissions.join(', ')}).`,
    'success'
  );
  writeStore(store);
  return created;
}

export function deleteRightsProfile(profileId: string, actorUsername: string): void {
  if (DEFAULT_RIGHTS_PROFILES.some((p) => p.id === profileId)) {
    throw new HttpError(400, 'Built-in standard rights profiles cannot be deleted.');
  }
  const store = readStore();
  const idx = store.customRightsProfiles.findIndex((p) => p.id === profileId);
  if (idx === -1) {
    throw new HttpError(404, 'Custom rights profile not found.');
  }
  const [removed] = store.customRightsProfiles.splice(idx, 1);
  appendLogInternal(
    store,
    'SUPERUSER_RIGHTS_PROFILE_DELETED',
    `Superuser @${actorUsername} removed custom rights profile "${removed.name}".`,
    'warning'
  );
  writeStore(store);
}

// ================= STORE CATALOG, STOCK ALARMS & ORDERS =================

function appendLogInternal(
  store: StoreData,
  event: string,
  details: string,
  status: 'success' | 'info' | 'warning'
): void {
  store.syncLogs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    event: event.slice(0, 120),
    details: details.slice(0, 500),
    status,
  });
  if (store.syncLogs.length > 40) {
    store.syncLogs = store.syncLogs.slice(0, 40);
  }
}

function maybeEmitStockAlarm(
  store: StoreData,
  params: {
    productId: string;
    productTitle: string;
    totalQty: number;
    floor: number;
    ceiling: number;
    recipientEmail: string;
  }
): void {
  const { productId, productTitle, totalQty, floor, ceiling, recipientEmail } = params;
  let alarmType: StockAlarmType | null = null;
  let threshold = floor;
  let message = '';

  if (totalQty === 0) {
    alarmType = 'OUT_OF_STOCK';
    threshold = floor;
    message = `CRITICAL STOCKOUT: ${productTitle} has 0 units remaining (Floor: ${floor}).`;
  } else if (totalQty <= floor) {
    alarmType = 'BELOW_FLOOR';
    threshold = floor;
    message = `FLOOR BREACH ALARM: ${productTitle} dropped to ${totalQty} units (Floor: ${floor}).`;
  } else if (totalQty >= ceiling) {
    alarmType = 'ABOVE_CEILING';
    threshold = ceiling;
    message = `CEILING BREACH ALARM: ${productTitle} reached ${totalQty} units (Ceiling: ${ceiling}).`;
  }

  if (!alarmType) return;

  store.stockAlarms.unshift({
    id: `alarm-${productId.slice(0, 32)}-${Date.now()}`,
    productId,
    productTitle,
    alarmType,
    triggerScope: 'total',
    currentQuantity: totalQty,
    threshold,
    acknowledged: false,
    recipientEmail,
    message,
    createdAtMillis: Date.now(),
  });
  if (store.stockAlarms.length > 60) {
    store.stockAlarms = store.stockAlarms.slice(0, 60);
  }
}

export function isBlockedPrivateHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }

  // Block private IPv4 ranges & cloud metadata IP
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

export const DEFAULT_PUBLIC_WOO_STORE_URL = 'https://store.offsideapparell.com';

export function parseValidatedWooBaseUrl(
  rawUrl: string
): { apiBase: string; host: string } | null {
  let cleaned = rawUrl.trim().replace(/^['"]+|['"]+$/g, '').trim();
  if (!cleaned) return null;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(cleaned)) {
    cleaned = `https://${cleaned}`;
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || isBlockedPrivateHost(parsed.hostname)) {
      return null;
    }
    const cleanPath = parsed.pathname
      .replace(/\/+$/, '')
      .replace(/\/wp-json(?:\/wc\/(?:v\d+|store\/v\d+))?$/i, '');
    return {
      apiBase: `${parsed.origin}${cleanPath}`,
      host: parsed.host,
    };
  } catch {
    return null;
  }
}

export function getEffectiveWooCredentialsConfig(): {
  storeUrl: string;
  consumerKey: string;
  consumerSecret: string;
  webhookSecret: string;
  credentialSource: 'env' | 'saved' | 'none';
} {
  const store = readStore();
  const saved = store.wooSync;
  const envUrl = (process.env.WOOCOMMERCE_STORE_URL || '').trim();
  const envKey = (process.env.WOOCOMMERCE_CONSUMER_KEY || '').trim();
  const envSecret = (process.env.WOOCOMMERCE_CONSUMER_SECRET || '').trim();
  const envWebhook = (process.env.WOOCOMMERCE_WEBHOOK_SECRET || '').trim();

  const savedUrl = (saved.storeUrl || '').trim();
  const savedKey = (saved.consumerKey || '').trim();
  const savedSecret = (saved.consumerSecret || '').trim();
  const savedWebhook = (saved.webhookSecret || '').trim();

  const fallbackPublicUrl = (process.env.DEFAULT_WOOCOMMERCE_STORE_URL || DEFAULT_PUBLIC_WOO_STORE_URL).trim();
  const storeUrl = envUrl || savedUrl || fallbackPublicUrl;
  const consumerKey = envKey || savedKey;
  const consumerSecret = envSecret || savedSecret;
  const webhookSecret = envWebhook || savedWebhook;

  const credentialSource: 'env' | 'saved' | 'none' =
    envKey && envSecret
      ? 'env'
      : savedKey && savedSecret
      ? 'saved'
      : 'none';

  return {
    storeUrl,
    consumerKey,
    consumerSecret,
    webhookSecret,
    credentialSource,
  };
}

export function saveWooCredentialsOnServer(
  params: {
    storeUrl?: string;
    consumerKey?: string;
    consumerSecret?: string;
    webhookSecret?: string;
  },
  actorLabel: string
): WooSyncState {
  const store = readStore();
  const nextUrl =
    params.storeUrl !== undefined ? params.storeUrl.trim().slice(0, 300) : store.wooSync.storeUrl;
  if (nextUrl) {
    const parsed = parseValidatedWooBaseUrl(nextUrl);
    if (!parsed) {
      throw new HttpError(
        400,
        'WooCommerce Store URL must be a valid public HTTPS domain (e.g. https://store.offsideapparell.com).'
      );
    }
  }
  const nextKey =
    params.consumerKey !== undefined
      ? params.consumerKey.trim().slice(0, 200)
      : store.wooSync.consumerKey;
  const nextSecret =
    params.consumerSecret !== undefined
      ? params.consumerSecret.trim().slice(0, 200)
      : store.wooSync.consumerSecret;
  const nextWebhook =
    params.webhookSecret !== undefined
      ? params.webhookSecret.trim().slice(0, 200)
      : store.wooSync.webhookSecret;

  store.wooSync = {
    ...store.wooSync,
    storeUrl: nextUrl || undefined,
    consumerKey: nextKey || undefined,
    consumerSecret: nextSecret || undefined,
    webhookSecret: nextWebhook || undefined,
    lastError: null,
  };
  appendLogInternal(
    store,
    'WOO_CREDENTIALS_UPDATED',
    `${actorLabel} updated server WooCommerce API connection settings.`,
    'info'
  );
  writeStore(store);
  return store.wooSync;
}

export function getEffectivePaynowCredentialsConfig(): {
  integrationId: string;
  integrationKey: string;
  credentialSource: 'env' | 'saved' | 'none';
} {
  const store = readStore();
  const envId = (process.env.PAYNOW_INTEGRATION_ID || '').trim();
  const envKey = (process.env.PAYNOW_INTEGRATION_KEY || '').trim();
  const savedId = (store.paynowConfig?.integrationId || '').trim();
  const savedKey = (store.paynowConfig?.integrationKey || '').trim();

  if (envId && envKey) {
    return { integrationId: envId, integrationKey: envKey, credentialSource: 'env' };
  }
  if (savedId && savedKey) {
    return { integrationId: savedId, integrationKey: savedKey, credentialSource: 'saved' };
  }
  return { integrationId: '', integrationKey: '', credentialSource: 'none' };
}

export function savePaynowCredentialsOnServer(
  params: { integrationId: string; integrationKey: string },
  actorLabel: string
): void {
  const integrationId = String(params.integrationId || '').trim().slice(0, 64);
  const integrationKey = String(params.integrationKey || '').trim().slice(0, 128);
  if (!integrationId || !integrationKey) {
    throw new HttpError(400, 'Both Paynow Integration ID and Integration Key are required.');
  }
  const store = readStore();
  store.paynowConfig = { integrationId, integrationKey };
  appendLogInternal(
    store,
    'PAYNOW_CREDENTIALS_UPDATED',
    `${actorLabel} updated Paynow Zimbabwe integration credentials.`,
    'info'
  );
  writeStore(store);
}

export function getPublicStoreOverlay(): {
  createdProducts: Product[];
  productPatches: Record<string, ProductVariantPatch>;
  deletedProductIds: string[];
  commerceConfig: StoreCommerceConfig;
  wooLinkedProductIds: string[];
  wooConfigured: boolean;
  wooStoreHost: string | null;
  wooLastSyncAt: string | null;
} {
  const store = readStore();
  const creds = getEffectiveWooCredentialsConfig();
  const parsedWoo = creds.storeUrl ? parseValidatedWooBaseUrl(creds.storeUrl) : null;
  const wooStoreHost = parsedWoo?.host ?? null;
  const hasWooCreds = Boolean(wooStoreHost && creds.consumerKey && creds.consumerSecret);
  const linkedSet = new Set<string>(Object.keys(store.wooSync.productLinks || {}));
  for (const prod of store.createdProducts) {
    if (prod.id.startsWith('offside-woo-')) {
      linkedSet.add(prod.id);
    }
  }
  return {
    createdProducts: store.createdProducts,
    productPatches: store.productPatches,
    deletedProductIds: store.deletedProductIds,
    commerceConfig: store.commerceConfig,
    wooLinkedProductIds: Array.from(linkedSet),
    wooConfigured: Boolean(hasWooCreds || wooStoreHost),
    wooStoreHost,
    wooLastSyncAt: store.wooSync.lastSyncAt,
  };
}

export function getOperationsSnapshot(requester: SessionAccount): {
  orders: CustomerOrderRecord[];
  stockAlarms: StockAlarm[];
  commerceConfig: StoreCommerceConfig | null;
  syncLogs: SyncLogEntry[];
} {
  const store = readStore();
  const isSuper = requester.role === 'superuser';
  const perms = normalizeStaffPermissions(requester.permissions);

  const canOrders =
    isSuper || perms.includes('view_dispatch_orders') || perms.includes('execute_order_dispatch');
  const canAlarms =
    isSuper || perms.includes('view_stock_alarms') || perms.includes('manage_stock_thresholds');
  const canIntegrations = isSuper || perms.includes('manage_integrations');

  return {
    orders: canOrders
      ? store.orders.map((entry) => entry.order).sort((a, b) => b.createdAtMillis - a.createdAtMillis)
      : [],
    stockAlarms: canAlarms
      ? store.stockAlarms.sort((a, b) => b.createdAtMillis - a.createdAtMillis)
      : [],
    commerceConfig: canIntegrations ? store.commerceConfig : null,
    syncLogs: canIntegrations ? store.syncLogs : [],
  };
}

function cleanCategory(raw: unknown): string {
  return String(raw ?? '').trim().slice(0, 60);
}

function cleanSizingType(raw: unknown): SizingType {
  if (typeof raw === 'string' && ALL_SIZING_TYPES.includes(raw as SizingType)) {
    return raw as SizingType;
  }
  return 'apparel_alpha';
}

function cleanSizesList(raw: unknown): GarmentSize[] {
  if (!Array.isArray(raw)) return ['M', 'L'];
  const cleaned = raw
    .map((s) => String(s ?? '').trim().slice(0, 20))
    .filter((s) => s.length >= 1);
  return cleaned.length > 0 ? Array.from(new Set(cleaned)).slice(0, 16) : ['M'];
}

export function createProductOnServer(
  input: Omit<Product, 'id' | 'skuCode' | 'handle'>,
  actor: SessionAccount
): Product {
  const category = cleanCategory(input.category);
  if (category.length < 2) {
    throw new HttpError(400, 'Product category must be at least 2 characters.');
  }

  const store = readStore();
  const sizes = cleanSizesList(input.sizes);
  const sizingType = cleanSizingType(input.sizingType);

  const stockBySize: Partial<Record<GarmentSize, number>> = {};
  for (const sz of sizes) {
    stockBySize[sz] = Math.max(0, Math.min(100000, Math.floor(Number(input.stockBySize?.[sz] ?? 0))));
  }
  const totalQty = sizes.reduce((sum, sz) => sum + (stockBySize[sz] ?? 0), 0);
  const floor = Math.max(0, Math.floor(Number(input.stockFloor ?? 10)));
  const ceiling = Math.max(Math.max(1, floor), Math.floor(Number(input.stockCeiling ?? 80)));

  const handleBase = (input.title || 'offside-item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  const created: Product = {
    ...input,
    category,
    sizingType,
    id: `offside-srv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    skuCode: `OFF-SKU-${Math.floor(10000 + Math.random() * 90000)}`,
    handle: handleBase || 'offside-item',
    sizes,
    colors:
      Array.isArray(input.colors) && input.colors.length > 0
        ? input.colors.slice(0, 6)
        : [{ name: 'Pitch Carbon', hex: '#0F1115' }],
    stockBySize,
    inventoryQuantity: totalQty,
    inStock: totalQty > 0,
    stockFloor: floor,
    stockCeiling: ceiling,
  };

  store.createdProducts.unshift(created);
  appendLogInternal(
    store,
    'OPS_PRODUCT_CREATED',
    `@${actor.username} (${actor.role}) published "${created.title}" [${created.category} · ${sizingType}] (Stock: ${totalQty}, F:${floor}/C:${ceiling}).`,
    'success'
  );
  maybeEmitStockAlarm(store, {
    productId: created.id,
    productTitle: created.title,
    totalQty,
    floor,
    ceiling,
    recipientEmail: actor.email,
  });
  writeStore(store);
  return created;
}

export function updateProductVariantsOnServer(
  productId: string,
  baseProduct: Product | undefined,
  updates: ProductVariantPatch,
  actor: SessionAccount
): void {
  let nextCategory: string | undefined;
  if (updates.category !== undefined) {
    nextCategory = cleanCategory(updates.category);
    if (nextCategory.length < 2) {
      throw new HttpError(400, 'Product category must be at least 2 characters.');
    }
  }

  const store = readStore();
  const createdIdx = store.createdProducts.findIndex((p) => p.id === productId);
  const current = createdIdx > -1 ? store.createdProducts[createdIdx] : baseProduct;

  const sizes = updates.sizes ? cleanSizesList(updates.sizes) : cleanSizesList(current?.sizes ?? ['M', 'L']);
  const sizingType =
    updates.sizingType !== undefined
      ? cleanSizingType(updates.sizingType)
      : current?.sizingType;
  const stockBySize = updates.stockBySize ?? current?.stockBySize ?? {};
  const totalQty = sizes.reduce((sum, sz) => sum + Math.max(0, Math.floor(Number(stockBySize[sz] ?? 0))), 0);
  const floor = Math.max(0, Math.floor(updates.stockFloor ?? current?.stockFloor ?? 10));
  const ceiling = Math.max(Math.max(1, floor), Math.floor(updates.stockCeiling ?? current?.stockCeiling ?? 80));

  if (createdIdx > -1) {
    store.createdProducts[createdIdx] = {
      ...store.createdProducts[createdIdx],
      category: nextCategory ?? store.createdProducts[createdIdx].category,
      sizingType: sizingType ?? store.createdProducts[createdIdx].sizingType,
      sizes,
      colors: updates.colors ?? store.createdProducts[createdIdx].colors,
      stockBySize,
      inventoryQuantity: totalQty,
      inStock: totalQty > 0,
      stockFloor: floor,
      stockCeiling: ceiling,
      price: updates.price ?? store.createdProducts[createdIdx].price,
      compareAtPrice: updates.compareAtPrice ?? store.createdProducts[createdIdx].compareAtPrice,
    };
  } else {
    store.productPatches[productId] = {
      ...store.productPatches[productId],
      ...updates,
      category: nextCategory ?? store.productPatches[productId]?.category,
      sizingType: sizingType ?? store.productPatches[productId]?.sizingType,
      sizes,
      stockBySize,
      stockFloor: floor,
      stockCeiling: ceiling,
    };
  }

  const title = current?.title || productId;
  appendLogInternal(
    store,
    'OPS_VARIANT_STOCK_UPDATED',
    `@${actor.username} updated ${title}: ${totalQty} units across [${sizes.join(', ')}] (F:${floor}/C:${ceiling}).`,
    'info'
  );
  maybeEmitStockAlarm(store, {
    productId,
    productTitle: title,
    totalQty,
    floor,
    ceiling,
    recipientEmail: actor.email,
  });
  writeStore(store);
}

export function deleteProductOnServer(productId: string, actor: SessionAccount): void {
  const store = readStore();
  const createdIdx = store.createdProducts.findIndex((p) => p.id === productId);
  if (createdIdx > -1) {
    store.createdProducts.splice(createdIdx, 1);
  }
  if (!store.deletedProductIds.includes(productId)) {
    store.deletedProductIds.push(productId);
  }
  delete store.productPatches[productId];
  appendLogInternal(
    store,
    'OPS_PRODUCT_REMOVED',
    `@${actor.username} removed SKU ${productId} from catalog.`,
    'warning'
  );
  writeStore(store);
}

export function sendStockAlarmOnServer(
  params: {
    productId: string;
    productTitle: string;
    alarmType: StockAlarmType;
    triggerScope: 'total' | 'size';
    size?: GarmentSize;
    currentQuantity: number;
    threshold: number;
    recipientEmail: string;
    message: string;
  },
  actor: SessionAccount
): StockAlarm {
  const store = readStore();
  const alarm: StockAlarm = {
    id: `alarm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    productId: params.productId,
    productTitle: params.productTitle.slice(0, 120),
    alarmType: params.alarmType,
    triggerScope: params.triggerScope,
    size: params.size,
    currentQuantity: Math.max(0, Math.floor(params.currentQuantity)),
    threshold: Math.max(0, Math.floor(params.threshold)),
    acknowledged: false,
    recipientEmail: (params.recipientEmail || actor.email).slice(0, 160),
    message: params.message.slice(0, 500),
    createdAtMillis: Date.now(),
  };
  store.stockAlarms.unshift(alarm);
  appendLogInternal(
    store,
    `STOCK_ALARM_${alarm.alarmType}`,
    `${alarm.message} Sent by @${actor.username} to ${alarm.recipientEmail}.`,
    'warning'
  );
  writeStore(store);
  return alarm;
}

export function acknowledgeAlarmOnServer(alarmId: string): void {
  const store = readStore();
  const alarm = store.stockAlarms.find((a) => a.id === alarmId);
  if (alarm) {
    alarm.acknowledged = true;
    writeStore(store);
  }
}

export function deleteAlarmOnServer(alarmId: string): void {
  const store = readStore();
  store.stockAlarms = store.stockAlarms.filter((a) => a.id !== alarmId);
  writeStore(store);
}

export function getStoredCommerceConfig(): StoreCommerceConfig {
  const store = readStore();
  return store.commerceConfig;
}

export function saveCommerceConfigOnServer(
  cfg: Partial<StoreCommerceConfig>,
  actor: SessionAccount
): StoreCommerceConfig {
  const store = readStore();
  const cur = store.commerceConfig;
  const currency: StoreCommerceConfig['currency'] =
    cfg.currency === 'EUR' || cfg.currency === 'GBP' ? cfg.currency : 'USD';

  const updated: StoreCommerceConfig = {
    storeName: String(cfg.storeName ?? cur.storeName).trim().slice(0, 120) || 'Offside Apparell',
    currency,
    taxRatePercent: Math.max(0, Math.min(30, Number(cfg.taxRatePercent ?? cur.taxRatePercent))),
    expressShippingFee: Math.max(
      0,
      Math.min(500, Math.round(Number(cfg.expressShippingFee ?? cur.expressShippingFee)))
    ),
    standardShippingFee: Math.max(
      0,
      Math.min(500, Math.round(Number(cfg.standardShippingFee ?? cur.standardShippingFee)))
    ),
    freeShippingThreshold: Math.max(
      0,
      Math.min(5000, Math.round(Number(cfg.freeShippingThreshold ?? cur.freeShippingThreshold)))
    ),
    autoDeductStock:
      typeof cfg.autoDeductStock === 'boolean' ? cfg.autoDeductStock : cur.autoDeductStock,
    syncStatus: 'synced',
    lastAuditAt: cfg.lastAuditAt ?? cur.lastAuditAt ?? new Date().toISOString(),
    itemsCount: Math.max(0, Math.floor(Number(cfg.itemsCount ?? cur.itemsCount))),
  };

  store.commerceConfig = updated;
  appendLogInternal(
    store,
    'COMMERCE_SETTINGS_SAVED',
    `@${actor.username} updated store pricing (${updated.storeName} · Tax ${updated.taxRatePercent}% · Express $${updated.expressShippingFee} · Free Std >= $${updated.freeShippingThreshold}).`,
    'info'
  );
  writeStore(store);
  return updated;
}

export function runCommerceAuditOnServer(
  currentProducts: Product[],
  actor: SessionAccount
): {
  auditedCount: number;
  alertsTriggered: number;
  message: string;
  commerceConfig: StoreCommerceConfig;
} {
  const store = readStore();
  let auditedCount = 0;
  let alertsTriggered = 0;

  for (const p of currentProducts) {
    if (!p || !p.id) continue;
    auditedCount += 1;
    const sizes = p.sizes && p.sizes.length > 0 ? p.sizes : ['M'];
    const stockMap = p.stockBySize || {};
    const totalQty =
      Object.keys(stockMap).length > 0
        ? sizes.reduce((sum, sz) => sum + Math.max(0, Math.floor(Number(stockMap[sz] ?? 0))), 0)
        : Math.max(0, Math.floor(Number(p.inventoryQuantity ?? 0)));
    const floor = Math.max(0, Math.floor(Number(p.stockFloor ?? 10)));
    const ceiling = Math.max(Math.max(1, floor), Math.floor(Number(p.stockCeiling ?? 80)));

    if (totalQty === 0 || totalQty <= floor || totalQty >= ceiling) {
      maybeEmitStockAlarm(store, {
        productId: p.id,
        productTitle: p.title,
        totalQty,
        floor,
        ceiling,
        recipientEmail: actor.email || store.superuser?.email || 'ops@offsideapparel.internal',
      });
      alertsTriggered += 1;
    }
  }

  const nowIso = new Date().toISOString();
  store.commerceConfig = {
    ...store.commerceConfig,
    syncStatus: 'synced',
    lastAuditAt: nowIso,
    itemsCount: auditedCount || store.commerceConfig.itemsCount,
  };

  const message = `Audited ${auditedCount} internal catalog SKUs (${alertsTriggered} threshold alerts flagged). Storefront ledger synchronized.`;
  appendLogInternal(store, 'INTERNAL_COMMERCE_AUDIT', `@${actor.username}: ${message}`, 'success');
  writeStore(store);

  return {
    auditedCount,
    alertsTriggered,
    message,
    commerceConfig: store.commerceConfig,
  };
}

export function appendSyncLogOnServer(
  event: string,
  details: string,
  status: 'success' | 'info' | 'warning'
): void {
  const store = readStore();
  appendLogInternal(store, event, details, status);
  writeStore(store);
}

const KNOWN_PROMO_DISCOUNTS: Record<string, number> = {
  OLYMPIC20: 20,
  SQUADPRO: 25,
  STORMREADY: 15,
  FASTTRACK: 15,
  PRO15: 15,
  OLYMPIC: 15,
  ATHLETE2026: 15,
  PROATHLETE15: 15,
};

export function resolveAuthoritativeDiscountPercent(
  discountCode: string | undefined,
  fallbackPercent = 0
): number {
  const cleanCode = String(discountCode || '').trim().toUpperCase();
  if (cleanCode && cleanCode in KNOWN_PROMO_DISCOUNTS) {
    return KNOWN_PROMO_DISCOUNTS[cleanCode];
  }
  if (!cleanCode) return 0;
  return Math.max(0, Math.min(90, Number(fallbackPercent) || 0));
}

export function computeServerOrderTotals(params: {
  items: CartItem[];
  shippingMethod: 'express' | 'standard';
  discountCode?: string;
  discountPercentage?: number;
  currentProducts?: Product[];
}): {
  resolvedItems: {
    productId: string;
    title: string;
    price: number;
    size: string;
    color: string;
    quantity: number;
  }[];
  subtotal: number;
  discountPercentage: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  total: number;
  currency: StoreCommerceConfig['currency'];
} {
  const store = readStore();
  const cfg = store.commerceConfig;

  const catalogMap = new Map<string, { title: string; price: number }>();
  for (const base of INITIAL_PRODUCTS) {
    const patch = store.productPatches[base.id];
    catalogMap.set(base.id, {
      title: base.title,
      price: typeof patch?.price === 'number' ? patch.price : base.price,
    });
  }
  for (const created of store.createdProducts) {
    catalogMap.set(created.id, { title: created.title, price: created.price });
  }
  if (Array.isArray(params.currentProducts)) {
    for (const p of params.currentProducts) {
      if (p && p.id && !catalogMap.has(p.id) && Number(p.price) > 0 && Number(p.price) <= 100000) {
        catalogMap.set(p.id, { title: String(p.title || 'Garment'), price: Number(p.price) });
      }
    }
  }

  const resolvedItems = params.items.slice(0, 25).map((it) => {
    const productId = String(it.productId || '').slice(0, 128);
    const catalogEntry = catalogMap.get(productId);
    const unitPrice = catalogEntry
      ? catalogEntry.price
      : Math.max(1, Math.min(100000, Number(it.price) || 0));
    const title = catalogEntry
      ? catalogEntry.title.slice(0, 120)
      : String(it.title || 'Garment').slice(0, 120);
    return {
      productId,
      title,
      price: unitPrice,
      size: String(it.size || 'M').slice(0, 20),
      color: String(it.color || '').slice(0, 60),
      quantity: Math.max(1, Math.min(100, Math.floor(Number(it.quantity) || 1))),
    };
  });

  const rawSubtotal = resolvedItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const subtotal = Math.round(rawSubtotal * 100) / 100;
  const effectiveDiscount = resolveAuthoritativeDiscountPercent(
    params.discountCode,
    params.discountPercentage
  );
  const discountAmount = Math.round(subtotal * (effectiveDiscount / 100) * 100) / 100;
  const shippingAmount =
    params.shippingMethod === 'express'
      ? Math.round(cfg.expressShippingFee * 100) / 100
      : subtotal >= cfg.freeShippingThreshold
      ? 0
      : Math.round(cfg.standardShippingFee * 100) / 100;
  const taxableAmount = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);
  const taxAmount = Math.round(
    taxableAmount * (Math.max(0, Math.min(30, cfg.taxRatePercent)) / 100) * 100
  ) / 100;
  const total = Math.round((taxableAmount + shippingAmount + taxAmount) * 100) / 100;

  return {
    resolvedItems,
    subtotal,
    discountPercentage: effectiveDiscount,
    discountAmount,
    shippingAmount,
    taxAmount,
    total,
    currency: cfg.currency,
  };
}

export function savePaynowTransactionOnServer(tx: PaynowTransactionRecord): PaynowTransactionRecord {
  const store = readStore();
  store.paynowTransactions = [
    tx,
    ...store.paynowTransactions.filter((item) => item.reference !== tx.reference),
  ].slice(0, 200);
  writeStore(store);
  return tx;
}

export function getPaynowTransactionByReference(reference: string): PaynowTransactionRecord | null {
  const cleanRef = String(reference || '').trim();
  if (!cleanRef) return null;
  const store = readStore();
  return store.paynowTransactions.find((tx) => tx.reference === cleanRef) || null;
}

export function updatePaynowTransactionOnServer(
  reference: string,
  updates: Partial<PaynowTransactionRecord>
): PaynowTransactionRecord | null {
  const cleanRef = String(reference || '').trim();
  if (!cleanRef) return null;
  const store = readStore();
  const idx = store.paynowTransactions.findIndex((tx) => tx.reference === cleanRef);
  if (idx === -1) return null;
  store.paynowTransactions[idx] = {
    ...store.paynowTransactions[idx],
    ...updates,
    updatedAtMillis: Date.now(),
  };
  writeStore(store);
  return store.paynowTransactions[idx];
}

export function createOrderOnServer(params: {
  user: SessionAccount;
  items: CartItem[];
  customer: CheckoutCustomerInfo;
  discountPercentage: number;
  currentProducts: Product[];
}): ConfirmedOrder {
  const { user, items, customer, discountPercentage, currentProducts } = params;
  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpError(400, 'Cart items are required to place an order.');
  }

  const store = readStore();
  const cfg = store.commerceConfig;
  const computed = computeServerOrderTotals({
    items,
    shippingMethod: customer.shippingMethod === 'standard' ? 'standard' : 'express',
    discountCode: customer.discountCode,
    discountPercentage,
    currentProducts,
  });
  const { resolvedItems, subtotal, discountAmount, shippingAmount, taxAmount, total } = computed;
  const cleanItems = resolvedItems;

  const orderNum = `OF-${Math.floor(100000 + Math.random() * 900000)}`;
  let orderRef = `OF-REF-${Math.floor(5800000000 + Math.random() * 900000000)}`;

  if (customer.paymentMethod === 'paynow') {
    const paynowRef = String(customer.paynowReference || '').trim();
    if (!paynowRef) {
      throw new HttpError(400, 'Verified Paynow payment reference is required.');
    }
    const txIdx = store.paynowTransactions.findIndex((tx) => tx.reference === paynowRef);
    if (txIdx === -1) {
      throw new HttpError(404, 'Paynow transaction record was not found.');
    }
    const tx = store.paynowTransactions[txIdx];
    if (tx.userId !== user.id) {
      throw new HttpError(403, 'Paynow transaction does not belong to this account.');
    }
    if (!tx.paid) {
      throw new HttpError(402, 'Paynow payment has not been confirmed as paid yet.');
    }
    if (tx.consumed) {
      throw new HttpError(409, 'This Paynow payment has already been applied to an order.');
    }
    if (Math.abs(tx.amount - total) > 0.5) {
      throw new HttpError(400, 'Order total does not match the authorized Paynow payment amount.');
    }
    store.paynowTransactions[txIdx] = {
      ...tx,
      consumed: true,
      orderNumber: orderNum,
      updatedAtMillis: Date.now(),
    };
    orderRef = tx.paynowReference ? `PN-${tx.paynowReference}` : tx.reference;
  }

  const isExpress = customer.shippingMethod === 'express';

  const deliveryDate = new Date();
  deliveryDate.setDate(deliveryDate.getDate() + (isExpress ? 2 : 4));
  const estimatedDelivery = deliveryDate.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const orderDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const shouldDeduct = Boolean(cfg.autoDeductStock);
  if (shouldDeduct) {
    const prodMap = new Map<string, Product>();
    for (const p of currentProducts) prodMap.set(p.id, p);

    for (const item of cleanItems) {
      const prod = prodMap.get(item.productId);
      if (!prod) continue;

      const sizes = prod.sizes.length > 0 ? prod.sizes : (['M'] as GarmentSize[]);
      const nextStockMap: Partial<Record<GarmentSize, number>> = { ...(prod.stockBySize || {}) };
      if (Object.keys(nextStockMap).length === 0) {
        const base = Math.floor(prod.inventoryQuantity / sizes.length);
        let rem = prod.inventoryQuantity % sizes.length;
        for (const sz of sizes) {
          nextStockMap[sz] = base + (rem > 0 ? 1 : 0);
          if (rem > 0) rem -= 1;
        }
      }
      const sz = String(item.size || '').trim();
      if (sz && (sizes.includes(sz) || sz in nextStockMap)) {
        nextStockMap[sz] = Math.max(0, (nextStockMap[sz] ?? 0) - item.quantity);
      }
      const nextTotal = sizes.reduce((sum, s) => sum + (nextStockMap[s] ?? 0), 0);
      const floor = prod.stockFloor ?? 10;
      const ceiling = prod.stockCeiling ?? 80;

      const createdIdx = store.createdProducts.findIndex((p) => p.id === prod.id);
      if (createdIdx > -1) {
        store.createdProducts[createdIdx] = {
          ...store.createdProducts[createdIdx],
          stockBySize: nextStockMap,
          inventoryQuantity: nextTotal,
          inStock: nextTotal > 0,
        };
      } else {
        store.productPatches[prod.id] = {
          ...store.productPatches[prod.id],
          sizes,
          stockBySize: nextStockMap,
          stockFloor: floor,
          stockCeiling: ceiling,
        };
      }

      prodMap.set(prod.id, {
        ...prod,
        stockBySize: nextStockMap,
        inventoryQuantity: nextTotal,
        inStock: nextTotal > 0,
      });

      if (nextTotal <= floor) {
        maybeEmitStockAlarm(store, {
          productId: prod.id,
          productTitle: prod.title,
          totalQty: nextTotal,
          floor,
          ceiling,
          recipientEmail: store.superuser?.email || 'ops@offsideapparel.internal',
        });
      }
    }
  }

  const orderRecord: CustomerOrderRecord = {
    orderNumber: orderNum,
    userId: user.id,
    orderRef,
    date: orderDate,
    items: cleanItems,
    shippingMethod: customer.shippingMethod === 'standard' ? 'standard' : 'express',
    paymentMethod:
      customer.paymentMethod === 'paynow'
        ? 'paynow'
        : customer.paymentMethod === 'offside_vault'
        ? 'offside_vault'
        : customer.paymentMethod === 'apple_pay'
        ? 'apple_pay'
        : 'card',
    discountCode: customer.discountCode ? customer.discountCode.slice(0, 32) : undefined,
    discountPercentage: computed.discountPercentage,
    subtotal,
    discountAmount,
    shippingAmount,
    taxAmount,
    total,
    estimatedDelivery,
    status: 'Confirmed',
    stockDeducted: shouldDeduct,
    createdAtMillis: Date.now(),
    source: 'server',
  };

  const shippingInfo: OrderPrivateShippingInfo = {
    email: String(customer.email || user.email).slice(0, 160),
    firstName: String(customer.firstName || '').slice(0, 80),
    lastName: String(customer.lastName || '').slice(0, 80),
    athleteId: customer.athleteId ? String(customer.athleteId).slice(0, 64) : undefined,
    clubOrTeam: customer.clubOrTeam ? String(customer.clubOrTeam).slice(0, 120) : undefined,
    address: String(customer.address || '').slice(0, 200),
    apartment: customer.apartment ? String(customer.apartment).slice(0, 100) : undefined,
    city: String(customer.city || '').slice(0, 80),
    postalCode: String(customer.postalCode || '').slice(0, 24),
    country: String(customer.country || '').slice(0, 80),
    phone: String(customer.phone || '').slice(0, 32),
  };

  const courier = isExpress ? 'Express Priority Courier' : 'Standard Delivery Courier';
  const trackingNumber = `ZW-EXP-${Math.floor(100000000 + Math.random() * 900000000)}-OA`;

  const checkpoints: TrackingCheckpoint[] = [
    {
      step: 'Ordered',
      timestamp: `${orderDate}, ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      location: 'Offside Apparell Storefront',
      description: 'Payment authorized & order logged to Offside Apparell',
      completed: true,
      active: true,
    },
    {
      step: 'Processing',
      timestamp: 'Scheduled',
      location: 'Harare Dispatch Hub',
      description: 'Garments pulled from inventory bay for quality inspection',
      completed: false,
      active: false,
    },
    {
      step: 'Shipped',
      timestamp: 'Pending Dispatch',
      location: 'Courier Dispatch Hub',
      description: 'Courier handover and scheduled transit loading',
      completed: false,
      active: false,
    },
    {
      step: 'Delivered',
      timestamp: `Estimated ${estimatedDelivery}`,
      location: `${shippingInfo.city}, ${shippingInfo.country}`,
      description: 'Direct handoff at delivery address',
      completed: false,
      active: false,
    },
  ];

  const tracking: ShipmentTrackingRecord = {
    orderNumber: orderNum,
    orderRef,
    currentStatus: 'Ordered',
    courier,
    trackingNumber,
    orderDate,
    estimatedDelivery,
    athleteName: `${shippingInfo.firstName} ${shippingInfo.lastName}`.trim() || user.fullName,
    athleteId: shippingInfo.athleteId || '',
    destination: `${shippingInfo.city}, ${shippingInfo.country}`,
    items: cleanItems.map((it) => ({
      title: it.title,
      size: it.size,
      quantity: it.quantity,
    })),
    checkpoints,
  };

  store.orders.unshift({ order: orderRecord, shipping: shippingInfo, tracking });
  appendLogInternal(
    store,
    'CUSTOMER_ORDER_CREATED',
    `Order ${orderNum} ($${total}) placed by @${user.username}${shouldDeduct ? ' with per-size stock reserved' : ''}.`,
    'success'
  );
  writeStore(store);

  return {
    orderNumber: orderNum,
    orderRef,
    date: orderDate,
    items,
    customer,
    subtotal,
    discountAmount,
    shippingAmount,
    taxAmount,
    total,
    estimatedDelivery,
    status: 'Confirmed',
    dispatchCourier: courier,
    trackingNumber,
    stockDeducted: shouldDeduct,
  };
}

export function getOrdersForUser(userId: string): CustomerOrderRecord[] {
  const store = readStore();
  return store.orders
    .filter((entry) => entry.order.userId === userId)
    .map((entry) => entry.order)
    .sort((a, b) => b.createdAtMillis - a.createdAtMillis);
}

export function getOrderShippingOnServer(
  orderNumber: string,
  requester: SessionAccount
): OrderPrivateShippingInfo | null {
  const clean = orderNumber.trim().toUpperCase();
  const store = readStore();
  const found = store.orders.find((e) => e.order.orderNumber === clean);
  if (!found) return null;
  const perms = normalizeStaffPermissions(requester.permissions);
  const isPrivileged =
    requester.role === 'superuser' ||
    (requester.role === 'staff' &&
      (perms.includes('view_dispatch_orders') || perms.includes('execute_order_dispatch')));
  if (found.order.userId !== requester.id && !isPrivileged) {
    throw new HttpError(403, 'You are not authorized to access shipping details for this order.');
  }
  return found.shipping;
}

export function getOrderTrackingOnServer(orderNumber: string): ShipmentTrackingRecord | null {
  const clean = orderNumber.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(clean)) return null;
  const store = readStore();
  const found = store.orders.find((e) => e.order.orderNumber === clean);
  return found ? found.tracking : null;
}

export function dispatchOrderOnServer(
  params: {
    orderNumber: string;
    nextStatus: OrderStatus;
    courier: string;
    trackingNumber: string;
    dispatchNotes?: string;
    deductStock?: boolean;
    products?: Product[];
  },
  actor: SessionAccount
): CustomerOrderRecord {
  const cleanOrderNum = params.orderNumber.trim().toUpperCase();
  const store = readStore();
  const found = store.orders.find((e) => e.order.orderNumber === cleanOrderNum);
  if (!found) {
    throw new HttpError(404, `Order ${cleanOrderNum} not found on server.`);
  }

  const mappedShipmentStatus: ShipmentStatus =
    params.nextStatus === 'Confirmed'
      ? 'Ordered'
      : params.nextStatus === 'Preparing Shipment'
      ? 'Processing'
      : params.nextStatus === 'Dispatched'
      ? 'Shipped'
      : 'Delivered';

  const statusOrder: ShipmentStatus[] = ['Ordered', 'Processing', 'Shipped', 'Delivered'];
  const newIndex = statusOrder.indexOf(mappedShipmentStatus);
  const nowTimestamp = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  found.order.status = params.nextStatus;
  found.order.dispatchCourier = (params.courier || found.order.dispatchCourier || 'Express Priority Courier').slice(0, 100);
  found.order.trackingNumber = (params.trackingNumber || found.order.trackingNumber || '').slice(0, 64);
  if (params.dispatchNotes?.trim()) {
    found.order.dispatchNotes = params.dispatchNotes.trim().slice(0, 300);
  }
  if (params.nextStatus === 'Dispatched' || params.nextStatus === 'Delivered') {
    found.order.dispatchedAt = found.order.dispatchedAt || new Date().toISOString();
  }

  found.tracking.currentStatus = mappedShipmentStatus;
  found.tracking.courier = found.order.dispatchCourier;
  found.tracking.trackingNumber = found.order.trackingNumber;
  found.tracking.checkpoints = found.tracking.checkpoints.map((cp) => {
    const cpIdx = statusOrder.indexOf(cp.step);
    const isCompleted = cpIdx <= newIndex;
    const isActive = cpIdx === newIndex;
    let nextDescription = cp.description;
    if (cp.step === 'Shipped' && isCompleted) {
      nextDescription = params.dispatchNotes?.trim()
        ? `Dispatched via ${found.order.dispatchCourier} (${found.order.trackingNumber}) — ${params.dispatchNotes.trim()}`
        : `Dispatched from Offside Hub via ${found.order.dispatchCourier} (${found.order.trackingNumber})`;
    }
    return {
      ...cp,
      completed: isCompleted,
      active: isActive,
      description: nextDescription.slice(0, 240),
      timestamp:
        isCompleted &&
        (cp.timestamp.includes('Estimated') ||
          cp.timestamp.includes('Scheduled') ||
          cp.timestamp.includes('Pending'))
          ? nowTimestamp
          : cp.timestamp,
    };
  });

  appendLogInternal(
    store,
    `DISPATCH_${params.nextStatus.toUpperCase().replace(/\s+/g, '_')}`,
    `@${actor.username} updated Order ${cleanOrderNum} to "${params.nextStatus}" (${found.order.dispatchCourier}).`,
    'success'
  );
  writeStore(store);
  return found.order;
}

export function getWooSyncState(): WooSyncState {
  const store = readStore();
  return store.wooSync;
}

export function updateWooSyncState(updates: Partial<WooSyncState>): WooSyncState {
  const store = readStore();
  store.wooSync = {
    ...store.wooSync,
    ...updates,
    productLinks: updates.productLinks ?? store.wooSync.productLinks,
    orderLinks: updates.orderLinks ?? store.wooSync.orderLinks,
  };
  writeStore(store);
  return store.wooSync;
}

export function getEffectiveServerProducts(additionalProducts?: Product[]): Product[] {
  const store = readStore();
  const deletedSet = new Set(store.deletedProductIds);
  const mergedBase = INITIAL_PRODUCTS.filter((p) => !deletedSet.has(p.id)).map((p) => {
    const patch = store.productPatches[p.id];
    if (!patch) return p;
    const sizes = patch.sizes ?? p.sizes;
    const stockBySize = patch.stockBySize ?? p.stockBySize;
    const totalQty = stockBySize
      ? sizes.reduce((sum, sz) => sum + Math.max(0, Math.floor(Number(stockBySize[sz] ?? 0))), 0)
      : p.inventoryQuantity;
    return {
      ...p,
      ...patch,
      sizes,
      stockBySize,
      inventoryQuantity: totalQty,
      inStock: totalQty > 0,
    };
  });

  const createdVisible = store.createdProducts.filter((p) => !deletedSet.has(p.id));
  const combined = [...createdVisible, ...mergedBase];
  const existingIds = new Set(combined.map((p) => p.id));

  if (Array.isArray(additionalProducts)) {
    for (const extra of additionalProducts) {
      if (extra && extra.id && !deletedSet.has(extra.id) && !existingIds.has(extra.id)) {
        combined.push(extra);
        existingIds.add(extra.id);
      }
    }
  }
  return combined;
}

export function upsertWooSyncedProductOnServer(params: {
  wooProductId: number;
  productData: Omit<Product, 'id'>;
  actorLabel: string;
}): { action: 'created' | 'updated'; product: Product } {
  const store = readStore();
  const { wooProductId, productData, actorLabel } = params;

  let linkedLocalId: string | undefined;
  for (const [localId, wId] of Object.entries(store.wooSync.productLinks)) {
    if (wId === wooProductId) {
      linkedLocalId = localId;
      break;
    }
  }

  if (!linkedLocalId && productData.skuCode) {
    const existingBySku =
      store.createdProducts.find((p) => p.skuCode.toLowerCase() === productData.skuCode.toLowerCase()) ||
      INITIAL_PRODUCTS.find((p) => p.skuCode.toLowerCase() === productData.skuCode.toLowerCase());
    if (existingBySku) {
      linkedLocalId = existingBySku.id;
    }
  }

  const sizes = cleanSizesList(productData.sizes);
  const stockBySize: Partial<Record<GarmentSize, number>> = {};
  for (const sz of sizes) {
    stockBySize[sz] = Math.max(0, Math.min(100000, Math.floor(Number(productData.stockBySize?.[sz] ?? 0))));
  }
  const totalQty = sizes.reduce((sum, sz) => sum + (stockBySize[sz] ?? 0), 0);

  if (linkedLocalId) {
    store.deletedProductIds = store.deletedProductIds.filter((id) => id !== linkedLocalId);
    const createdIdx = store.createdProducts.findIndex((p) => p.id === linkedLocalId);
    if (createdIdx > -1) {
      const updated: Product = {
        ...store.createdProducts[createdIdx],
        ...productData,
        id: linkedLocalId,
        sizes,
        stockBySize,
        inventoryQuantity: totalQty,
        inStock: totalQty > 0,
      };
      store.createdProducts[createdIdx] = updated;
      store.wooSync.productLinks[linkedLocalId] = wooProductId;
      appendLogInternal(
        store,
        'WOO_PRODUCT_UPDATED',
        `${actorLabel} synced "${updated.title}" from WooCommerce #${wooProductId} (${totalQty} units).`,
        'info'
      );
      writeStore(store);
      return { action: 'updated', product: updated };
    }

    const baseProd = INITIAL_PRODUCTS.find((p) => p.id === linkedLocalId);
    if (baseProd) {
      store.productPatches[linkedLocalId] = {
        ...store.productPatches[linkedLocalId],
        category: productData.category,
        sizingType: productData.sizingType,
        sizes,
        stockBySize,
        price: productData.price,
        compareAtPrice: productData.compareAtPrice,
      };
      store.wooSync.productLinks[linkedLocalId] = wooProductId;
      const merged: Product = {
        ...baseProd,
        ...store.productPatches[linkedLocalId],
        sizes,
        stockBySize,
        inventoryQuantity: totalQty,
        inStock: totalQty > 0,
      };
      appendLogInternal(
        store,
        'WOO_PRODUCT_UPDATED',
        `${actorLabel} updated "${merged.title}" from WooCommerce #${wooProductId} (${totalQty} units).`,
        'info'
      );
      writeStore(store);
      return { action: 'updated', product: merged };
    }
  }

  const newId = `offside-woo-${wooProductId}`;
  const created: Product = {
    ...productData,
    id: newId,
    sizes,
    stockBySize,
    inventoryQuantity: totalQty,
    inStock: totalQty > 0,
  };
  store.deletedProductIds = store.deletedProductIds.filter((id) => id !== newId);
  const existingIdx = store.createdProducts.findIndex((p) => p.id === newId);
  if (existingIdx > -1) {
    store.createdProducts[existingIdx] = created;
  } else {
    store.createdProducts.unshift(created);
  }
  store.wooSync.productLinks[newId] = wooProductId;
  appendLogInternal(
    store,
    'WOO_PRODUCT_IMPORTED',
    `${actorLabel} imported "${created.title}" from WooCommerce #${wooProductId} (${totalQty} units).`,
    'success'
  );
  writeStore(store);
  return { action: existingIdx > -1 ? 'updated' : 'created', product: created };
}

export function removeWooSyncedProductOnServer(wooProductId: number, actorLabel: string): boolean {
  const store = readStore();
  let linkedLocalId: string | undefined;
  for (const [localId, wId] of Object.entries(store.wooSync.productLinks)) {
    if (wId === wooProductId) {
      linkedLocalId = localId;
      break;
    }
  }
  if (!linkedLocalId) return false;
  store.createdProducts = store.createdProducts.filter((p) => p.id !== linkedLocalId);
  if (!store.deletedProductIds.includes(linkedLocalId)) {
    store.deletedProductIds.push(linkedLocalId);
  }
  delete store.productPatches[linkedLocalId];
  delete store.wooSync.productLinks[linkedLocalId];
  appendLogInternal(
    store,
    'WOO_PRODUCT_REMOVED',
    `${actorLabel} archived SKU ${linkedLocalId} after WooCommerce #${wooProductId} deletion.`,
    'warning'
  );
  writeStore(store);
  return true;
}

export function upsertWooSyncedOrderOnServer(params: {
  wooOrderId: number;
  entry: PersistedOrderEntry;
  actorLabel: string;
}): { action: 'created' | 'updated'; orderNumber: string } {
  const store = readStore();
  const { wooOrderId, entry, actorLabel } = params;

  let existingNumber: string | undefined;
  for (const [ordNum, wOrdId] of Object.entries(store.wooSync.orderLinks)) {
    if (wOrdId === wooOrderId) {
      existingNumber = ordNum;
      break;
    }
  }

  const targetOrderNum = existingNumber || entry.order.orderNumber;
  const idx = store.orders.findIndex((o) => o.order.orderNumber === targetOrderNum);

  if (idx > -1) {
    store.orders[idx] = {
      ...store.orders[idx],
      order: {
        ...store.orders[idx].order,
        ...entry.order,
        orderNumber: targetOrderNum,
      },
      shipping: entry.shipping,
      tracking: {
        ...entry.tracking,
        orderNumber: targetOrderNum,
      },
    };
    store.wooSync.orderLinks[targetOrderNum] = wooOrderId;
    appendLogInternal(
      store,
      'WOO_ORDER_UPDATED',
      `${actorLabel} synced WooCommerce Order #${wooOrderId} -> ${targetOrderNum} (${entry.order.status}).`,
      'info'
    );
    writeStore(store);
    return { action: 'updated', orderNumber: targetOrderNum };
  }

  const normalizedEntry: PersistedOrderEntry = {
    ...entry,
    order: { ...entry.order, orderNumber: targetOrderNum },
    tracking: { ...entry.tracking, orderNumber: targetOrderNum },
  };
  store.orders.unshift(normalizedEntry);
  store.wooSync.orderLinks[targetOrderNum] = wooOrderId;
  appendLogInternal(
    store,
    'WOO_ORDER_IMPORTED',
    `${actorLabel} imported WooCommerce Order #${wooOrderId} as ${targetOrderNum} ($${entry.order.total}).`,
    'success'
  );
  writeStore(store);
  return { action: 'created', orderNumber: targetOrderNum };
}

export function getOrderEntryForWooSync(orderNumber: string): PersistedOrderEntry | null {
  const clean = orderNumber.trim().toUpperCase();
  const store = readStore();
  return store.orders.find((e) => e.order.orderNumber === clean) || null;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
