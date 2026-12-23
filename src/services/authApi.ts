import type {
  CartItem,
  CheckoutCustomerInfo,
  ConfirmedOrder,
  CustomerOrderRecord,
  GarmentSize,
  OrderPrivateShippingInfo,
  OrderStatus,
  PaynowConfigStatus,
  PaynowInitResult,
  PaynowPaymentMode,
  PaynowStatusResult,
  Product,
  RightsProfileDefinition,
  SalesInvoiceRecord,
  SessionAccount,
  ShipmentTrackingRecord,
  StaffMemberSummary,
  StaffPermission,
  StockAlarm,
  StockAlarmType,
  StoreCommerceConfig,
  SyncLogEntry,
  WooCommerceStatus,
  WooCommerceSyncSummary,
  WooCommerceTestResult,
} from '../types/store';

export interface PublicStoreOverlay {
  createdProducts: Product[];
  productPatches: Record<
    string,
    {
      category?: Product['category'];
      sizingType?: Product['sizingType'];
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
  >;
  deletedProductIds: string[];
  commerceConfig?: StoreCommerceConfig;
  wooLinkedProductIds?: string[];
  wooConfigured?: boolean;
  wooStoreHost?: string | null;
  wooLastSyncAt?: string | null;
}

export interface BootstrapStatus {
  needsSuperuserClaim: boolean;
  suggestedUsername: string;
  envConfigured: boolean;
}

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return RAW_API_BASE ? `${RAW_API_BASE}${normalized}` : normalized;
}

async function apiJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(resolveApiUrl(url), { ...options, headers });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    const trimmed = text.trim();
    if (trimmed.startsWith('<')) {
      throw new Error('Server API returned HTML instead of JSON.');
    }
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }
  if (!res.ok) {
    const errMsg = typeof parsed.error === 'string' ? parsed.error : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return parsed as T;
}

export function getAuthBootstrapStatus(): Promise<BootstrapStatus> {
  return apiJson<BootstrapStatus>('/api/auth/bootstrap-status');
}

export function claimSuperuser(params: {
  username: string;
  password: string;
  fullName?: string;
  email?: string;
}): Promise<{ user: SessionAccount; token: string }> {
  return apiJson('/api/auth/bootstrap-superuser', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function signupCustomer(params: {
  fullName: string;
  username: string;
  email: string;
  password: string;
}): Promise<{ user: SessionAccount; token: string }> {
  return apiJson('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function loginWithCredentials(params: {
  identifier: string;
  password: string;
}): Promise<{ user: SessionAccount; token: string }> {
  return apiJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function logoutSession(token: string): Promise<{ ok: boolean }> {
  return apiJson('/api/auth/logout', { method: 'POST' }, token);
}

// ================= OWNER-ONLY AUTH VAULT BACKUP & RESTORE =================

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

export interface AuthVaultRestoreResult {
  restoredSuperuser: boolean;
  restoredUsers: number;
  restoredProfiles: number;
  bootstrapStatus: BootstrapStatus;
}

export function exportAuthVaultApi(firebaseIdToken: string): Promise<AuthVaultSnapshot> {
  return apiJson<AuthVaultSnapshot>('/api/admin/auth-vault/export', {}, firebaseIdToken);
}

export function restoreAuthVaultApi(
  firebaseIdToken: string,
  payload: AuthVaultSnapshot
): Promise<AuthVaultRestoreResult> {
  return apiJson<AuthVaultRestoreResult>(
    '/api/admin/auth-vault/restore',
    { method: 'POST', body: JSON.stringify(payload) },
    firebaseIdToken
  );
}

// ================= STAFF & USER RIGHTS PROFILES (SUPERUSER ONLY) =================

export function fetchStaffList(token: string): Promise<{ staff: StaffMemberSummary[] }> {
  return apiJson('/api/staff', {}, token);
}

export interface RegisteredUserSummary {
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

export function fetchAllRegisteredUsersApi(
  token: string
): Promise<{ users: RegisteredUserSummary[] }> {
  return apiJson('/api/admin/users', {}, token);
}

export function uploadProductImageApi(
  token: string,
  dataUrl: string
): Promise<{ url: string; bytes: number; format: string }> {
  return apiJson(
    '/api/store/products/upload-image',
    { method: 'POST', body: JSON.stringify({ dataUrl }) },
    token
  );
}

export function createStaffAccountApi(
  token: string,
  params: {
    fullName: string;
    username: string;
    email: string;
    password: string;
    permissions: StaffPermission[];
    rightsProfileName?: string;
  }
): Promise<{ staff: StaffMemberSummary }> {
  return apiJson('/api/staff', { method: 'POST', body: JSON.stringify(params) }, token);
}

export function updateStaffAccountApi(
  token: string,
  staffId: string,
  updates: {
    active?: boolean;
    password?: string;
    fullName?: string;
    permissions?: StaffPermission[];
    rightsProfileName?: string;
  }
): Promise<{ staff: StaffMemberSummary }> {
  return apiJson(
    `/api/staff/${encodeURIComponent(staffId)}`,
    { method: 'PATCH', body: JSON.stringify(updates) },
    token
  );
}

export function deleteStaffAccountApi(
  token: string,
  staffId: string
): Promise<{ ok: boolean }> {
  return apiJson(`/api/staff/${encodeURIComponent(staffId)}`, { method: 'DELETE' }, token);
}

export function fetchRightsProfiles(
  token: string
): Promise<{ profiles: RightsProfileDefinition[] }> {
  return apiJson('/api/staff/profiles', {}, token);
}

export function createRightsProfileApi(
  token: string,
  params: { name: string; description?: string; permissions: StaffPermission[] }
): Promise<{ profile: RightsProfileDefinition }> {
  return apiJson('/api/staff/profiles', { method: 'POST', body: JSON.stringify(params) }, token);
}

export function deleteRightsProfileApi(
  token: string,
  profileId: string
): Promise<{ ok: boolean }> {
  return apiJson(`/api/staff/profiles/${encodeURIComponent(profileId)}`, { method: 'DELETE' }, token);
}

// ================= STORE OVERLAY, OPERATIONS & ORDERS =================

export function fetchPublicStoreOverlay(): Promise<PublicStoreOverlay> {
  return apiJson('/api/store/public');
}

export function fetchOperationsSnapshot(token: string): Promise<{
  orders: CustomerOrderRecord[];
  stockAlarms: StockAlarm[];
  commerceConfig: StoreCommerceConfig | null;
  syncLogs: SyncLogEntry[];
}> {
  return apiJson('/api/store/operations', {}, token);
}

export function createProductOnServerApi(
  token: string,
  productInput: Omit<Product, 'id' | 'skuCode' | 'handle'>
): Promise<{ product: Product; overlay: PublicStoreOverlay }> {
  return apiJson('/api/store/products', { method: 'POST', body: JSON.stringify(productInput) }, token);
}

export function updateProductVariantsOnServerApi(
  token: string,
  productId: string,
  baseProduct: Product,
  updates: {
    category?: Product['category'];
    sizingType?: Product['sizingType'];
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
): Promise<{ ok: boolean; overlay: PublicStoreOverlay }> {
  return apiJson(
    `/api/store/products/${encodeURIComponent(productId)}`,
    { method: 'PATCH', body: JSON.stringify({ baseProduct, updates }) },
    token
  );
}

export function deleteProductOnServerApi(
  token: string,
  productId: string
): Promise<{ ok: boolean; overlay: PublicStoreOverlay }> {
  return apiJson(`/api/store/products/${encodeURIComponent(productId)}`, { method: 'DELETE' }, token);
}

export function sendStockAlarmOnServerApi(
  token: string,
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
  }
): Promise<{ alarm: StockAlarm }> {
  return apiJson('/api/store/alarms', { method: 'POST', body: JSON.stringify(params) }, token);
}

export function acknowledgeAlarmOnServerApi(token: string, alarmId: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/store/alarms/${encodeURIComponent(alarmId)}/ack`, { method: 'PATCH' }, token);
}

export function deleteAlarmOnServerApi(token: string, alarmId: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/store/alarms/${encodeURIComponent(alarmId)}`, { method: 'DELETE' }, token);
}

export function saveCommerceConfigOnServerApi(
  token: string,
  cfg: StoreCommerceConfig
): Promise<{ ok: boolean; commerceConfig: StoreCommerceConfig; overlay: PublicStoreOverlay }> {
  return apiJson('/api/store/commerce/config', { method: 'PUT', body: JSON.stringify(cfg) }, token);
}

export function runCommerceAuditOnServerApi(
  token: string,
  currentProducts: Product[]
): Promise<{
  ok: boolean;
  auditedCount: number;
  alertsTriggered: number;
  message: string;
  commerceConfig: StoreCommerceConfig;
  overlay: PublicStoreOverlay;
}> {
  return apiJson(
    '/api/store/commerce/audit',
    { method: 'POST', body: JSON.stringify({ currentProducts }) },
    token
  );
}

export function appendSyncLogOnServerApi(
  token: string,
  event: string,
  details: string,
  status: 'success' | 'info' | 'warning'
): Promise<{ ok: boolean }> {
  return apiJson(
    '/api/store/commerce/log',
    { method: 'POST', body: JSON.stringify({ event, details, status }) },
    token
  );
}

export function createOrderOnServerApi(
  token: string,
  params: {
    items: CartItem[];
    customer: CheckoutCustomerInfo;
    discountPercentage: number;
    currentProducts: Product[];
  }
): Promise<{ order: ConfirmedOrder; overlay: PublicStoreOverlay }> {
  return apiJson('/api/orders', { method: 'POST', body: JSON.stringify(params) }, token);
}

export function fetchMyServerOrdersApi(token: string): Promise<{ orders: CustomerOrderRecord[] }> {
  return apiJson('/api/orders/mine', {}, token);
}

export function fetchOrderShippingOnServerApi(
  token: string,
  orderNumber: string
): Promise<{ shipping: OrderPrivateShippingInfo | null }> {
  return apiJson(`/api/orders/${encodeURIComponent(orderNumber)}/shipping`, {}, token);
}

export function fetchOrderInvoiceOnServerApi(
  token: string,
  orderNumber: string
): Promise<{ invoice: SalesInvoiceRecord; shipping: OrderPrivateShippingInfo }> {
  return apiJson(`/api/orders/${encodeURIComponent(orderNumber)}/invoice`, {}, token);
}

export async function fetchOrderTrackingOnServerApi(
  orderNumber: string
): Promise<ShipmentTrackingRecord | null> {
  const clean = orderNumber.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(clean)) return null;
  const res = await fetch(resolveApiUrl(`/api/orders/${encodeURIComponent(clean)}/tracking`));
  if (!res.ok) return null;
  const data = (await res.json()) as { tracking?: ShipmentTrackingRecord };
  return data.tracking || null;
}

export function dispatchOrderOnServerApi(
  token: string,
  params: {
    orderNumber: string;
    nextStatus: OrderStatus;
    courier: string;
    trackingNumber: string;
    dispatchNotes?: string;
    deductStock?: boolean;
    products?: Product[];
  }
): Promise<{ order: CustomerOrderRecord }> {
  return apiJson(
    `/api/orders/${encodeURIComponent(params.orderNumber)}/dispatch`,
    { method: 'PATCH', body: JSON.stringify(params) },
    token
  );
}

// ================= PAYNOW PAYMENT GATEWAY =================

export function fetchPaynowConfigApi(): Promise<PaynowConfigStatus> {
  return apiJson('/api/payments/paynow/config');
}

export function initiatePaynowPaymentApi(
  token: string,
  params: {
    items: CartItem[];
    shippingMethod: 'express' | 'standard';
    discountCode?: string;
    discountPercentage: number;
    email?: string;
    mode: PaynowPaymentMode;
    phone?: string;
    currentProducts?: Product[];
  }
): Promise<PaynowInitResult> {
  return apiJson(
    '/api/payments/paynow/initiate',
    { method: 'POST', body: JSON.stringify(params) },
    token
  );
}

export function pollPaynowStatusApi(
  token: string,
  reference: string
): Promise<PaynowStatusResult> {
  return apiJson(`/api/payments/paynow/status/${encodeURIComponent(reference)}`, {}, token);
}

// ================= WOOCOMMERCE INTEGRATION =================

export function fetchWooCommerceStatusApi(token: string): Promise<WooCommerceStatus> {
  return apiJson('/api/integrations/woocommerce/status', {}, token);
}

export function testWooCommerceConnectionApi(token: string): Promise<WooCommerceTestResult> {
  return apiJson('/api/integrations/woocommerce/test', { method: 'POST' }, token);
}

export function updateWooCommerceSettingsApi(
  token: string,
  autoSyncOrders: boolean
): Promise<{ ok: boolean; status: WooCommerceStatus }> {
  return apiJson(
    '/api/integrations/woocommerce/settings',
    { method: 'PUT', body: JSON.stringify({ autoSyncOrders }) },
    token
  );
}

export function pullWooProductsApi(
  token: string
): Promise<WooCommerceSyncSummary & { overlay: PublicStoreOverlay }> {
  return apiJson('/api/integrations/woocommerce/sync/products/pull', { method: 'POST' }, token);
}

export function pushWooProductsApi(
  token: string,
  currentProducts: Product[]
): Promise<WooCommerceSyncSummary & { overlay: PublicStoreOverlay }> {
  return apiJson(
    '/api/integrations/woocommerce/sync/products/push',
    { method: 'POST', body: JSON.stringify({ currentProducts }) },
    token
  );
}

export function pullWooOrdersApi(token: string): Promise<WooCommerceSyncSummary> {
  return apiJson('/api/integrations/woocommerce/sync/orders/pull', { method: 'POST' }, token);
}

export function saveWooCommerceCredentialsApi(
  token: string,
  params: {
    storeUrl?: string;
    consumerKey?: string;
    consumerSecret?: string;
    webhookSecret?: string;
  }
): Promise<{ ok: boolean; status: WooCommerceStatus }> {
  return apiJson(
    '/api/integrations/woocommerce/credentials',
    { method: 'PUT', body: JSON.stringify(params) },
    token
  );
}

export function savePaynowCredentialsApi(
  token: string,
  params: {
    integrationId: string;
    integrationKey: string;
  }
): Promise<{ ok: boolean; status: PaynowConfigStatus }> {
  return apiJson(
    '/api/integrations/paynow/credentials',
    { method: 'PUT', body: JSON.stringify(params) },
    token
  );
}

// ================= CUSTOMER SAVED PROFILE & DATABASE STATS =================

export interface CustomerSavedProfile {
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

export interface ServerDatabaseStats {
  engine: string;
  status: 'connected';
  migratedFromJson: boolean;
  lastUpdatedAt: string;
  mysql?: {
    configured: boolean;
    status: 'not_configured' | 'connecting' | 'connected' | 'error';
    source?: 'env' | 'saved' | 'none';
    host: string | null;
    database: string | null;
    pendingWrites: number;
    lastSyncedAt: string | null;
    lastError: string | null;
  };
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

export function fetchCustomerProfileOnServerApi(
  token: string
): Promise<{ profile: CustomerSavedProfile | null }> {
  return apiJson('/api/customer/profile', {}, token);
}

export function saveCustomerProfileOnServerApi(
  token: string,
  profile: CustomerSavedProfile
): Promise<{ profile: CustomerSavedProfile }> {
  return apiJson(
    '/api/customer/profile',
    { method: 'PUT', body: JSON.stringify(profile) },
    token
  );
}

export function fetchDatabaseStatsApi(token: string): Promise<ServerDatabaseStats> {
  return apiJson('/api/store/database/stats', {}, token);
}

export async function downloadDatabaseExportApi(
  token: string,
  format: 'db' | 'sql'
): Promise<void> {
  const res = await fetch(resolveApiUrl(`/api/store/database/export?format=${format}`), {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = format === 'sql' ? 'offside.sql' : 'offside.db';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export function syncMysqlDatabaseApi(
  token: string,
  action: 'test' | 'pull' | 'push' | 'flush'
): Promise<{
  action: 'test' | 'pull' | 'push' | 'flush';
  ok?: boolean;
  message?: string;
  pulledRows?: number;
  pushedRows?: number;
  mysql: NonNullable<ServerDatabaseStats['mysql']>;
  stats: ServerDatabaseStats;
}> {
  return apiJson(
    '/api/store/database/mysql/sync',
    { method: 'POST', body: JSON.stringify({ action }) },
    token
  );
}

export function saveMysqlConnectionStringApi(
  token: string,
  payload:
    | string
    | {
        connectionString?: string;
        host?: string;
        port?: number;
        database?: string;
        username?: string;
        password?: string;
      }
): Promise<{
  action: 'save';
  ok: boolean;
  message: string;
  mysql: NonNullable<ServerDatabaseStats['mysql']>;
  stats: ServerDatabaseStats;
}> {
  const body =
    typeof payload === 'string'
      ? { action: 'save', connectionString: payload }
      : { action: 'save', ...payload };
  return apiJson(
    '/api/store/database/mysql/connection',
    { method: 'POST', body: JSON.stringify(body) },
    token
  );
}

export function clearMysqlConnectionStringApi(
  token: string
): Promise<{
  action: 'clear';
  ok: boolean;
  message: string;
  mysql: NonNullable<ServerDatabaseStats['mysql']>;
  stats: ServerDatabaseStats;
}> {
  return apiJson(
    '/api/store/database/mysql/connection',
    { method: 'POST', body: JSON.stringify({ action: 'clear' }) },
    token
  );
}

export function resetServerDatabaseApi(
  token: string,
  options?: { preserveAccounts?: boolean }
): Promise<{
  ok: boolean;
  mysqlReset: boolean;
  message: string;
  stats: ServerDatabaseStats;
}> {
  return apiJson(
    '/api/store/database/reset',
    {
      method: 'POST',
      body: JSON.stringify({
        confirm: 'RESET',
        preserveAccounts: options?.preserveAccounts !== false,
      }),
    },
    token
  );
}
