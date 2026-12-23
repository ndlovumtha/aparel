export type GarmentSize = string;

export const ALL_GARMENT_SIZES: GarmentSize[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

export const STOREFRONT_CATEGORIES = [
  'Offside Sportswear',
  'Offside Industrial',
  'Makokoba University',
  'Sabeth Corporate Wear',
] as const;

export type StorefrontCategory = (typeof STOREFRONT_CATEGORIES)[number];

export type ProductCategory = string;

export const PREDEFINED_PRODUCT_CATEGORIES: string[] = [...STOREFRONT_CATEGORIES];

export function normalizeProductCategory(rawCategory?: string): StorefrontCategory {
  const lower = String(rawCategory || '').trim().toLowerCase();
  if (!lower) return 'Offside Sportswear';
  if (lower.includes('makokoba') || lower.includes('university') || lower.includes('campus')) {
    return 'Makokoba University';
  }
  if (
    lower.includes('industrial') ||
    lower.includes('workwear') ||
    lower.includes('ppe') ||
    lower.includes('safety') ||
    lower.includes('overall') ||
    lower.includes('coverall')
  ) {
    return 'Offside Industrial';
  }
  if (
    lower.includes('sabeth') ||
    lower.includes('corporate') ||
    lower.includes('office') ||
    lower.includes('hospitality') ||
    lower.includes('formal') ||
    lower.includes('executive')
  ) {
    return 'Sabeth Corporate Wear';
  }
  return 'Offside Sportswear';
}

export type SizingType =
  | 'apparel_alpha'
  | 'bottoms_waist'
  | 'footwear_us'
  | 'dual_fit'
  | 'accessories_one_size'
  | 'youth_alpha'
  | 'custom';

export interface SizingTypePreset {
  id: SizingType;
  label: string;
  shortLabel: string;
  description: string;
  availableSizes: string[];
  defaultSelectedSizes: string[];
}

export const SIZING_TYPE_PRESETS: SizingTypePreset[] = [
  {
    id: 'apparel_alpha',
    label: 'Apparel Alpha (XS–XXL)',
    shortLabel: 'Alpha (XS–XXL)',
    description: 'Jerseys, tops, jackets & competition outerwear',
    availableSizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    defaultSelectedSizes: ['XS', 'S', 'M', 'L', 'XL'],
  },
  {
    id: 'bottoms_waist',
    label: 'Waist / Numeric (28–38)',
    shortLabel: 'Waist (28–38)',
    description: 'Shorts, running tights & tailored track pants',
    availableSizes: ['28', '30', '32', '34', '36', '38'],
    defaultSelectedSizes: ['28', '30', '32', '34', '36'],
  },
  {
    id: 'footwear_us',
    label: 'Footwear (US 1–13)',
    shortLabel: 'Footwear (1–13)',
    description: 'Track spikes, pitch cleats & training shoes',
    availableSizes: [
      'US 1',
      'US 2',
      'US 3',
      'US 4',
      'US 5',
      'US 6',
      'US 7',
      'US 8',
      'US 9',
      'US 10',
      'US 11',
      'US 12',
      'US 13',
    ],
    defaultSelectedSizes: [
      'US 1',
      'US 2',
      'US 3',
      'US 4',
      'US 5',
      'US 6',
      'US 7',
      'US 8',
      'US 9',
      'US 10',
      'US 11',
      'US 12',
      'US 13',
    ],
  },
  {
    id: 'dual_fit',
    label: 'Dual Fit (S/M–L/XL)',
    shortLabel: 'Dual Fit',
    description: 'Compression sleeves, socks, gloves & fitted caps',
    availableSizes: ['XS/S', 'S/M', 'M/L', 'L/XL'],
    defaultSelectedSizes: ['S/M', 'M/L', 'L/XL'],
  },
  {
    id: 'accessories_one_size',
    label: 'One Size / Universal Gear',
    shortLabel: 'One Size',
    description: 'Bags, hydration flasks, towels & accessories',
    availableSizes: ['ONE SIZE'],
    defaultSelectedSizes: ['ONE SIZE'],
  },
  {
    id: 'youth_alpha',
    label: 'Youth / Junior (YXS–YXL)',
    shortLabel: 'Youth (YXS–YXL)',
    description: 'Junior academy & youth training kits',
    availableSizes: ['YXS', 'YS', 'YM', 'YL', 'YXL'],
    defaultSelectedSizes: ['YS', 'YM', 'YL', 'YXL'],
  },
  {
    id: 'custom',
    label: 'Custom Sizes',
    shortLabel: 'Custom',
    description: 'Define custom size labels specific to the product',
    availableSizes: [],
    defaultSelectedSizes: ['STD'],
  },
];

export const ALL_SIZING_TYPES: SizingType[] = SIZING_TYPE_PRESETS.map((p) => p.id);

export interface Product {
  id: string;
  skuCode: string;
  title: string;
  handle: string;
  tagline: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  currency: string;
  category: ProductCategory;
  sizingType?: SizingType;
  discipline: 'Track & Field' | 'Pitch & Field' | 'Endurance' | 'Recovery' | 'All';
  image: string;
  detailImage?: string;
  sizes: GarmentSize[];
  colors: { name: string; hex: string }[];
  inStock: boolean;
  inventoryQuantity: number;
  stockBySize?: Partial<Record<GarmentSize, number>>;
  stockFloor?: number;
  stockCeiling?: number;
  weightGsm: number;
  fabricSpecs: {
    composition: string;
    treatment: string;
    seamType: string;
    breathabilityRating: string;
  };
  athleteFitNotes: string;
  featured?: boolean;
}

export type StockAlarmType = 'BELOW_FLOOR' | 'ABOVE_CEILING' | 'OUT_OF_STOCK';

export interface StockAlarm {
  id: string;
  productId: string;
  productTitle: string;
  alarmType: StockAlarmType;
  triggerScope: 'total' | 'size';
  size?: GarmentSize;
  currentQuantity: number;
  threshold: number;
  acknowledged: boolean;
  recipientEmail: string;
  message: string;
  createdAtMillis: number;
}

export interface CartItem {
  id: string; // unique item line id
  productId: string;
  title: string;
  price: number;
  size: string;
  color: string;
  quantity: number;
  image: string;
}

export interface StoreCommerceConfig {
  storeName: string;
  currency: 'USD' | 'EUR' | 'GBP';
  taxRatePercent: number;
  expressShippingFee: number;
  standardShippingFee: number;
  freeShippingThreshold: number;
  autoDeductStock: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  lastAuditAt: string | null;
  itemsCount: number;
}

export interface SyncLogEntry {
  id: string;
  timestamp: string;
  event: string;
  details: string;
  status: 'success' | 'info' | 'warning';
}

export type PaynowPaymentMode = 'web' | 'ecocash' | 'onemoney';

export interface PaynowConfigStatus {
  configured: boolean;
  credentialSource?: 'env' | 'saved' | 'none';
  modes: PaynowPaymentMode[];
}

export interface PaynowInitResult {
  reference: string;
  mode: PaynowPaymentMode;
  amount: number;
  currency: string;
  status: string;
  redirectUrl?: string;
  instructions?: string;
  innbucksInfo?: {
    authorizationcode: string;
    deep_link_url: string;
    qr_code: string;
    expires_at?: string;
  }[];
}

export interface PaynowStatusResult {
  reference: string;
  mode: PaynowPaymentMode;
  amount: number;
  status: string;
  paid: boolean;
  paynowReference?: string;
  consumed?: boolean;
}

export interface WooCommerceStatus {
  configured: boolean;
  publicSyncActive?: boolean;
  credentialSource?: 'env' | 'saved' | 'none';
  webhookSecretConfigured: boolean;
  storeUrl?: string | null;
  storeHost: string | null;
  webhookUrl: string;
  autoSyncOrders: boolean;
  lastSyncAt: string | null;
  lastSyncDirection: 'pull_products' | 'push_products' | 'pull_orders' | 'webhook' | null;
  lastError: string | null;
  linkedProductsCount: number;
  linkedOrdersCount: number;
}

export interface WooCommerceTestResult {
  ok: boolean;
  storeHost: string;
  storeName?: string;
  wcVersion?: string;
  currency?: string;
  latencyMs: number;
  message: string;
}

export interface WooCommerceSyncSummary {
  ok: boolean;
  direction: 'pull_products' | 'push_products' | 'pull_orders';
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  message: string;
  status: WooCommerceStatus;
}

export interface CheckoutCustomerInfo {
  email: string;
  firstName: string;
  lastName: string;
  athleteId?: string;
  clubOrTeam?: string;
  address: string;
  apartment?: string;
  city: string;
  postalCode: string;
  country: string;
  phone: string;
  shippingMethod: 'express' | 'standard';
  paymentMethod: 'card' | 'offside_vault' | 'apple_pay' | 'paynow';
  paynowMode?: PaynowPaymentMode;
  paynowReference?: string;
  discountCode: string;
  discountPercentage: number;
}

export type OrderStatus = 'Confirmed' | 'Preparing Shipment' | 'Dispatched' | 'Delivered';

export interface ConfirmedOrder {
  orderNumber: string;
  invoiceNumber?: string;
  orderRef: string;
  date: string;
  items: CartItem[];
  customer: CheckoutCustomerInfo;
  subtotal: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  total: number;
  estimatedDelivery: string;
  status: OrderStatus;
  dispatchCourier?: string;
  trackingNumber?: string;
  dispatchNotes?: string;
  dispatchedAt?: string;
  stockDeducted?: boolean;
}

export type ShipmentStatus = 'Ordered' | 'Processing' | 'Shipped' | 'Delivered';

export interface TrackingCheckpoint {
  step: ShipmentStatus;
  timestamp: string;
  location: string;
  description: string;
  completed: boolean;
  active: boolean;
}

export interface ShipmentTrackingRecord {
  orderNumber: string;
  orderRef: string;
  currentStatus: ShipmentStatus;
  courier: string;
  trackingNumber: string;
  orderDate: string;
  estimatedDelivery: string;
  athleteName: string;
  athleteId?: string;
  destination: string;
  items: { title: string; size: string; quantity: number }[];
  checkpoints: TrackingCheckpoint[];
}

export type AccountRole = 'superuser' | 'staff' | 'customer';

export type StaffPermission =
  | 'view_stock_alarms'
  | 'manage_stock_thresholds'
  | 'manage_catalog_variants'
  | 'view_dispatch_orders'
  | 'execute_order_dispatch'
  | 'manage_integrations';

export const ALL_STAFF_PERMISSIONS: StaffPermission[] = [
  'view_stock_alarms',
  'manage_stock_thresholds',
  'manage_catalog_variants',
  'view_dispatch_orders',
  'execute_order_dispatch',
  'manage_integrations',
];

export interface StaffPermissionMeta {
  key: StaffPermission;
  label: string;
  module: 'Stock & Alarms' | 'Inventory' | 'Order Dispatch' | 'Commerce Core';
  description: string;
}

export const STAFF_PERMISSION_CATALOG: StaffPermissionMeta[] = [
  {
    key: 'view_stock_alarms',
    label: 'View Stock & Alarms',
    module: 'Stock & Alarms',
    description: 'Inspect per-size warehouse stock counts, floor/ceiling limits, and active alarms.',
  },
  {
    key: 'manage_stock_thresholds',
    label: 'Edit Stock & Trigger Alarms',
    module: 'Stock & Alarms',
    description: 'Adjust per-size quantities, batch restock, set floor/ceiling limits, and dispatch/clear alarms.',
  },
  {
    key: 'manage_catalog_variants',
    label: 'Manage Inventory, Sizes & Colors',
    module: 'Inventory',
    description: 'Add inventory products with predefined categories, edit sizes, manage color swatches, and remove discontinued SKUs.',
  },
  {
    key: 'view_dispatch_orders',
    label: 'View Dispatch Queue & Addresses',
    module: 'Order Dispatch',
    description: 'Inspect customer order manifests, line items, and private shipping destinations.',
  },
  {
    key: 'execute_order_dispatch',
    label: 'Execute Shipments & Tracking',
    module: 'Order Dispatch',
    description: 'Assign couriers/airbills, advance shipment statuses, and mark orders dispatched or delivered.',
  },
  {
    key: 'manage_integrations',
    label: 'Manage Commerce Core & Logs',
    module: 'Commerce Core',
    description: 'Configure internal checkout tax/shipping rates, run catalog integrity audits, and view audit logs.',
  },
];

export interface RightsProfileDefinition {
  id: string;
  name: string;
  description: string;
  permissions: StaffPermission[];
  builtIn?: boolean;
}

export const DEFAULT_RIGHTS_PROFILES: RightsProfileDefinition[] = [
  {
    id: 'profile-inventory-specialist',
    name: 'Inventory & Alarms Specialist',
    description: 'Monitors warehouse levels, adjusts per-size stock, and handles floor/ceiling alarms.',
    permissions: ['view_stock_alarms', 'manage_stock_thresholds'],
    builtIn: true,
  },
  {
    id: 'profile-dispatch-coordinator',
    name: 'Order Dispatch Coordinator',
    description: 'Reviews customer destinations, prepares picking manifests, and dispatches shipments.',
    permissions: ['view_dispatch_orders', 'execute_order_dispatch'],
    builtIn: true,
  },
  {
    id: 'profile-catalog-merchandiser',
    name: 'Inventory Merchandiser',
    description: 'Adds inventory garments with predefined categories, configures sizes/color variants, and monitors stock.',
    permissions: ['view_stock_alarms', 'manage_catalog_variants'],
    builtIn: true,
  },
  {
    id: 'profile-integrations-specialist',
    name: 'Commerce Engine Specialist',
    description: 'Maintains internal checkout pricing, shipping rules, catalog audits, and audit logs.',
    permissions: ['manage_integrations'],
    builtIn: true,
  },
  {
    id: 'profile-warehouse-auditor',
    name: 'Operations Viewer (Read-Only)',
    description: 'Audits stock counts, alarms, and order queues without modifying inventory or shipments.',
    permissions: ['view_stock_alarms', 'view_dispatch_orders'],
    builtIn: true,
  },
  {
    id: 'profile-full-operations',
    name: 'Full Operations Staff',
    description: 'Complete day-to-day operational access across stock, catalog, dispatch, and commerce engine.',
    permissions: [...ALL_STAFF_PERMISSIONS],
    builtIn: true,
  },
];

export interface SessionAccount {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: AccountRole;
  active: boolean;
  createdAt: string;
  permissions: StaffPermission[];
  rightsProfileName?: string;
}

export interface StaffMemberSummary {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: 'staff';
  active: boolean;
  createdAt: string;
  createdBy?: string;
  permissions: StaffPermission[];
  rightsProfileName?: string;
}

export interface CustomerOrderItem {
  productId: string;
  title: string;
  price: number;
  size: string;
  color: string;
  quantity: number;
}

export interface CustomerOrderRecord {
  orderNumber: string;
  invoiceNumber?: string;
  userId: string;
  orderRef: string;
  date: string;
  items: CustomerOrderItem[];
  shippingMethod: 'express' | 'standard';
  paymentMethod: 'card' | 'offside_vault' | 'apple_pay' | 'paynow';
  discountCode?: string;
  discountPercentage?: number;
  subtotal: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  total: number;
  estimatedDelivery: string;
  status: OrderStatus;
  dispatchCourier?: string;
  trackingNumber?: string;
  dispatchNotes?: string;
  dispatchedAt?: string;
  stockDeducted?: boolean;
  createdAtMillis: number;
  source?: 'firestore' | 'server';
}

export interface OrderPrivateShippingInfo {
  email: string;
  firstName: string;
  lastName: string;
  athleteId?: string;
  clubOrTeam?: string;
  address: string;
  apartment?: string;
  city: string;
  postalCode: string;
  country: string;
  phone: string;
}

export interface SalesInvoiceItem {
  title: string;
  size: string;
  color?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface SalesInvoiceRecord {
  invoiceNumber: string;
  orderNumber: string;
  userId: string;
  orderRef: string;
  issueDate: string;
  storeName: string;
  currency: 'USD' | 'EUR' | 'GBP';
  customerName: string;
  destination: string;
  items: SalesInvoiceItem[];
  shippingMethod: 'express' | 'standard';
  paymentMethod: 'card' | 'offside_vault' | 'apple_pay' | 'paynow';
  discountCode?: string;
  discountPercentage?: number;
  taxRatePercent?: number;
  subtotal: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  total: number;
  estimatedDelivery: string;
  paymentStatus: 'PAID' | 'PENDING' | 'REFUNDED';
  orderStatus: OrderStatus;
  dispatchCourier?: string;
  trackingNumber?: string;
  createdAtMillis: number;
  updatedAtMillis: number;
}
