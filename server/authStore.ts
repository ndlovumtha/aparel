import crypto from 'node:crypto';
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
  type SalesInvoiceRecord,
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
import {
  type DatabaseStats,
  dbAcknowledgeStockAlarm,
  dbAppendSyncLog,
  dbDeleteCreatedProduct,
  dbDeleteCustomRightsProfile,
  dbDeleteProductPatch,
  dbDeleteStaffUser,
  dbDeleteStockAlarm,
  dbFindUserByIdentifier,
  dbGetCommerceConfig,
  dbGetCreatedProductById,
  dbGetCustomerProfile,
  dbGetInvoiceByOrderNumber,
  dbGetOrderEntry,
  dbGetPaynowConfig,
  dbGetPaynowTx,
  dbGetProductPatch,
  dbGetProductPatches,
  dbGetStats,
  dbGetSuperuser,
  dbGetUserById,
  dbGetWooLinkedLocalProductId,
  dbGetWooLinkedOrderNumber,
  dbGetWooSyncState,
  dbHasUsernameOrEmail,
  dbInsertStockAlarm,
  dbLinkWooOrder,
  dbLinkWooProduct,
  dbListCreatedProducts,
  dbListCustomRightsProfiles,
  dbListDeletedProductIds,
  dbListAllUserRecords,
  dbListAllUsers,
  dbListOrders,
  dbListOrdersForUser,
  dbListStaffUsers,
  type RegisteredUserSummaryRow,
  dbListStockAlarms,
  dbListSyncLogs,
  dbMarkProductDeleted,
  dbSaveCommerceConfig,
  dbSaveCreatedProduct,
  dbSaveCustomerProfile,
  dbSaveCustomRightsProfile,
  dbSaveInvoice,
  dbSaveOrderEntry,
  dbSavePaynowConfig,
  dbSavePaynowTx,
  dbSaveProductPatch,
  dbSaveSuperuser,
  dbSaveUser,
  dbSaveWooSyncState,
  dbUnlinkWooProduct,
  dbUnmarkProductDeleted,
  dbUpdateInvoiceStatus,
  getDb,
  runInTransaction,
} from './database.ts';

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

export interface CustomerProfileData {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  clubOrTeam?: string;
  address: string;
  apartment?: string;
  city: string;
  country: string;
  updatedAt?: string;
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
  image?: string;
  detailImage?: string;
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

export interface VerifiedTokenPayload {
  sub: string;
  role: AccountRole;
  username: string;
  jti: string;
  exp: number;
}

export const ALL_SIZES: GarmentSize[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

// Ephemeral high-entropy key when AUTH_SESSION_SECRET is not provided in environment
const SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const revokedTokenIds = new Set<string>();

// Initialize SQLite database & run any legacy JSON migration on module load
getDb();

export function getServerDatabaseStats(): DatabaseStats {
  return dbGetStats();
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
  const superuser = dbGetSuperuser();
  return {
    needsSuperuserClaim: !envConfigured && !superuser,
    suggestedUsername: getConfiguredSuperuserUsername(),
    envConfigured,
  };
}

export interface AuthSuperuserBackup {
  id: string;
  username: string;
  email: string;
  fullName: string;
  passwordHash: string;
  salt: string;
  active: boolean;
  createdAt: string;
}

export interface AuthUserBackup {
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

export interface RightsProfileBackup {
  id: string;
  name: string;
  description: string;
  permissions: StaffPermission[];
}

export interface AuthVaultSnapshot {
  superuser: AuthSuperuserBackup | null;
  users: AuthUserBackup[];
  rightsProfiles: RightsProfileBackup[];
}

const VAULT_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VAULT_USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
const VAULT_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VAULT_HASH_RE = /^[a-f0-9]{64,256}$/i;
const VAULT_SALT_RE = /^[a-f0-9]{16,128}$/i;

export function exportAuthVaultSnapshot(): AuthVaultSnapshot {
  const superuser = dbGetSuperuser();
  const users = dbListAllUserRecords();
  const rightsProfiles = dbListCustomRightsProfiles();

  return {
    superuser: superuser
      ? {
          id: superuser.id,
          username: superuser.username,
          email: superuser.email,
          fullName: superuser.fullName,
          passwordHash: superuser.passwordHash,
          salt: superuser.salt,
          active: superuser.active,
          createdAt: superuser.createdAt,
        }
      : null,
    users: users.slice(0, 500).map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      fullName: u.fullName,
      role: u.role === 'staff' ? 'staff' : 'customer',
      passwordHash: u.passwordHash,
      salt: u.salt,
      active: u.active,
      createdAt: u.createdAt,
      ...(u.createdBy ? { createdBy: u.createdBy } : {}),
      ...(u.role === 'staff' ? { permissions: normalizeStaffPermissions(u.permissions) } : {}),
      ...(u.rightsProfileName ? { rightsProfileName: u.rightsProfileName } : {}),
    })),
    rightsProfiles: rightsProfiles.slice(0, 100).map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      permissions: normalizeStaffPermissions(p.permissions),
    })),
  };
}

export function restoreAuthVaultSnapshot(payload: unknown): {
  restoredSuperuser: boolean;
  restoredUsers: number;
  restoredProfiles: number;
  bootstrapStatus: ReturnType<typeof getBootstrapStatus>;
} {
  const input = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  let restoredSuperuser = false;
  let restoredUsers = 0;
  let restoredProfiles = 0;

  runInTransaction(() => {
    if (
      input.superuser &&
      typeof input.superuser === 'object' &&
      !isEnvSuperuserConfigured() &&
      !dbGetSuperuser()
    ) {
      const s = input.superuser as Record<string, unknown>;
      const id = String(s.id ?? '').trim();
      const username = String(s.username ?? '').trim().toLowerCase();
      const email = String(s.email ?? '').trim().toLowerCase();
      const fullName = String(s.fullName ?? '').trim().slice(0, 80);
      const passwordHash = String(s.passwordHash ?? '').trim();
      const salt = String(s.salt ?? '').trim();
      const active = typeof s.active === 'boolean' ? s.active : true;
      const createdAt = String(s.createdAt ?? '').trim().slice(0, 64) || new Date().toISOString();

      if (
        VAULT_ID_RE.test(id) &&
        VAULT_USERNAME_RE.test(username) &&
        VAULT_EMAIL_RE.test(email) &&
        email.length <= 160 &&
        fullName.length >= 1 &&
        VAULT_HASH_RE.test(passwordHash) &&
        VAULT_SALT_RE.test(salt)
      ) {
        dbSaveSuperuser({
          id,
          username,
          email,
          fullName,
          role: 'superuser',
          passwordHash,
          salt,
          active,
          createdAt,
        });
        restoredSuperuser = true;
      }
    }

    if (Array.isArray(input.rightsProfiles)) {
      const existingProfiles = dbListCustomRightsProfiles();
      const existingIds = new Set(existingProfiles.map((p) => p.id));
      const existingNames = new Set([
        ...DEFAULT_RIGHTS_PROFILES.map((p) => p.name.toLowerCase()),
        ...existingProfiles.map((p) => p.name.toLowerCase()),
      ]);

      for (const raw of input.rightsProfiles.slice(0, 100)) {
        if (!raw || typeof raw !== 'object') continue;
        const p = raw as Record<string, unknown>;
        const id = String(p.id ?? '').trim();
        const name = String(p.name ?? '').trim().slice(0, 64);
        const description = String(p.description ?? '').trim().slice(0, 180);
        const permissions = normalizeStaffPermissions(p.permissions);
        if (
          !VAULT_ID_RE.test(id) ||
          name.length < 2 ||
          permissions.length === 0 ||
          existingIds.has(id) ||
          existingNames.has(name.toLowerCase())
        ) {
          continue;
        }
        dbSaveCustomRightsProfile({
          id,
          name,
          description: description || `Custom employee rights profile (${permissions.length} assigned rights).`,
          permissions,
          builtIn: false,
        });
        existingIds.add(id);
        existingNames.add(name.toLowerCase());
        restoredProfiles += 1;
      }
    }

    if (Array.isArray(input.users)) {
      for (const raw of input.users.slice(0, 500)) {
        if (!raw || typeof raw !== 'object') continue;
        const u = raw as Record<string, unknown>;
        const id = String(u.id ?? '').trim();
        const username = String(u.username ?? '').trim().toLowerCase();
        const email = String(u.email ?? '').trim().toLowerCase();
        const fullName = String(u.fullName ?? '').trim().slice(0, 80);
        const role: 'staff' | 'customer' = u.role === 'staff' ? 'staff' : 'customer';
        const passwordHash = String(u.passwordHash ?? '').trim();
        const salt = String(u.salt ?? '').trim();
        const active = typeof u.active === 'boolean' ? u.active : true;
        const createdAt = String(u.createdAt ?? '').trim().slice(0, 64) || new Date().toISOString();
        const createdBy =
          typeof u.createdBy === 'string' && u.createdBy.trim()
            ? u.createdBy.trim().slice(0, 64)
            : undefined;
        const rightsProfileName =
          typeof u.rightsProfileName === 'string' && u.rightsProfileName.trim()
            ? u.rightsProfileName.trim().slice(0, 64)
            : undefined;
        const permissions =
          role === 'staff' ? normalizeStaffPermissions(u.permissions) : undefined;

        if (
          !VAULT_ID_RE.test(id) ||
          !VAULT_USERNAME_RE.test(username) ||
          !VAULT_EMAIL_RE.test(email) ||
          email.length > 160 ||
          fullName.length < 1 ||
          !VAULT_HASH_RE.test(passwordHash) ||
          !VAULT_SALT_RE.test(salt)
        ) {
          continue;
        }
        if (dbGetUserById(id) || dbHasUsernameOrEmail(username, email)) {
          continue;
        }

        dbSaveUser({
          id,
          username,
          email,
          fullName,
          role,
          passwordHash,
          salt,
          active,
          createdAt,
          ...(createdBy ? { createdBy } : {}),
          ...(permissions ? { permissions } : {}),
          ...(rightsProfileName ? { rightsProfileName } : {}),
        });
        restoredUsers += 1;
      }
    }

    if (restoredSuperuser || restoredUsers > 0 || restoredProfiles > 0) {
      dbAppendSyncLog(
        'AUTH_VAULT_RESTORED',
        `Owner restored ${restoredSuperuser ? 'superuser + ' : ''}${restoredUsers} account(s) and ${restoredProfiles} rights profile(s) from Cloud Firestore.`,
        'success'
      );
    }
  });

  return {
    restoredSuperuser,
    restoredUsers,
    restoredProfiles,
    bootstrapStatus: getBootstrapStatus(),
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
  const superuser = dbGetSuperuser();
  if (superuser && superuser.id === userId) {
    return superuser.active ? toSessionAccount(superuser) : null;
  }
  const found = dbGetUserById(userId);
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

  return runInTransaction(() => {
    if (dbGetSuperuser()) {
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

    dbSaveSuperuser(superuser);
    dbAppendSyncLog(
      'SUPERUSER_INITIALIZED',
      `Superuser account @${expectedUsername} initialized.`,
      'success'
    );

    const sessionUser = toSessionAccount(superuser);
    return { user: sessionUser, token: issueSessionToken(sessionUser) };
  });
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

  const superuser = dbGetSuperuser();
  if (
    superuser &&
    (superuser.username.toLowerCase() === cleanId ||
      superuser.email.toLowerCase() === cleanId)
  ) {
    if (!verifyPassword(password, superuser.salt, superuser.passwordHash)) {
      throw new HttpError(401, 'Invalid username/email or password.');
    }
    const account = toSessionAccount(superuser);
    return { user: account, token: issueSessionToken(account) };
  }

  const matched = dbFindUserByIdentifier(cleanId);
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

  return runInTransaction(() => {
    if (dbHasUsernameOrEmail(username, email)) {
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

    dbSaveUser(customer);
    const sessionUser = toSessionAccount(customer);
    return { user: sessionUser, token: issueSessionToken(sessionUser) };
  });
}

// ================= CUSTOMER SAVED PROFILES =================

export function getCustomerProfileOnServer(userId: string): CustomerProfileData | null {
  return dbGetCustomerProfile(userId);
}

export function saveCustomerProfileOnServer(
  userId: string,
  profile: Partial<CustomerProfileData>
): CustomerProfileData {
  const email = String(profile.email || '').trim().slice(0, 160);
  const firstName = String(profile.firstName || '').trim().slice(0, 80);
  const lastName = String(profile.lastName || '').trim().slice(0, 80);
  const phone = String(profile.phone || '').trim().slice(0, 32);
  const address = String(profile.address || '').trim().slice(0, 200);
  const city = String(profile.city || '').trim().slice(0, 80);
  const country = String(profile.country || 'Zimbabwe').trim().slice(0, 80) || 'Zimbabwe';

  if (!email || !firstName || !lastName || !address || !city || !phone) {
    throw new HttpError(400, 'Complete delivery profile fields are required.');
  }

  return dbSaveCustomerProfile(userId, {
    email,
    firstName,
    lastName,
    phone,
    clubOrTeam: profile.clubOrTeam ? String(profile.clubOrTeam).trim().slice(0, 120) : undefined,
    address,
    apartment: profile.apartment ? String(profile.apartment).trim().slice(0, 100) : undefined,
    city,
    country,
  });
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
  return dbListStaffUsers().map(toStaffSummary);
}

export function listAllRegisteredAccounts(): RegisteredUserSummaryRow[] {
  return dbListAllUsers();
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

  return runInTransaction(() => {
    if (dbHasUsernameOrEmail(username, email)) {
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

    dbSaveUser(staff);
    dbAppendSyncLog(
      'SUPERUSER_STAFF_CREATED',
      `Superuser @${createdByUsername} provisioned staff account @${username} with profile "${rightsProfileName}" (${permissions.length} rights).`,
      'success'
    );

    return toStaffSummary(staff);
  });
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
  return runInTransaction(() => {
    const staff = dbGetUserById(staffId);
    if (!staff || staff.role !== 'staff') {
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

    dbSaveUser(staff);
    const currentPerms = normalizeStaffPermissions(staff.permissions);
    dbAppendSyncLog(
      rightsChanged ? 'SUPERUSER_RIGHTS_ASSIGNED' : 'SUPERUSER_STAFF_UPDATED',
      rightsChanged
        ? `Superuser @${actorUsername} assigned profile "${staff.rightsProfileName}" to @${staff.username} (${currentPerms.join(', ') || 'no rights'}).`
        : `Superuser @${actorUsername} updated staff account @${staff.username} (active=${staff.active}).`,
      'info'
    );
    return toStaffSummary(staff);
  });
}

export function deleteStaffAccount(staffId: string, actorUsername: string): void {
  runInTransaction(() => {
    const existing = dbGetUserById(staffId);
    if (!existing || existing.role !== 'staff') {
      throw new HttpError(404, 'Staff account not found.');
    }
    dbDeleteStaffUser(staffId);
    dbAppendSyncLog(
      'SUPERUSER_STAFF_REMOVED',
      `Superuser @${actorUsername} removed staff account @${existing.username}.`,
      'warning'
    );
  });
}

export function listRightsProfiles(): RightsProfileDefinition[] {
  const custom = dbListCustomRightsProfiles().map((p) => ({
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

  return runInTransaction(() => {
    const existingCustom = dbListCustomRightsProfiles();
    const duplicate =
      DEFAULT_RIGHTS_PROFILES.some((p) => p.name.toLowerCase() === cleanName.toLowerCase()) ||
      existingCustom.some((p) => p.name.toLowerCase() === cleanName.toLowerCase());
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

    dbSaveCustomRightsProfile(created);
    dbAppendSyncLog(
      'SUPERUSER_RIGHTS_PROFILE_CREATED',
      `Superuser @${actorUsername} saved user rights profile "${created.name}" (${cleanPermissions.join(', ')}).`,
      'success'
    );
    return created;
  });
}

export function deleteRightsProfile(profileId: string, actorUsername: string): void {
  if (DEFAULT_RIGHTS_PROFILES.some((p) => p.id === profileId)) {
    throw new HttpError(400, 'Built-in standard rights profiles cannot be deleted.');
  }
  runInTransaction(() => {
    const removed = dbDeleteCustomRightsProfile(profileId);
    if (!removed) {
      throw new HttpError(404, 'Custom rights profile not found.');
    }
    dbAppendSyncLog(
      'SUPERUSER_RIGHTS_PROFILE_DELETED',
      `Superuser @${actorUsername} removed custom rights profile "${removed.name}".`,
      'warning'
    );
  });
}

// ================= STORE CATALOG, STOCK ALARMS & ORDERS =================

function maybeEmitStockAlarm(params: {
  productId: string;
  productTitle: string;
  totalQty: number;
  floor: number;
  ceiling: number;
  recipientEmail: string;
}): void {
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

  dbInsertStockAlarm({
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
  const saved = dbGetWooSyncState();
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
  return runInTransaction(() => {
    const current = dbGetWooSyncState();
    const nextUrl =
      params.storeUrl !== undefined ? params.storeUrl.trim().slice(0, 300) : current.storeUrl;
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
        : current.consumerKey;
    const nextSecret =
      params.consumerSecret !== undefined
        ? params.consumerSecret.trim().slice(0, 200)
        : current.consumerSecret;
    const nextWebhook =
      params.webhookSecret !== undefined
        ? params.webhookSecret.trim().slice(0, 200)
        : current.webhookSecret;

    const updated: WooSyncState = {
      ...current,
      storeUrl: nextUrl || undefined,
      consumerKey: nextKey || undefined,
      consumerSecret: nextSecret || undefined,
      webhookSecret: nextWebhook || undefined,
      lastError: null,
    };
    dbSaveWooSyncState(updated);
    dbAppendSyncLog(
      'WOO_CREDENTIALS_UPDATED',
      `${actorLabel} updated server WooCommerce API connection settings.`,
      'info'
    );
    return updated;
  });
}

export function getEffectivePaynowCredentialsConfig(): {
  integrationId: string;
  integrationKey: string;
  credentialSource: 'env' | 'saved' | 'none';
} {
  const savedCfg = dbGetPaynowConfig();
  const envId = (process.env.PAYNOW_INTEGRATION_ID || '').trim();
  const envKey = (process.env.PAYNOW_INTEGRATION_KEY || '').trim();
  const savedId = (savedCfg.integrationId || '').trim();
  const savedKey = (savedCfg.integrationKey || '').trim();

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
  runInTransaction(() => {
    dbSavePaynowConfig({ integrationId, integrationKey });
    dbAppendSyncLog(
      'PAYNOW_CREDENTIALS_UPDATED',
      `${actorLabel} updated Paynow Zimbabwe integration credentials.`,
      'info'
    );
  });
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
  const createdProducts = dbListCreatedProducts();
  const productPatches = dbGetProductPatches();
  const deletedProductIds = dbListDeletedProductIds();
  const commerceConfig = dbGetCommerceConfig();
  const wooState = dbGetWooSyncState();
  const creds = getEffectiveWooCredentialsConfig();
  const parsedWoo = creds.storeUrl ? parseValidatedWooBaseUrl(creds.storeUrl) : null;
  const wooStoreHost = parsedWoo?.host ?? null;
  const hasWooCreds = Boolean(wooStoreHost && creds.consumerKey && creds.consumerSecret);
  const linkedSet = new Set<string>(Object.keys(wooState.productLinks || {}));
  for (const prod of createdProducts) {
    if (prod.id.startsWith('offside-woo-')) {
      linkedSet.add(prod.id);
    }
  }
  return {
    createdProducts,
    productPatches,
    deletedProductIds,
    commerceConfig,
    wooLinkedProductIds: Array.from(linkedSet),
    wooConfigured: Boolean(hasWooCreds || wooStoreHost),
    wooStoreHost,
    wooLastSyncAt: wooState.lastSyncAt,
  };
}

export function getOperationsSnapshot(requester: SessionAccount): {
  orders: CustomerOrderRecord[];
  stockAlarms: StockAlarm[];
  commerceConfig: StoreCommerceConfig | null;
  syncLogs: SyncLogEntry[];
} {
  const isSuper = requester.role === 'superuser';
  const perms = normalizeStaffPermissions(requester.permissions);

  const canOrders =
    isSuper || perms.includes('view_dispatch_orders') || perms.includes('execute_order_dispatch');
  const canAlarms =
    isSuper || perms.includes('view_stock_alarms') || perms.includes('manage_stock_thresholds');
  const canIntegrations = isSuper || perms.includes('manage_integrations');

  return {
    orders: canOrders ? dbListOrders() : [],
    stockAlarms: canAlarms ? dbListStockAlarms() : [],
    commerceConfig: canIntegrations ? dbGetCommerceConfig() : null,
    syncLogs: canIntegrations ? dbListSyncLogs(40) : [],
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

  return runInTransaction(() => {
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

    dbSaveCreatedProduct(created, true);
    dbAppendSyncLog(
      'OPS_PRODUCT_CREATED',
      `@${actor.username} (${actor.role}) published "${created.title}" [${created.category} · ${sizingType}] (Stock: ${totalQty}, F:${floor}/C:${ceiling}).`,
      'success'
    );
    maybeEmitStockAlarm({
      productId: created.id,
      productTitle: created.title,
      totalQty,
      floor,
      ceiling,
      recipientEmail: actor.email,
    });
    return created;
  });
}

function sanitizeProductImageUrl(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = String(raw || '').trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 500) {
    throw new HttpError(400, 'Product image URL is too long.');
  }
  if (
    trimmed.startsWith('/api/uploads/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/src/assets/')
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    // Fall through to error
  }
  throw new HttpError(400, 'Invalid product image URL. Use an uploaded photo or an https:// link.');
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
  const safeImage = sanitizeProductImageUrl(updates.image);
  const safeDetailImage = sanitizeProductImageUrl(updates.detailImage);

  runInTransaction(() => {
    const existingCreated = dbGetCreatedProductById(productId);
    const current = existingCreated || baseProduct;

    const sizes = updates.sizes ? cleanSizesList(updates.sizes) : cleanSizesList(current?.sizes ?? ['M', 'L']);
    const sizingType =
      updates.sizingType !== undefined
        ? cleanSizingType(updates.sizingType)
        : current?.sizingType;
    const stockBySize = updates.stockBySize ?? current?.stockBySize ?? {};
    const totalQty = sizes.reduce((sum, sz) => sum + Math.max(0, Math.floor(Number(stockBySize[sz] ?? 0))), 0);
    const floor = Math.max(0, Math.floor(updates.stockFloor ?? current?.stockFloor ?? 10));
    const ceiling = Math.max(Math.max(1, floor), Math.floor(updates.stockCeiling ?? current?.stockCeiling ?? 80));

    if (existingCreated) {
      dbSaveCreatedProduct(
        {
          ...existingCreated,
          category: nextCategory ?? existingCreated.category,
          sizingType: sizingType ?? existingCreated.sizingType,
          sizes,
          colors: updates.colors ?? existingCreated.colors,
          stockBySize,
          inventoryQuantity: totalQty,
          inStock: totalQty > 0,
          stockFloor: floor,
          stockCeiling: ceiling,
          price: updates.price ?? existingCreated.price,
          compareAtPrice: updates.compareAtPrice ?? existingCreated.compareAtPrice,
          image: safeImage ?? existingCreated.image,
          detailImage: safeDetailImage ?? existingCreated.detailImage,
        },
        false
      );
    } else {
      const existingPatch = dbGetProductPatch(productId) || {};
      dbSaveProductPatch(productId, {
        ...existingPatch,
        ...updates,
        category: nextCategory ?? existingPatch.category,
        sizingType: sizingType ?? existingPatch.sizingType,
        sizes,
        stockBySize,
        stockFloor: floor,
        stockCeiling: ceiling,
        ...(safeImage !== undefined ? { image: safeImage } : {}),
        ...(safeDetailImage !== undefined ? { detailImage: safeDetailImage } : {}),
      });
    }

    const title = current?.title || productId;
    dbAppendSyncLog(
      'OPS_VARIANT_STOCK_UPDATED',
      `@${actor.username} updated ${title}: ${totalQty} units across [${sizes.join(', ')}] (F:${floor}/C:${ceiling}).`,
      'info'
    );
    maybeEmitStockAlarm({
      productId,
      productTitle: title,
      totalQty,
      floor,
      ceiling,
      recipientEmail: actor.email,
    });
  });
}

export function deleteProductOnServer(productId: string, actor: SessionAccount): void {
  runInTransaction(() => {
    dbDeleteCreatedProduct(productId);
    dbMarkProductDeleted(productId);
    dbDeleteProductPatch(productId);
    dbAppendSyncLog(
      'OPS_PRODUCT_REMOVED',
      `@${actor.username} removed SKU ${productId} from catalog.`,
      'warning'
    );
  });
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
  return runInTransaction(() => {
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
    dbInsertStockAlarm(alarm);
    dbAppendSyncLog(
      `STOCK_ALARM_${alarm.alarmType}`,
      `${alarm.message} Sent by @${actor.username} to ${alarm.recipientEmail}.`,
      'warning'
    );
    return alarm;
  });
}

export function acknowledgeAlarmOnServer(alarmId: string): void {
  dbAcknowledgeStockAlarm(alarmId);
}

export function deleteAlarmOnServer(alarmId: string): void {
  dbDeleteStockAlarm(alarmId);
}

export function getStoredCommerceConfig(): StoreCommerceConfig {
  return dbGetCommerceConfig();
}

export function saveCommerceConfigOnServer(
  cfg: Partial<StoreCommerceConfig>,
  actor: SessionAccount
): StoreCommerceConfig {
  return runInTransaction(() => {
    const cur = dbGetCommerceConfig();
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

    dbSaveCommerceConfig(updated);
    dbAppendSyncLog(
      'COMMERCE_SETTINGS_SAVED',
      `@${actor.username} updated store pricing (${updated.storeName} · Tax ${updated.taxRatePercent}% · Express $${updated.expressShippingFee} · Free Std >= $${updated.freeShippingThreshold}).`,
      'info'
    );
    return updated;
  });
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
  return runInTransaction(() => {
    const cur = dbGetCommerceConfig();
    const superuser = dbGetSuperuser();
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
        maybeEmitStockAlarm({
          productId: p.id,
          productTitle: p.title,
          totalQty,
          floor,
          ceiling,
          recipientEmail: actor.email || superuser?.email || 'ops@offsideapparel.internal',
        });
        alertsTriggered += 1;
      }
    }

    const nowIso = new Date().toISOString();
    const nextConfig: StoreCommerceConfig = {
      ...cur,
      syncStatus: 'synced',
      lastAuditAt: nowIso,
      itemsCount: auditedCount || cur.itemsCount,
    };
    dbSaveCommerceConfig(nextConfig);

    const message = `Audited ${auditedCount} internal catalog SKUs (${alertsTriggered} threshold alerts flagged). Storefront ledger synchronized.`;
    dbAppendSyncLog('INTERNAL_COMMERCE_AUDIT', `@${actor.username}: ${message}`, 'success');

    return {
      auditedCount,
      alertsTriggered,
      message,
      commerceConfig: nextConfig,
    };
  });
}

export function appendSyncLogOnServer(
  event: string,
  details: string,
  status: 'success' | 'info' | 'warning'
): void {
  dbAppendSyncLog(event, details, status);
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
  const cfg = dbGetCommerceConfig();
  const patches = dbGetProductPatches();
  const createdProducts = dbListCreatedProducts();

  const catalogMap = new Map<string, { title: string; price: number }>();
  for (const base of INITIAL_PRODUCTS) {
    const patch = patches[base.id];
    catalogMap.set(base.id, {
      title: base.title,
      price: typeof patch?.price === 'number' ? patch.price : base.price,
    });
  }
  for (const created of createdProducts) {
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
  return dbSavePaynowTx(tx);
}

export function getPaynowTransactionByReference(reference: string): PaynowTransactionRecord | null {
  return dbGetPaynowTx(reference);
}

export function updatePaynowTransactionOnServer(
  reference: string,
  updates: Partial<PaynowTransactionRecord>
): PaynowTransactionRecord | null {
  return runInTransaction(() => {
    const existing = dbGetPaynowTx(reference);
    if (!existing) return null;
    const updated: PaynowTransactionRecord = {
      ...existing,
      ...updates,
      updatedAtMillis: Date.now(),
    };
    return dbSavePaynowTx(updated);
  });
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

  return runInTransaction(() => {
    const cfg = dbGetCommerceConfig();
    const superuser = dbGetSuperuser();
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
      const tx = dbGetPaynowTx(paynowRef);
      if (!tx) {
        throw new HttpError(404, 'Paynow transaction record was not found.');
      }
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
      dbSavePaynowTx({
        ...tx,
        consumed: true,
        orderNumber: orderNum,
        updatedAtMillis: Date.now(),
      });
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

        const existingCreated = dbGetCreatedProductById(prod.id);
        if (existingCreated) {
          dbSaveCreatedProduct(
            {
              ...existingCreated,
              stockBySize: nextStockMap,
              inventoryQuantity: nextTotal,
              inStock: nextTotal > 0,
            },
            false
          );
        } else {
          const existingPatch = dbGetProductPatch(prod.id) || {};
          dbSaveProductPatch(prod.id, {
            ...existingPatch,
            sizes,
            stockBySize: nextStockMap,
            stockFloor: floor,
            stockCeiling: ceiling,
          });
        }

        prodMap.set(prod.id, {
          ...prod,
          stockBySize: nextStockMap,
          inventoryQuantity: nextTotal,
          inStock: nextTotal > 0,
        });

        if (nextTotal <= floor) {
          maybeEmitStockAlarm({
            productId: prod.id,
            productTitle: prod.title,
            totalQty: nextTotal,
            floor,
            ceiling,
            recipientEmail: superuser?.email || 'ops@offsideapparel.internal',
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
      postalCode: String(customer.postalCode || '00000').slice(0, 24),
      country: String(customer.country || 'Zimbabwe').slice(0, 80),
      phone: String(customer.phone || '').slice(0, 32),
    };

    const courier = isExpress ? 'Express Priority Courier' : 'Standard Delivery Courier';
    const trackingNumber = `ZW-EXP-${Math.floor(100000000 + Math.random() * 900000000)}-OA`;

    const checkpoints: TrackingCheckpoint[] = [
      {
        step: 'Ordered',
        timestamp: `${orderDate}, ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        location: 'Offside Apparell Storefront',
        description: 'Payment authorized & order logged to Offside Apparell database',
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

    dbSaveOrderEntry({ order: orderRecord, shipping: shippingInfo, tracking });

    const invoiceNumber = `INV-${orderNum.replace(/^OF-/i, '')}`;
    const nowMillis = Date.now();
    const invoiceRecord: SalesInvoiceRecord = {
      invoiceNumber,
      orderNumber: orderNum,
      userId: user.id,
      orderRef,
      issueDate: orderDate,
      storeName: cfg.storeName || 'Offside Apparell',
      currency: cfg.currency || 'USD',
      customerName:
        `${shippingInfo.firstName} ${shippingInfo.lastName}`.trim() || user.fullName || 'Customer',
      destination: `${shippingInfo.city}, ${shippingInfo.country}`.slice(0, 120),
      items: cleanItems.map((it) => ({
        title: it.title,
        size: it.size,
        color: it.color,
        quantity: it.quantity,
        unitPrice: it.price,
        lineTotal: it.price * it.quantity,
      })),
      shippingMethod: orderRecord.shippingMethod,
      paymentMethod: orderRecord.paymentMethod,
      ...(orderRecord.discountCode ? { discountCode: orderRecord.discountCode } : {}),
      ...(typeof orderRecord.discountPercentage === 'number'
        ? { discountPercentage: orderRecord.discountPercentage }
        : {}),
      taxRatePercent: cfg.taxRatePercent,
      subtotal,
      discountAmount,
      shippingAmount,
      taxAmount,
      total,
      estimatedDelivery,
      paymentStatus: 'PAID',
      orderStatus: 'Confirmed',
      dispatchCourier: courier,
      trackingNumber,
      createdAtMillis: nowMillis,
      updatedAtMillis: nowMillis,
    };
    dbSaveInvoice(invoiceRecord);

    // Save/update customer delivery profile for faster future checkouts
    if (
      shippingInfo.email &&
      shippingInfo.firstName &&
      shippingInfo.lastName &&
      shippingInfo.address &&
      shippingInfo.city &&
      shippingInfo.phone
    ) {
      dbSaveCustomerProfile(user.id, {
        email: shippingInfo.email,
        firstName: shippingInfo.firstName,
        lastName: shippingInfo.lastName,
        phone: shippingInfo.phone,
        clubOrTeam: shippingInfo.clubOrTeam,
        address: shippingInfo.address,
        apartment: shippingInfo.apartment,
        city: shippingInfo.city,
        country: shippingInfo.country || 'Zimbabwe',
      });
    }

    dbAppendSyncLog(
      'CUSTOMER_ORDER_CREATED',
      `Order ${orderNum} / Invoice ${invoiceNumber} ($${total}) placed by @${user.username}${shouldDeduct ? ' with per-size stock reserved' : ''}.`,
      'success'
    );

    return {
      orderNumber: orderNum,
      invoiceNumber,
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
  });
}

export function getOrderInvoiceOnServer(
  orderNumber: string,
  requester: SessionAccount
): { invoice: SalesInvoiceRecord; shipping: OrderPrivateShippingInfo } {
  const clean = orderNumber.trim().toUpperCase();
  const entry = dbGetOrderEntry(clean);
  if (!entry) {
    throw new HttpError(404, `Order ${clean} not found.`);
  }
  const canViewAll =
    requester.role === 'superuser' ||
    (requester.role === 'staff' &&
      Array.isArray(requester.permissions) &&
      (requester.permissions.includes('view_dispatch_orders') ||
        requester.permissions.includes('execute_order_dispatch')));
  if (!canViewAll && entry.order.userId !== requester.id) {
    throw new HttpError(403, 'You do not have permission to access this invoice.');
  }

  let invoice = dbGetInvoiceByOrderNumber(clean);
  if (!invoice) {
    const cfg = dbGetCommerceConfig();
    const nowMillis = Date.now();
    invoice = {
      invoiceNumber: `INV-${entry.order.orderNumber.replace(/^OF-/i, '')}`,
      orderNumber: entry.order.orderNumber,
      userId: entry.order.userId,
      orderRef: entry.order.orderRef,
      issueDate: entry.order.date,
      storeName: cfg.storeName || 'Offside Apparell',
      currency: cfg.currency || 'USD',
      customerName:
        `${entry.shipping.firstName} ${entry.shipping.lastName}`.trim() || 'Customer',
      destination: `${entry.shipping.city}, ${entry.shipping.country}`.slice(0, 120),
      items: entry.order.items.map((it) => ({
        title: it.title,
        size: it.size,
        color: it.color,
        quantity: it.quantity,
        unitPrice: it.price,
        lineTotal: it.price * it.quantity,
      })),
      shippingMethod: entry.order.shippingMethod,
      paymentMethod: entry.order.paymentMethod,
      ...(entry.order.discountCode ? { discountCode: entry.order.discountCode } : {}),
      ...(typeof entry.order.discountPercentage === 'number'
        ? { discountPercentage: entry.order.discountPercentage }
        : {}),
      taxRatePercent: cfg.taxRatePercent,
      subtotal: entry.order.subtotal,
      discountAmount: entry.order.discountAmount,
      shippingAmount: entry.order.shippingAmount,
      taxAmount: entry.order.taxAmount,
      total: entry.order.total,
      estimatedDelivery: entry.order.estimatedDelivery,
      paymentStatus: 'PAID',
      orderStatus: entry.order.status,
      dispatchCourier: entry.order.dispatchCourier,
      trackingNumber: entry.order.trackingNumber,
      createdAtMillis: entry.order.createdAtMillis || nowMillis,
      updatedAtMillis: nowMillis,
    };
    dbSaveInvoice(invoice);
  }
  return { invoice, shipping: entry.shipping };
}

export function getOrdersForUser(userId: string): CustomerOrderRecord[] {
  return dbListOrdersForUser(userId);
}

export function getOrderShippingOnServer(
  orderNumber: string,
  requester: SessionAccount
): OrderPrivateShippingInfo | null {
  const found = dbGetOrderEntry(orderNumber);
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
  const found = dbGetOrderEntry(clean);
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

  return runInTransaction(() => {
    const found = dbGetOrderEntry(cleanOrderNum);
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
    found.order.dispatchCourier = (
      params.courier ||
      found.order.dispatchCourier ||
      'Express Priority Courier'
    ).slice(0, 100);
    found.order.trackingNumber = (
      params.trackingNumber ||
      found.order.trackingNumber ||
      ''
    ).slice(0, 64);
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

    dbSaveOrderEntry(found);
    dbUpdateInvoiceStatus({
      orderNumber: cleanOrderNum,
      orderStatus: params.nextStatus,
      dispatchCourier: found.order.dispatchCourier,
      trackingNumber: found.order.trackingNumber,
    });
    dbAppendSyncLog(
      `DISPATCH_${params.nextStatus.toUpperCase().replace(/\s+/g, '_')}`,
      `@${actor.username} updated Order ${cleanOrderNum} to "${params.nextStatus}" (${found.order.dispatchCourier}).`,
      'success'
    );
    return found.order;
  });
}

export function getWooSyncState(): WooSyncState {
  return dbGetWooSyncState();
}

export function updateWooSyncState(updates: Partial<WooSyncState>): WooSyncState {
  return runInTransaction(() => {
    const current = dbGetWooSyncState();
    const updated: WooSyncState = {
      ...current,
      ...updates,
      productLinks: updates.productLinks ?? current.productLinks,
      orderLinks: updates.orderLinks ?? current.orderLinks,
    };
    dbSaveWooSyncState(updated);
    return updated;
  });
}

export function getEffectiveServerProducts(additionalProducts?: Product[]): Product[] {
  const deletedSet = new Set(dbListDeletedProductIds());
  const patches = dbGetProductPatches();
  const createdProducts = dbListCreatedProducts();

  const mergedBase = INITIAL_PRODUCTS.filter((p) => !deletedSet.has(p.id)).map((p) => {
    const patch = patches[p.id];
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

  const createdVisible = createdProducts.filter((p) => !deletedSet.has(p.id));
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
  const { wooProductId, productData, actorLabel } = params;

  return runInTransaction(() => {
    const createdProducts = dbListCreatedProducts();
    let linkedLocalId = dbGetWooLinkedLocalProductId(wooProductId);

    if (!linkedLocalId && productData.skuCode) {
      const existingBySku =
        createdProducts.find((p) => p.skuCode.toLowerCase() === productData.skuCode.toLowerCase()) ||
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
      dbUnmarkProductDeleted(linkedLocalId);
      const existingCreated = dbGetCreatedProductById(linkedLocalId);
      if (existingCreated) {
        const updated: Product = {
          ...existingCreated,
          ...productData,
          id: linkedLocalId,
          sizes,
          stockBySize,
          inventoryQuantity: totalQty,
          inStock: totalQty > 0,
        };
        dbSaveCreatedProduct(updated, false);
        dbLinkWooProduct(linkedLocalId, wooProductId);
        dbAppendSyncLog(
          'WOO_PRODUCT_UPDATED',
          `${actorLabel} synced "${updated.title}" from WooCommerce #${wooProductId} (${totalQty} units).`,
          'info'
        );
        return { action: 'updated', product: updated };
      }

      const baseProd = INITIAL_PRODUCTS.find((p) => p.id === linkedLocalId);
      if (baseProd) {
        const prevPatch = dbGetProductPatch(linkedLocalId) || {};
        const nextPatch: ProductVariantPatch = {
          ...prevPatch,
          category: productData.category,
          sizingType: productData.sizingType,
          sizes,
          stockBySize,
          price: productData.price,
          compareAtPrice: productData.compareAtPrice,
        };
        dbSaveProductPatch(linkedLocalId, nextPatch);
        dbLinkWooProduct(linkedLocalId, wooProductId);
        const merged: Product = {
          ...baseProd,
          ...nextPatch,
          sizes,
          stockBySize,
          inventoryQuantity: totalQty,
          inStock: totalQty > 0,
        };
        dbAppendSyncLog(
          'WOO_PRODUCT_UPDATED',
          `${actorLabel} updated "${merged.title}" from WooCommerce #${wooProductId} (${totalQty} units).`,
          'info'
        );
        return { action: 'updated', product: merged };
      }
    }

    const newId = `offside-woo-${wooProductId}`;
    const existingAlready = dbGetCreatedProductById(newId);
    const created: Product = {
      ...productData,
      id: newId,
      sizes,
      stockBySize,
      inventoryQuantity: totalQty,
      inStock: totalQty > 0,
    };
    dbUnmarkProductDeleted(newId);
    dbSaveCreatedProduct(created, !existingAlready);
    dbLinkWooProduct(newId, wooProductId);
    dbAppendSyncLog(
      'WOO_PRODUCT_IMPORTED',
      `${actorLabel} imported "${created.title}" from WooCommerce #${wooProductId} (${totalQty} units).`,
      'success'
    );
    return { action: existingAlready ? 'updated' : 'created', product: created };
  });
}

export function removeWooSyncedProductOnServer(wooProductId: number, actorLabel: string): boolean {
  return runInTransaction(() => {
    const linkedLocalId = dbGetWooLinkedLocalProductId(wooProductId);
    if (!linkedLocalId) return false;
    dbDeleteCreatedProduct(linkedLocalId);
    dbMarkProductDeleted(linkedLocalId);
    dbDeleteProductPatch(linkedLocalId);
    dbUnlinkWooProduct(linkedLocalId);
    dbAppendSyncLog(
      'WOO_PRODUCT_REMOVED',
      `${actorLabel} archived SKU ${linkedLocalId} after WooCommerce #${wooProductId} deletion.`,
      'warning'
    );
    return true;
  });
}

export function upsertWooSyncedOrderOnServer(params: {
  wooOrderId: number;
  entry: PersistedOrderEntry;
  actorLabel: string;
}): { action: 'created' | 'updated'; orderNumber: string } {
  const { wooOrderId, entry, actorLabel } = params;

  return runInTransaction(() => {
    const existingNumber = dbGetWooLinkedOrderNumber(wooOrderId);
    const targetOrderNum = existingNumber || entry.order.orderNumber;
    const existingEntry = dbGetOrderEntry(targetOrderNum);

    if (existingEntry) {
      dbSaveOrderEntry({
        ...existingEntry,
        order: {
          ...existingEntry.order,
          ...entry.order,
          orderNumber: targetOrderNum,
        },
        shipping: entry.shipping,
        tracking: {
          ...entry.tracking,
          orderNumber: targetOrderNum,
        },
      });
      dbLinkWooOrder(targetOrderNum, wooOrderId);
      dbAppendSyncLog(
        'WOO_ORDER_UPDATED',
        `${actorLabel} synced WooCommerce Order #${wooOrderId} -> ${targetOrderNum} (${entry.order.status}).`,
        'info'
      );
      return { action: 'updated', orderNumber: targetOrderNum };
    }

    const normalizedEntry: PersistedOrderEntry = {
      ...entry,
      order: { ...entry.order, orderNumber: targetOrderNum },
      tracking: { ...entry.tracking, orderNumber: targetOrderNum },
    };
    dbSaveOrderEntry(normalizedEntry);
    dbLinkWooOrder(targetOrderNum, wooOrderId);
    dbAppendSyncLog(
      'WOO_ORDER_IMPORTED',
      `${actorLabel} imported WooCommerce Order #${wooOrderId} as ${targetOrderNum} ($${entry.order.total}).`,
      'success'
    );
    return { action: 'created', orderNumber: targetOrderNum };
  });
}

export function getOrderEntryForWooSync(orderNumber: string): PersistedOrderEntry | null {
  return dbGetOrderEntry(orderNumber);
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
