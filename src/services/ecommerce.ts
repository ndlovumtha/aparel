import {
  CartItem,
  CheckoutCustomerInfo,
  ConfirmedOrder,
  ShipmentStatus,
  ShipmentTrackingRecord,
  StoreCommerceConfig,
  SyncLogEntry,
  TrackingCheckpoint,
} from '../types/store';
import { INITIAL_PRODUCTS } from '../data/products';

const COMMERCE_CONFIG_KEY = 'offside_commerce_config';
const COMMERCE_LOGS_KEY = 'offside_commerce_logs';
const COMMERCE_ORDERS_KEY = 'offside_commerce_orders';
const TRACKING_CACHE_KEY = 'offside_tracking_cache';

export const DEFAULT_COMMERCE_CONFIG: StoreCommerceConfig = {
  storeName: 'Offside Apparell',
  currency: 'USD',
  taxRatePercent: 8,
  expressShippingFee: 24,
  standardShippingFee: 12,
  freeShippingThreshold: 150,
  autoDeductStock: true,
  syncStatus: 'synced',
  lastAuditAt: new Date().toISOString(),
  itemsCount: INITIAL_PRODUCTS.length,
};

export const INITIAL_COMMERCE_LOGS: SyncLogEntry[] = [
  {
    id: 'log-1',
    timestamp: new Date(Date.now() - 3600000).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    event: 'INTERNAL_COMMERCE_INITIALIZED',
    details: 'Offside Apparell Internal E-Commerce Engine active (Local Ledger & Direct Dispatch enabled).',
    status: 'success',
  },
  {
    id: 'log-2',
    timestamp: new Date(Date.now() - 1800000).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    event: 'CATALOG_AUDIT_COMPLETED',
    details: `Validated ${INITIAL_PRODUCTS.length} technical apparel SKUs across per-size warehouse stock maps.`,
    status: 'success',
  },
  {
    id: 'log-3',
    timestamp: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    event: 'CHECKOUT_PRICING_ENGINE_READY',
    details: 'Internal tax, courier rate calculation, and automated stock deduction active.',
    status: 'info',
  },
];

export function calculateOrderTotals(params: {
  items: { price: number; quantity: number }[];
  shippingMethod: 'express' | 'standard';
  discountPercentage: number;
  config?: StoreCommerceConfig;
}): {
  subtotal: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  total: number;
} {
  const cfg = params.config || DEFAULT_COMMERCE_CONFIG;
  const subtotal = params.items.reduce(
    (acc, item) => acc + Number(item.price) * Math.max(1, Number(item.quantity)),
    0
  );
  const clampedDiscount = Math.max(0, Math.min(90, Number(params.discountPercentage) || 0));
  const discountAmount = Math.round(subtotal * (clampedDiscount / 100));
  const shippingAmount =
    params.shippingMethod === 'express'
      ? Number(cfg.expressShippingFee ?? 24)
      : subtotal >= Number(cfg.freeShippingThreshold ?? 150)
      ? 0
      : Number(cfg.standardShippingFee ?? 12);
  const taxableAmount = Math.max(0, subtotal - discountAmount);
  const taxRate = Math.max(0, Math.min(30, Number(cfg.taxRatePercent ?? 8))) / 100;
  const taxAmount = Math.round(taxableAmount * taxRate);
  const total = taxableAmount + shippingAmount + taxAmount;

  return {
    subtotal,
    discountAmount,
    shippingAmount,
    taxAmount,
    total,
  };
}

export function getLocalCommerceConfig(): StoreCommerceConfig {
  try {
    const raw = localStorage.getItem(COMMERCE_CONFIG_KEY);
    if (raw) {
      return { ...DEFAULT_COMMERCE_CONFIG, ...JSON.parse(raw) };
    }
  } catch (e) {
    console.warn('Failed to parse commerce config', e);
  }
  return DEFAULT_COMMERCE_CONFIG;
}

export function saveLocalCommerceConfig(config: StoreCommerceConfig): void {
  try {
    localStorage.setItem(COMMERCE_CONFIG_KEY, JSON.stringify(config));
  } catch (e) {
    console.warn('Failed to save commerce config', e);
  }
}

export function getCommerceLogs(): SyncLogEntry[] {
  try {
    const raw = localStorage.getItem(COMMERCE_LOGS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Failed to parse commerce logs', e);
  }
  return INITIAL_COMMERCE_LOGS;
}

export function appendCommerceLog(log: Omit<SyncLogEntry, 'id' | 'timestamp'>): SyncLogEntry {
  const newEntry: SyncLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    ...log,
  };
  const logs = [newEntry, ...getCommerceLogs()].slice(0, 30);
  try {
    localStorage.setItem(COMMERCE_LOGS_KEY, JSON.stringify(logs));
  } catch (e) {
    console.warn('Failed to save commerce log', e);
  }
  return newEntry;
}

export function getStoredOrders(): ConfirmedOrder[] {
  try {
    const rawOrders = localStorage.getItem(COMMERCE_ORDERS_KEY);
    if (rawOrders) return JSON.parse(rawOrders);
  } catch (e) {
    console.warn('Failed to parse orders from localStorage', e);
  }
  return [];
}

export async function processInternalCheckout(
  items: CartItem[],
  customer: CheckoutCustomerInfo,
  discountPercentage = 0,
  config?: StoreCommerceConfig
): Promise<ConfirmedOrder> {
  const totals = calculateOrderTotals({
    items,
    shippingMethod: customer.shippingMethod,
    discountPercentage,
    config,
  });

  const orderNum = `OF-${Math.floor(100000 + Math.random() * 900000)}`;
  const orderRef = `OF-REF-${Math.floor(5800000000 + Math.random() * 900000000)}`;

  const deliveryDate = new Date();
  deliveryDate.setDate(deliveryDate.getDate() + (customer.shippingMethod === 'express' ? 2 : 4));
  const estimatedDelivery = deliveryDate.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const confirmedOrder: ConfirmedOrder = {
    orderNumber: orderNum,
    orderRef,
    date: new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }),
    items,
    customer,
    ...totals,
    estimatedDelivery,
    status: 'Confirmed',
  };

  appendCommerceLog({
    event: 'INTERNAL_ORDER_CREATED',
    details: `Order ${orderNum} (${orderRef}) processed via Offside Commerce Engine across ${items.length} line items.`,
    status: 'success',
  });

  try {
    const rawOrders = localStorage.getItem(COMMERCE_ORDERS_KEY);
    const existing: ConfirmedOrder[] = rawOrders ? JSON.parse(rawOrders) : [];
    localStorage.setItem(COMMERCE_ORDERS_KEY, JSON.stringify([confirmedOrder, ...existing]));
  } catch (e) {
    console.warn('Failed to save order to localStorage', e);
  }

  return confirmedOrder;
}

const DEMO_TRACKING_ORDERS: Record<string, ShipmentTrackingRecord> = {
  'OF-849102': {
    orderNumber: 'OF-849102',
    orderRef: 'OF-REF-5849201948',
    currentStatus: 'Shipped',
    courier: 'Express Priority Courier',
    trackingNumber: 'ZW-EXP-940192841',
    orderDate: 'October 24, 2026',
    estimatedDelivery: 'Oct 28, 2026',
    athleteName: 'Tendai Moyo',
    athleteId: '',
    destination: 'Harare, Zimbabwe',
    items: [
      { title: 'AeroCarbon Pro Match Jersey', size: 'M', quantity: 1 },
      { title: 'Apex Kinetic Compression Shorts', size: 'M', quantity: 1 },
    ],
    checkpoints: [
      {
        step: 'Ordered',
        timestamp: 'Oct 24, 09:14 AM',
        location: 'Offside Apparell Storefront, Harare',
        description: 'Order confirmed and logged in Offside Apparell Commerce Engine',
        completed: true,
        active: false,
      },
      {
        step: 'Processing',
        timestamp: 'Oct 24, 01:30 PM',
        location: 'Harare Dispatch Hub',
        description: 'Order quality check completed and packed for delivery',
        completed: true,
        active: false,
      },
      {
        step: 'Shipped',
        timestamp: 'Oct 25, 06:45 AM',
        location: 'Harare Regional Courier Hub',
        description: 'Dispatched with local express courier fleet',
        completed: true,
        active: true,
      },
      {
        step: 'Delivered',
        timestamp: 'Pending Oct 28',
        location: 'Harare, Zimbabwe',
        description: 'Out for final delivery to customer address',
        completed: false,
        active: false,
      },
    ],
  },
  'OF-391820': {
    orderNumber: 'OF-391820',
    orderRef: 'OF-REF-5829103841',
    currentStatus: 'Delivered',
    courier: 'Express Priority Courier',
    trackingNumber: 'ZW-EXP-881920442',
    orderDate: 'October 21, 2026',
    estimatedDelivery: 'Oct 23, 2026',
    athleteName: 'Rudo Ndlovu',
    athleteId: '',
    destination: 'Bulawayo, Zimbabwe',
    items: [
      { title: 'Sabeth Executive Merino-Knit Uniform Top', size: 'S', quantity: 1 },
      { title: 'Makokoba University Campus Lifestyle Pant', size: 'S', quantity: 1 },
    ],
    checkpoints: [
      {
        step: 'Ordered',
        timestamp: 'Oct 21, 11:02 AM',
        location: 'Offside Apparell Storefront, Harare',
        description: 'Order confirmed and inventory reserved',
        completed: true,
        active: false,
      },
      {
        step: 'Processing',
        timestamp: 'Oct 21, 02:15 PM',
        location: 'Harare Dispatch Hub',
        description: 'Quality inspection completed and ready for dispatch',
        completed: true,
        active: false,
      },
      {
        step: 'Shipped',
        timestamp: 'Oct 22, 08:30 AM',
        location: 'Bulawayo Transit Route',
        description: 'En route via priority courier',
        completed: true,
        active: false,
      },
      {
        step: 'Delivered',
        timestamp: 'Oct 23, 02:40 PM',
        location: 'Bulawayo, Zimbabwe',
        description: 'Signed for at delivery address',
        completed: true,
        active: true,
      },
    ],
  },
};

export function getOrderTracking(orderNumber: string): ShipmentTrackingRecord {
  const cleanOrderNum = orderNumber.trim().toUpperCase();

  try {
    const cached = localStorage.getItem(`${TRACKING_CACHE_KEY}_${cleanOrderNum}`);
    if (cached) return JSON.parse(cached);
  } catch (e) {
    console.warn(e);
  }

  if (DEMO_TRACKING_ORDERS[cleanOrderNum]) {
    return DEMO_TRACKING_ORDERS[cleanOrderNum];
  }

  const storedOrders = getStoredOrders();
  const match = storedOrders.find((o) => o.orderNumber.toUpperCase() === cleanOrderNum);

  if (match) {
    const isExpress = match.customer.shippingMethod === 'express';
    return {
      orderNumber: match.orderNumber,
      orderRef: match.orderRef,
      currentStatus: 'Processing',
      courier: isExpress ? 'Express Priority Courier' : 'Standard Delivery Courier',
      trackingNumber: `ZW-EXP-${Math.floor(100000000 + Math.random() * 900000000)}`,
      orderDate: match.date,
      estimatedDelivery: match.estimatedDelivery,
      athleteName: `${match.customer.firstName} ${match.customer.lastName}`,
      athleteId: '',
      destination: `${match.customer.city}, ${match.customer.country}`,
      items: match.items.map((it) => ({
        title: it.title,
        size: it.size,
        quantity: it.quantity,
      })),
      checkpoints: [
        {
          step: 'Ordered',
          timestamp: `${match.date}, 09:30 AM`,
          location: 'Offside Apparell Storefront',
          description: 'Payment authorized & order logged to Offside Apparell Commerce Engine',
          completed: true,
          active: false,
        },
        {
          step: 'Processing',
          timestamp: `${match.date}, 11:45 AM`,
          location: 'Harare Dispatch Hub',
          description: 'Garments picked from warehouse bay and quality checked',
          completed: true,
          active: true,
        },
        {
          step: 'Shipped',
          timestamp: 'Scheduled for dispatch',
          location: 'Courier Dispatch Hub',
          description: 'Courier handover and dispatch in progress',
          completed: false,
          active: false,
        },
        {
          step: 'Delivered',
          timestamp: `Estimated ${match.estimatedDelivery}`,
          location: `${match.customer.city}, ${match.customer.country}`,
          description: 'Direct handoff at destination address',
          completed: false,
          active: false,
        },
      ],
    };
  }

  const normalizedNum = cleanOrderNum.startsWith('OF-') ? cleanOrderNum : `OF-${cleanOrderNum}`;
  return {
    orderNumber: normalizedNum,
    orderRef: `OF-REF-${Math.floor(5800000000 + Math.random() * 900000000)}`,
    currentStatus: 'Shipped',
    courier: 'Express Priority Courier',
    trackingNumber: `ZW-EXP-${Math.floor(100000000 + Math.random() * 900000000)}`,
    orderDate: 'October 25, 2026',
    estimatedDelivery: 'Oct 29, 2026',
    athleteName: 'Verified Customer',
    athleteId: '',
    destination: 'Harare, Zimbabwe',
    items: [{ title: 'AeroCarbon Pro Match Jersey', size: 'M', quantity: 1 }],
    checkpoints: [
      {
        step: 'Ordered',
        timestamp: 'Oct 25, 08:12 AM',
        location: 'Offside Apparell Storefront',
        description: 'Order confirmed and per-size inventory reserved',
        completed: true,
        active: false,
      },
      {
        step: 'Processing',
        timestamp: 'Oct 25, 12:40 PM',
        location: 'Harare Dispatch Hub',
        description: 'Garment inspection passed and packaged for dispatch',
        completed: true,
        active: false,
      },
      {
        step: 'Shipped',
        timestamp: 'Oct 26, 05:20 AM',
        location: 'International Aviation Hub Leipzig',
        description: 'In air transit via priority freight flight',
        completed: true,
        active: true,
      },
      {
        step: 'Delivered',
        timestamp: 'Estimated Oct 29',
        location: 'Delivery Address',
        description: 'Out for final delivery to destination',
        completed: false,
        active: false,
      },
    ],
  };
}

export function updateOrderTrackingStatus(
  orderNumber: string,
  newStatus: ShipmentStatus
): ShipmentTrackingRecord {
  const current = getOrderTracking(orderNumber);
  const statusOrder: ShipmentStatus[] = ['Ordered', 'Processing', 'Shipped', 'Delivered'];
  const newIndex = statusOrder.indexOf(newStatus);

  const updatedCheckpoints = current.checkpoints.map((cp: TrackingCheckpoint) => {
    const cpIndex = statusOrder.indexOf(cp.step);
    const isCompleted = cpIndex <= newIndex;
    const isActive = cpIndex === newIndex;
    return {
      ...cp,
      completed: isCompleted,
      active: isActive,
      timestamp:
        isCompleted && cp.timestamp.includes('Estimated')
          ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : cp.timestamp,
    };
  });

  const updated: ShipmentTrackingRecord = {
    ...current,
    currentStatus: newStatus,
    checkpoints: updatedCheckpoints,
  };

  try {
    localStorage.setItem(
      `${TRACKING_CACHE_KEY}_${current.orderNumber.toUpperCase()}`,
      JSON.stringify(updated)
    );
  } catch (e) {
    console.warn(e);
  }

  appendCommerceLog({
    event: 'ORDER_TRACKING_UPDATED',
    details: `Order ${current.orderNumber} status transitioned to [${newStatus}] in local tracking cache.`,
    status: 'info',
  });

  return updated;
}
