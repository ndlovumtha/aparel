import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  writeBatch,
  serverTimestamp,
  Unsubscribe,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  db,
  auth,
  ADMIN_BOOTSTRAP_EMAIL,
  OperationType,
  handleFirestoreError,
} from '../lib/firebase';
import {
  ALL_SIZING_TYPES,
  GarmentSize,
  Product,
  ProductCategory,
  StoreCommerceConfig,
  SizingType,
  SyncLogEntry,
  CartItem,
  CheckoutCustomerInfo,
  ConfirmedOrder,
  OrderStatus,
  ShipmentStatus,
  ShipmentTrackingRecord,
  StockAlarm,
  StockAlarmType,
  TrackingCheckpoint,
  CustomerOrderItem,
  CustomerOrderRecord,
  OrderPrivateShippingInfo,
  SalesInvoiceRecord,
} from '../types/store';
export type { CustomerOrderItem, CustomerOrderRecord, OrderPrivateShippingInfo };
import type {
  AuthSuperuserBackup,
  AuthUserBackup,
  AuthVaultSnapshot,
  RightsProfileBackup,
} from './authApi';
import { INITIAL_PRODUCTS, LEGACY_SAMPLE_PRODUCT_IDS } from '../data/products';
import { calculateOrderTotals, DEFAULT_COMMERCE_CONFIG } from './ecommerce';
import {
  DEFAULT_STOCK_CEILING,
  DEFAULT_STOCK_FLOOR,
  getEffectiveStockMap,
  getProductCeiling,
  getProductFloor,
  getTotalFromStockMap,
  inferSizingTypeFromProduct,
} from '../utils/inventory';

export interface FirestorePromotion {
  id: string;
  badge: string;
  tagline: string;
  title: string;
  description: string;
  promoCode: string;
  discountValue: string;
  discountPercent: number;
  validUntil: string;
  image: string;
  highlightPill: string;
  categoryLink: string;
  active: boolean;
  sortOrder: number;
}

export const INITIAL_PROMOTIONS: FirestorePromotion[] = [
  {
    id: 'promo-1',
    badge: 'Competition Season Special',
    tagline: 'Aerodynamic Performance Peak',
    title: '20% Off AeroCarbon™ Matchday & Race Tops',
    description:
      'Engineered for sub-10s sprinters and marathon record attempts. Ultralight sub-90g matrix with ultrasonic zero-chafe welded seams.',
    promoCode: 'OLYMPIC20',
    discountValue: '20% OFF',
    discountPercent: 20,
    validUntil: 'Active for Olympic & Trials Athletes',
    image: '/src/assets/images/product_stealth_jersey_1793037645515.jpg',
    highlightPill: 'Sub-90g Garment Matrix',
    categoryLink: 'Track & Field',
    active: true,
    sortOrder: 1,
  },
  {
    id: 'promo-2',
    badge: 'Team & Federation Restock',
    tagline: 'Muscular Stabilization Program',
    title: 'Squad Bundle: Buy 2 Get 1 Free on Apex Compression',
    description:
      'Equip your training squad with graduated compression shorts designed for comfort and support during training and match play.',
    promoCode: 'SQUADPRO',
    discountValue: 'BUY 2 GET 1',
    discountPercent: 25,
    validUntil: 'Available for Clubs & National Squads',
    image: '/src/assets/images/product_compression_tights_1793037646698.jpg',
    highlightPill: 'Ergonomic Compression Fit',
    categoryLink: 'Offside Sportswear',
    active: true,
    sortOrder: 2,
  },
  {
    id: 'promo-3',
    badge: 'All-Weather Launch',
    tagline: 'Weather-Sealed Outerwear',
    title: 'All-Weather Outerwear Dispatch',
    description:
      'Order technical waterproof outerwear built for matchday sidelines and daily travel.',
    promoCode: '',
    discountValue: 'FEATURED',
    discountPercent: 0,
    validUntil: 'In Stock Now',
    image: '/src/assets/images/product_technical_jacket_1793037646546.jpg',
    highlightPill: 'Sealed Weather Protection',
    categoryLink: 'Offside Sportswear',
    active: true,
    sortOrder: 3,
  },
  {
    id: 'promo-4',
    badge: 'Global Dispatch Privilege',
    tagline: 'Zero Wait Priority Transit',
    title: 'Free Worldwide DHL Express Priority on Orders Over $120',
    description:
      'Direct temperature-controlled airfreight to any national training facility, altitude camp, or private residence with live GPS tracking.',
    promoCode: 'FASTTRACK',
    discountValue: 'FREE EXPRESS',
    discountPercent: 15,
    validUntil: 'Automated Global Handoff',
    image: '/src/assets/images/hero_athlete_campaign_1793037644855.jpg',
    highlightPill: '2-Day Guaranteed Airfreight',
    categoryLink: 'All',
    active: true,
    sortOrder: 4,
  },
];

// Sanitization helpers matching firebase-blueprint.json constraints
const clampStr = (val: string | undefined, max: number, fallback = ''): string => {
  const s = (val ?? fallback).trim();
  return s.length > max ? s.slice(0, max) : s;
};

const toHandle = (raw: string): string => {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return (clean || 'offside-item').slice(0, 128);
};

const toSafeId = (raw: string): string => {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '-');
  return (clean || `id-${Date.now()}`).slice(0, 128);
};

function sanitizeCategory(rawCategory: string | undefined): ProductCategory {
  const clean = clampStr(rawCategory, 60);
  const lower = clean.toLowerCase();
  if (lower.includes('makokoba') || lower.includes('university') || lower.includes('campus')) {
    return 'Makokoba University';
  }
  if (lower.includes('industrial') || lower.includes('workwear') || lower.includes('ppe') || lower.includes('safety')) {
    return 'Offside Industrial';
  }
  if (lower.includes('sabeth') || lower.includes('corporate') || lower.includes('uniform') || lower.includes('hospitality')) {
    return 'Sabeth Corporate Wear';
  }
  return 'Offside Sportswear';
}

function sanitizeSizingType(
  rawSizingType: string | undefined,
  sizes: GarmentSize[],
  category: string
): SizingType {
  if (rawSizingType && ALL_SIZING_TYPES.includes(rawSizingType as SizingType)) {
    return rawSizingType as SizingType;
  }
  return inferSizingTypeFromProduct({ sizingType: undefined, sizes, category });
}

function sanitizeSizes(rawSizes: GarmentSize[] | undefined): GarmentSize[] {
  const cleaned = (rawSizes || ['M', 'L'])
    .map((s) => clampStr(String(s ?? ''), 20))
    .filter((s) => s.length >= 1);
  return cleaned.length > 0 ? Array.from(new Set(cleaned)).slice(0, 16) : ['M'];
}

function sanitizeColors(
  rawColors: { name: string; hex: string }[] | undefined
): { name: string; hex: string }[] {
  const cleaned = (rawColors || [])
    .map((c) => ({
      name: clampStr(c.name, 60, 'Pitch Carbon') || 'Pitch Carbon',
      hex: /^#[0-9a-fA-F]{3,8}$/.test((c.hex || '').trim())
        ? (c.hex || '').trim().slice(0, 20)
        : '#0F1115',
    }))
    .slice(0, 6);
  return cleaned.length > 0 ? cleaned : [{ name: 'Pitch Carbon', hex: '#0F1115' }];
}

function sanitizeStockBySize(
  sizes: GarmentSize[],
  rawMap?: Partial<Record<GarmentSize, number>>,
  fallbackTotal = 0
): Partial<Record<GarmentSize, number>> {
  const result: Partial<Record<GarmentSize, number>> = {};
  if (rawMap && Object.keys(rawMap).length > 0) {
    for (const sz of sizes) {
      result[sz] = Math.max(0, Math.min(100000, Math.floor(Number(rawMap[sz] ?? 0))));
    }
    return result;
  }

  const cleanTotal = Math.max(0, Math.min(100000, Math.floor(fallbackTotal)));
  const base = Math.floor(cleanTotal / sizes.length);
  let rem = cleanTotal % sizes.length;
  for (const sz of sizes) {
    const extra = rem > 0 ? 1 : 0;
    if (rem > 0) rem -= 1;
    result[sz] = base + extra;
  }
  return result;
}

export async function checkIsUserAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists() && snap.data()?.role === 'admin';
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeToProducts(
  onData: (products: Product[], fromDb: boolean) => void
): Unsubscribe {
  const path = 'products';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty) {
        onData([], false);
        return;
      }
      const legacySampleSet = new Set(LEGACY_SAMPLE_PRODUCT_IDS);
      const list: Product[] = snapshot.docs
        .filter((d) => !legacySampleSet.has(d.id))
        .map((d) => {
        const data = d.data();
        const sizes = sanitizeSizes(data.sizes);
        const rawStockMap =
          data.stockBySize && typeof data.stockBySize === 'object'
            ? (data.stockBySize as Partial<Record<GarmentSize, number>>)
            : undefined;
        const legacyQty = Number(data.inventoryQuantity ?? 0);
        const totalQty = rawStockMap
          ? getTotalFromStockMap(sizes, rawStockMap)
          : legacyQty;

        return {
          id: d.id,
          skuCode: String(data.skuCode || d.id),
          title: data.title,
          handle: data.handle,
          tagline: data.tagline,
          description: data.description,
          price: data.price,
          compareAtPrice: data.compareAtPrice,
          currency: data.currency || 'USD',
          category: sanitizeCategory(data.category),
          sizingType: sanitizeSizingType(data.sizingType, sizes, String(data.category || '')),
          discipline: data.discipline,
          image: data.image,
          detailImage: data.detailImage,
          sizes,
          colors: data.colors || [{ name: 'Pitch Carbon', hex: '#0F1115' }],
          inStock: totalQty > 0,
          inventoryQuantity: totalQty,
          stockBySize: rawStockMap,
          stockFloor:
            typeof data.stockFloor === 'number' ? data.stockFloor : DEFAULT_STOCK_FLOOR,
          stockCeiling:
            typeof data.stockCeiling === 'number'
              ? data.stockCeiling
              : DEFAULT_STOCK_CEILING,
          weightGsm: Number(data.weightGsm ?? 100),
          fabricSpecs: data.fabricSpecs,
          athleteFitNotes: data.athleteFitNotes || '',
          featured: Boolean(data.featured),
        };
      });
      onData(list, true);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToPromotions(
  onData: (promos: FirestorePromotion[]) => void
): Unsubscribe {
  const path = 'promotions';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty) {
        onData(INITIAL_PROMOTIONS);
        return;
      }
      const list: FirestorePromotion[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            badge: data.badge,
            tagline: data.tagline,
            title: data.title,
            description: data.description,
            promoCode: data.promoCode,
            discountValue: data.discountValue,
            discountPercent: Number(data.discountPercent ?? 15),
            validUntil: data.validUntil,
            image: data.image,
            highlightPill: data.highlightPill,
            categoryLink: data.categoryLink,
            active: Boolean(data.active),
            sortOrder: Number(data.sortOrder ?? 1),
          };
        })
        .filter((p) => p.active)
        .sort((a, b) => a.sortOrder - b.sortOrder);

      onData(list.length > 0 ? list : INITIAL_PROMOTIONS);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function seedDatabaseIfEmptyAsAdmin(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !(await checkIsUserAdmin(user))) return false;

  try {
    const prodSnap = await getDocs(collection(db, 'products'));
    const promoSnap = await getDocs(collection(db, 'promotions'));
    const integSnap = await getDoc(doc(db, 'integrations', 'ecommerce'));

    const batch = writeBatch(db);
    let hasWrites = false;

    if (promoSnap.empty) {
      hasWrites = true;
      for (const pr of INITIAL_PROMOTIONS) {
        batch.set(doc(db, 'promotions', toSafeId(pr.id)), {
          badge: clampStr(pr.badge, 80),
          tagline: clampStr(pr.tagline, 120),
          title: clampStr(pr.title, 140),
          description: clampStr(pr.description, 600),
          promoCode: pr.promoCode.toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
          discountValue: clampStr(pr.discountValue, 40),
          discountPercent: Number(pr.discountPercent),
          validUntil: clampStr(pr.validUntil, 120),
          image: clampStr(pr.image, 500),
          highlightPill: clampStr(pr.highlightPill, 100),
          categoryLink: clampStr(pr.categoryLink, 60),
          active: pr.active,
          sortOrder: pr.sortOrder,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (!integSnap.exists()) {
      hasWrites = true;
      batch.set(doc(db, 'integrations', 'ecommerce'), {
        storeName: DEFAULT_COMMERCE_CONFIG.storeName,
        currency: DEFAULT_COMMERCE_CONFIG.currency,
        taxRatePercent: DEFAULT_COMMERCE_CONFIG.taxRatePercent,
        expressShippingFee: DEFAULT_COMMERCE_CONFIG.expressShippingFee,
        standardShippingFee: DEFAULT_COMMERCE_CONFIG.standardShippingFee,
        freeShippingThreshold: DEFAULT_COMMERCE_CONFIG.freeShippingThreshold,
        autoDeductStock: DEFAULT_COMMERCE_CONFIG.autoDeductStock,
        syncStatus: 'synced',
        lastAuditAt: new Date().toISOString(),
        itemsCount: prodSnap.size,
        updatedAt: serverTimestamp(),
      });
    }

    if (hasWrites) {
      await batch.commit();
      await appendSyncLogInFirestore({
        event: 'FIRESTORE_CONFIG_INITIALIZED',
        details: `Initialized Firestore configuration and ${INITIAL_PROMOTIONS.length} promotions (catalog populated from WooCommerce).`,
        status: 'success',
      });
    }
    return hasWrites;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}

export async function createProductInFirestore(
  newProductData: Omit<Product, 'id' | 'skuCode' | 'handle'> & { handle?: string }
): Promise<string> {
  const id = `offside-custom-${Date.now()}`;
  const path = `products/${id}`;
  const skuCode = `OFF-SKU-${Math.floor(100000 + Math.random() * 900000)}`;
  const handle = toHandle(newProductData.handle || newProductData.title);

  const cleanSizes = sanitizeSizes(newProductData.sizes);
  const cleanColors = sanitizeColors(newProductData.colors);
  const stockBySize = sanitizeStockBySize(
    cleanSizes,
    newProductData.stockBySize,
    Number(newProductData.inventoryQuantity) || 0
  );
  const totalQty = getTotalFromStockMap(cleanSizes, stockBySize);
  const floor = Math.max(0, Math.min(100000, Math.floor(Number(newProductData.stockFloor ?? DEFAULT_STOCK_FLOOR))));
  const ceiling = Math.max(
    Math.max(1, floor),
    Math.min(1000000, Math.floor(Number(newProductData.stockCeiling ?? DEFAULT_STOCK_CEILING)))
  );

  const cleanCategory = sanitizeCategory(newProductData.category);
  const cleanSizingType = sanitizeSizingType(newProductData.sizingType, cleanSizes, cleanCategory);

  const payload: Record<string, unknown> = {
    skuCode,
    title: clampStr(newProductData.title, 120, 'Technical Garment'),
    handle,
    tagline: clampStr(newProductData.tagline, 160, 'Minimalist Performance Apparel'),
    description: clampStr(newProductData.description, 2000, 'Engineered for competition.'),
    price: Math.max(1, Math.min(100000, Number(newProductData.price) || 120)),
    currency: 'USD',
    category: cleanCategory,
    sizingType: cleanSizingType,
    discipline: newProductData.discipline,
    image: clampStr(newProductData.image, 500, '/src/assets/images/product_stealth_jersey_1793037645515.jpg'),
    sizes: cleanSizes,
    colors: cleanColors,
    inStock: totalQty > 0,
    inventoryQuantity: totalQty,
    stockBySize,
    stockFloor: floor,
    stockCeiling: ceiling,
    weightGsm: Math.max(10, Math.min(2000, Number(newProductData.weightGsm) || 100)),
    fabricSpecs: {
      composition: clampStr(newProductData.fabricSpecs.composition, 240, 'Technical Synthetics'),
      treatment: clampStr(newProductData.fabricSpecs.treatment, 240, 'Hydrophobic Finish'),
      seamType: clampStr(newProductData.fabricSpecs.seamType, 240, 'Ultrasonic Bonded'),
      breathabilityRating: clampStr(newProductData.fabricSpecs.breathabilityRating, 160, 'High Permeability'),
    },
    athleteFitNotes: clampStr(newProductData.athleteFitNotes, 600, 'Athletic anatomical contour.'),
    featured: Boolean(newProductData.featured),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (typeof newProductData.compareAtPrice === 'number' && newProductData.compareAtPrice > 0) {
    payload.compareAtPrice = newProductData.compareAtPrice;
  }
  if (newProductData.detailImage) {
    payload.detailImage = clampStr(newProductData.detailImage, 500);
  }

  try {
    await setDoc(doc(db, 'products', id), payload);
    await appendSyncLogInFirestore({
      event: 'ADMIN_PRODUCT_CREATED',
      details: `Created "${payload.title}" (${cleanSizes.length} sizes, ${cleanColors.length} colors, Stock: ${totalQty}, Floor: ${floor}, Ceiling: ${ceiling}).`,
      status: 'success',
    });

    await checkAndEmitStockAlarmIfBreached({
      productId: id,
      productTitle: String(payload.title),
      totalQty,
      floor,
      ceiling,
    });

    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProductVariantsAndStockInFirestore(
  product: Product,
  updates: {
    category?: ProductCategory;
    sizingType?: SizingType;
    sizes?: GarmentSize[];
    colors?: { name: string; hex: string }[];
    stockBySize?: Partial<Record<GarmentSize, number>>;
    stockFloor?: number;
    stockCeiling?: number;
    image?: string;
    detailImage?: string;
  }
): Promise<void> {
  const path = `products/${product.id}`;
  const nextCategory = sanitizeCategory(updates.category ?? product.category);
  const nextSizes = sanitizeSizes(updates.sizes ?? product.sizes);
  const nextSizingType = sanitizeSizingType(
    updates.sizingType ?? product.sizingType,
    nextSizes,
    nextCategory
  );
  const nextColors = sanitizeColors(updates.colors ?? product.colors);
  const currentMap = getEffectiveStockMap(product);
  const nextStockMap = sanitizeStockBySize(nextSizes, updates.stockBySize ?? currentMap, product.inventoryQuantity);
  const nextTotal = getTotalFromStockMap(nextSizes, nextStockMap);

  const nextFloor = Math.max(
    0,
    Math.min(100000, Math.floor(updates.stockFloor ?? getProductFloor(product)))
  );
  const nextCeiling = Math.max(
    Math.max(1, nextFloor),
    Math.min(1000000, Math.floor(updates.stockCeiling ?? getProductCeiling(product)))
  );

  try {
    await updateDoc(doc(db, 'products', product.id), {
      category: nextCategory,
      sizingType: nextSizingType,
      sizes: nextSizes,
      colors: nextColors,
      stockBySize: nextStockMap,
      inventoryQuantity: nextTotal,
      inStock: nextTotal > 0,
      stockFloor: nextFloor,
      stockCeiling: nextCeiling,
      ...(updates.image ? { image: updates.image } : {}),
      ...(updates.detailImage ? { detailImage: updates.detailImage } : {}),
      updatedAt: serverTimestamp(),
    });

    await appendSyncLogInFirestore({
      event: 'ADMIN_VARIANT_STOCK_UPDATED',
      details: `Updated ${product.title}: Total ${nextTotal} units across [${nextSizes.join(', ')}] (Floor ${nextFloor} / Ceiling ${nextCeiling}).`,
      status: 'info',
    });

    await checkAndEmitStockAlarmIfBreached({
      productId: product.id,
      productTitle: product.title,
      totalQty: nextTotal,
      floor: nextFloor,
      ceiling: nextCeiling,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProductStockInFirestore(
  productId: string,
  newQuantity: number,
  product?: Product
): Promise<void> {
  const path = `products/${productId}`;
  const clampedQty = Math.max(0, Math.min(1000000, Math.floor(newQuantity)));

  try {
    const targetSizes = product ? sanitizeSizes(product.sizes) : (['M', 'L'] as GarmentSize[]);
    const nextStockMap = sanitizeStockBySize(targetSizes, undefined, clampedQty);
    const floor = product ? getProductFloor(product) : DEFAULT_STOCK_FLOOR;
    const ceiling = product ? Math.max(floor, getProductCeiling(product)) : DEFAULT_STOCK_CEILING;

    await updateDoc(doc(db, 'products', productId), {
      inventoryQuantity: clampedQty,
      stockBySize: nextStockMap,
      inStock: clampedQty > 0,
      updatedAt: serverTimestamp(),
    });
    await appendSyncLogInFirestore({
      event: 'ADMIN_STOCK_OVERRIDE',
      details: `Firestore inventory for SKU ${productId} set to ${clampedQty} units.`,
      status: 'info',
    });

    if (product) {
      await checkAndEmitStockAlarmIfBreached({
        productId: product.id,
        productTitle: product.title,
        totalQty: clampedQty,
        floor,
        ceiling,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function batchRestockLowItemsInFirestore(
  products: Product[],
  incrementAmount = 20
): Promise<number> {
  const lowItems = products.filter((p) => p.inventoryQuantity <= getProductFloor(p));
  if (lowItems.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    for (const p of lowItems) {
      const currentMap = getEffectiveStockMap(p);
      const nextMap: Partial<Record<GarmentSize, number>> = { ...currentMap };
      const perSizeAdd = Math.max(1, Math.floor(incrementAmount / p.sizes.length));
      let extra = incrementAmount % p.sizes.length;

      for (const sz of p.sizes) {
        const add = perSizeAdd + (extra > 0 ? 1 : 0);
        if (extra > 0) extra -= 1;
        nextMap[sz] = Math.min(100000, (nextMap[sz] ?? 0) + add);
      }

      const nextQty = getTotalFromStockMap(p.sizes, nextMap);
      batch.update(doc(db, 'products', p.id), {
        stockBySize: nextMap,
        inventoryQuantity: nextQty,
        inStock: true,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await appendSyncLogInFirestore({
      event: 'ADMIN_BATCH_RESTOCK',
      details: `Batch restocked ${lowItems.length} below-floor SKUs (+${incrementAmount} units distributed by size) in Firestore.`,
      status: 'success',
    });
    return lowItems.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}

export async function applyFlashPriceSyncInFirestore(
  productId: string,
  currentPrice: number
): Promise<void> {
  const path = `products/${productId}`;
  const newPrice = Math.max(1, Math.round(currentPrice * 0.95));
  try {
    await updateDoc(doc(db, 'products', productId), {
      price: newPrice,
      compareAtPrice: currentPrice,
      updatedAt: serverTimestamp(),
    });
    await appendSyncLogInFirestore({
      event: 'INTERNAL_FLASH_DISCOUNT',
      details: `5% promotional markdown applied to SKU ${productId} (Updated to $${newPrice}).`,
      status: 'success',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProductInFirestore(productId: string, title?: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
    await appendSyncLogInFirestore({
      event: 'ADMIN_PRODUCT_ARCHIVED',
      details: `SKU ${productId} (${title || 'Product'}) deleted from Firestore.`,
      status: 'warning',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ================= STOCK ALARMS (FLOOR & CEILING) =================

async function checkAndEmitStockAlarmIfBreached(params: {
  productId: string;
  productTitle: string;
  totalQty: number;
  floor: number;
  ceiling: number;
}): Promise<void> {
  const { productId, productTitle, totalQty, floor, ceiling } = params;
  let alarmType: StockAlarmType | null = null;
  let threshold = floor;
  let message = '';

  if (totalQty === 0) {
    alarmType = 'OUT_OF_STOCK';
    threshold = floor;
    message = `CRITICAL STOCKOUT: ${productTitle} has 0 units remaining (Floor: ${floor}). Immediate replenishment required.`;
  } else if (totalQty <= floor) {
    alarmType = 'BELOW_FLOOR';
    threshold = floor;
    message = `FLOOR BREACH ALARM: ${productTitle} dropped to ${totalQty} units (Floor threshold: ${floor}).`;
  } else if (totalQty >= ceiling) {
    alarmType = 'ABOVE_CEILING';
    threshold = ceiling;
    message = `CEILING BREACH ALARM: ${productTitle} reached ${totalQty} units (Ceiling limit: ${ceiling}). Halt incoming manufacturing batches.`;
  }

  if (!alarmType) return;

  await sendStockAlarmInFirestore({
    productId,
    productTitle,
    alarmType,
    triggerScope: 'total',
    currentQuantity: totalQty,
    threshold,
    recipientEmail: auth.currentUser?.email || ADMIN_BOOTSTRAP_EMAIL,
    message,
  });
}

export async function sendStockAlarmInFirestore(params: {
  productId: string;
  productTitle: string;
  alarmType: StockAlarmType;
  triggerScope: 'total' | 'size';
  size?: GarmentSize;
  currentQuantity: number;
  threshold: number;
  recipientEmail: string;
  message: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user || !(await checkIsUserAdmin(user))) {
    throw new Error('Admin session required to dispatch stock alarms.');
  }

  const alarmId = `alarm-${toSafeId(params.productId).slice(0, 40)}-${Date.now()}`;
  const path = `stockAlarms/${alarmId}`;

  const payload: Record<string, unknown> = {
    productId: toSafeId(params.productId),
    productTitle: clampStr(params.productTitle, 120, 'Product'),
    alarmType: params.alarmType,
    triggerScope: params.triggerScope,
    currentQuantity: Math.max(0, Math.min(1000000, Math.floor(params.currentQuantity))),
    threshold: Math.max(0, Math.min(1000000, Math.floor(params.threshold))),
    acknowledged: false,
    recipientEmail: clampStr(params.recipientEmail || ADMIN_BOOTSTRAP_EMAIL, 160),
    message: clampStr(params.message, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.size && clampStr(params.size, 20).length >= 1) {
    payload.size = clampStr(params.size, 20);
  }

  try {
    await setDoc(doc(db, 'stockAlarms', alarmId), payload);
    await appendSyncLogInFirestore({
      event: `STOCK_ALARM_${params.alarmType}`,
      details: `${payload.message} Dispatched to ${payload.recipientEmail}.`,
      status: 'warning',
    });
    return alarmId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToStockAlarms(
  onData: (alarms: StockAlarm[]) => void
): Unsubscribe {
  const path = 'stockAlarms';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: StockAlarm[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const createdAtMillis =
            typeof data.createdAt?.toMillis === 'function' ? Number(data.createdAt.toMillis()) : 0;
          const triggerScope: 'total' | 'size' = data.triggerScope === 'size' ? 'size' : 'total';
          return {
            id: d.id,
            productId: String(data.productId || ''),
            productTitle: String(data.productTitle || ''),
            alarmType: (data.alarmType as StockAlarmType) || 'BELOW_FLOOR',
            triggerScope,
            size: data.size as GarmentSize | undefined,
            currentQuantity: Number(data.currentQuantity ?? 0),
            threshold: Number(data.threshold ?? 0),
            acknowledged: Boolean(data.acknowledged),
            recipientEmail: String(data.recipientEmail || ADMIN_BOOTSTRAP_EMAIL),
            message: String(data.message || ''),
            createdAtMillis,
          };
        })
        .sort((a, b) => b.createdAtMillis - a.createdAtMillis);
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function acknowledgeStockAlarmInFirestore(alarmId: string): Promise<void> {
  const path = `stockAlarms/${alarmId}`;
  try {
    await updateDoc(doc(db, 'stockAlarms', alarmId), {
      acknowledged: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStockAlarmInFirestore(alarmId: string): Promise<void> {
  const path = `stockAlarms/${alarmId}`;
  try {
    await deleteDoc(doc(db, 'stockAlarms', alarmId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ================= INTERNAL COMMERCE ENGINE & AUDIT LOGS =================

export function subscribeToCommerceConfig(
  onData: (config: StoreCommerceConfig) => void
): Unsubscribe {
  const path = 'integrations/ecommerce';
  return onSnapshot(
    doc(db, 'integrations', 'ecommerce'),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        const currency: 'USD' | 'EUR' | 'GBP' =
          d.currency === 'EUR' || d.currency === 'GBP' ? d.currency : 'USD';
        onData({
          storeName: String(d.storeName || DEFAULT_COMMERCE_CONFIG.storeName),
          currency,
          taxRatePercent: Number(d.taxRatePercent ?? DEFAULT_COMMERCE_CONFIG.taxRatePercent),
          expressShippingFee: Number(d.expressShippingFee ?? DEFAULT_COMMERCE_CONFIG.expressShippingFee),
          standardShippingFee: Number(d.standardShippingFee ?? DEFAULT_COMMERCE_CONFIG.standardShippingFee),
          freeShippingThreshold: Number(d.freeShippingThreshold ?? DEFAULT_COMMERCE_CONFIG.freeShippingThreshold),
          autoDeductStock:
            typeof d.autoDeductStock === 'boolean'
              ? d.autoDeductStock
              : DEFAULT_COMMERCE_CONFIG.autoDeductStock,
          syncStatus:
            d.syncStatus === 'idle' || d.syncStatus === 'syncing' || d.syncStatus === 'error'
              ? d.syncStatus
              : 'synced',
          lastAuditAt: d.lastAuditAt ? String(d.lastAuditAt) : null,
          itemsCount: Number(d.itemsCount ?? INITIAL_PRODUCTS.length),
        });
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveCommerceConfigInFirestore(
  config: StoreCommerceConfig
): Promise<void> {
  const path = 'integrations/ecommerce';
  try {
    await setDoc(doc(db, 'integrations', 'ecommerce'), {
      storeName: clampStr(config.storeName, 120, DEFAULT_COMMERCE_CONFIG.storeName),
      currency: config.currency === 'EUR' || config.currency === 'GBP' ? config.currency : 'USD',
      taxRatePercent: Math.max(0, Math.min(30, Number(config.taxRatePercent) || 0)),
      expressShippingFee: Math.max(0, Math.min(500, Number(config.expressShippingFee) || 0)),
      standardShippingFee: Math.max(0, Math.min(500, Number(config.standardShippingFee) || 0)),
      freeShippingThreshold: Math.max(0, Math.min(5000, Number(config.freeShippingThreshold) || 0)),
      autoDeductStock: Boolean(config.autoDeductStock),
      syncStatus: config.syncStatus || 'synced',
      lastAuditAt: clampStr(config.lastAuditAt || new Date().toISOString(), 64),
      itemsCount: Math.max(0, Number(config.itemsCount) || 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToSyncLogs(onData: (logs: SyncLogEntry[]) => void): Unsubscribe {
  const path = 'syncLogs';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const logs: SyncLogEntry[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          timestamp: data.timestamp || '',
          event: data.event || '',
          details: data.details || '',
          status: data.status || 'info',
        };
      });
      onData(logs);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function appendSyncLogInFirestore(
  log: Omit<SyncLogEntry, 'id' | 'timestamp'>
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !(await checkIsUserAdmin(user))) return;

  const logId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const path = `syncLogs/${logId}`;
  try {
    await setDoc(doc(db, 'syncLogs', logId), {
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      event: clampStr(log.event, 120),
      details: clampStr(log.details, 500),
      status: log.status,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ================= ORDERS & ADMIN DISPATCH SYSTEM =================

export async function createOrderInFirestore(
  items: CartItem[],
  customer: CheckoutCustomerInfo,
  discountPercentage: number,
  currentProducts: Product[],
  commerceConfig?: StoreCommerceConfig
): Promise<ConfirmedOrder> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Please sign in with a verified Google account to place your order.');
  }

  const totals = calculateOrderTotals({
    items,
    shippingMethod: customer.shippingMethod,
    discountPercentage,
    config: commerceConfig,
  });
  const { subtotal, discountAmount, shippingAmount, taxAmount, total } = totals;

  const orderNum = `OF-${Math.floor(100000 + Math.random() * 900000)}`;
  const orderRef =
    customer.paymentMethod === 'paynow' && customer.paynowReference
      ? clampStr(customer.paynowReference, 128)
      : `OF-REF-${Math.floor(5800000000 + Math.random() * 900000000)}`;

  const deliveryDate = new Date();
  deliveryDate.setDate(deliveryDate.getDate() + (customer.shippingMethod === 'express' ? 2 : 4));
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

  const isAdminUser = await checkIsUserAdmin(user);
  const shouldDeduct = isAdminUser && (commerceConfig?.autoDeductStock ?? true);
  const batch = writeBatch(db);

  // 1. Public-safe Order Summary (No PII)
  const orderDocPayload: Record<string, unknown> = {
    orderNumber: orderNum,
    userId: user.uid,
    orderRef,
    date: orderDate,
    items: items.slice(0, 25).map((it) => ({
      productId: clampStr(it.productId, 128),
      title: clampStr(it.title, 120),
      price: Number(it.price),
      size: clampStr(it.size, 16),
      color: clampStr(it.color, 60),
      quantity: Math.max(1, Math.floor(it.quantity)),
    })),
    shippingMethod: customer.shippingMethod,
    paymentMethod: customer.paymentMethod,
    subtotal,
    discountAmount,
    shippingAmount,
    taxAmount,
    total,
    estimatedDelivery,
    status: 'Confirmed',
    stockDeducted: shouldDeduct,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (customer.discountCode) {
    orderDocPayload.discountCode = clampStr(customer.discountCode, 32);
    orderDocPayload.discountPercentage = discountPercentage;
  }
  batch.set(doc(db, 'orders', orderNum), orderDocPayload);

  // 2. Isolated Private PII Subcollection
  const shippingPayload: Record<string, unknown> = {
    ownerId: user.uid,
    email: clampStr(customer.email || user.email || '', 160),
    firstName: clampStr(customer.firstName, 80),
    lastName: clampStr(customer.lastName, 80),
    address: clampStr(customer.address, 200),
    city: clampStr(customer.city, 80),
    postalCode: clampStr(customer.postalCode, 24),
    country: clampStr(customer.country, 80),
    phone: clampStr(customer.phone, 32),
    createdAt: serverTimestamp(),
  };
  if (customer.athleteId) shippingPayload.athleteId = clampStr(customer.athleteId, 64);
  if (customer.clubOrTeam) shippingPayload.clubOrTeam = clampStr(customer.clubOrTeam, 120);
  if (customer.apartment) shippingPayload.apartment = clampStr(customer.apartment, 100);
  batch.set(doc(db, 'orders', orderNum, 'private', 'shipping'), shippingPayload);

  // 3. Shipment Tracking Record (Non-PII)
  const isExpress = customer.shippingMethod === 'express';
  const checkpoints: TrackingCheckpoint[] = [
    {
      step: 'Ordered',
      timestamp: `${orderDate}, ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      location: 'Offside Apparell Storefront',
      description: 'Payment authorized & order logged to database',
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
      location: `${clampStr(customer.city, 50)}, ${clampStr(customer.country, 50)}`,
      description: 'Direct handoff at delivery address',
      completed: false,
      active: false,
    },
  ];

  const trackingPayload: Record<string, unknown> = {
    orderNumber: orderNum,
    ownerId: user.uid,
    orderRef,
    currentStatus: 'Ordered',
    courier: isExpress ? 'Express Priority Courier' : 'Standard Delivery Courier',
    trackingNumber: `ZW-EXP-${Math.floor(100000000 + Math.random() * 900000000)}-OA`,
    orderDate,
    estimatedDelivery,
    athleteName: clampStr(`${customer.firstName} ${customer.lastName}`, 100),
    athleteId: clampStr(customer.athleteId || '', 64),
    destination: clampStr(`${customer.city}, ${customer.country}`, 120),
    items: items.slice(0, 25).map((it) => ({
      title: clampStr(it.title, 120),
      size: clampStr(it.size, 16),
      quantity: Math.max(1, Math.floor(it.quantity)),
    })),
    checkpoints,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  batch.set(doc(db, 'tracking', orderNum), trackingPayload);

  // 3b. Persisted Sales Invoice (PII-minimal; full address stays in /orders/{orderId}/private/shipping)
  const invoiceNum = `INV-${orderNum.replace(/^OF-/i, '')}`;
  const invoicePayload: Record<string, unknown> = {
    invoiceNumber: invoiceNum,
    orderNumber: orderNum,
    userId: user.uid,
    orderRef,
    issueDate: orderDate,
    storeName: clampStr(commerceConfig?.storeName || DEFAULT_COMMERCE_CONFIG.storeName, 120),
    currency:
      commerceConfig?.currency === 'EUR' || commerceConfig?.currency === 'GBP'
        ? commerceConfig.currency
        : 'USD',
    customerName: clampStr(`${customer.firstName} ${customer.lastName}`.trim(), 120, 'Customer'),
    destination: clampStr(`${customer.city}, ${customer.country}`, 120, 'Harare, Zimbabwe'),
    items: items.slice(0, 25).map((it) => ({
      title: clampStr(it.title, 120),
      size: clampStr(it.size, 16),
      color: clampStr(it.color, 60),
      quantity: Math.max(1, Math.floor(it.quantity)),
      unitPrice: Math.max(0, Number(it.price)),
      lineTotal: Math.max(0, Number(it.price) * Math.max(1, Math.floor(it.quantity))),
    })),
    shippingMethod: customer.shippingMethod,
    paymentMethod: customer.paymentMethod,
    taxRatePercent: Math.max(0, Math.min(30, Number(commerceConfig?.taxRatePercent ?? 8))),
    subtotal,
    discountAmount,
    shippingAmount,
    taxAmount,
    total,
    estimatedDelivery,
    paymentStatus: 'PAID',
    orderStatus: 'Confirmed',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (customer.discountCode) {
    invoicePayload.discountCode = clampStr(customer.discountCode, 32);
    invoicePayload.discountPercentage = discountPercentage;
  }
  batch.set(doc(db, 'invoices', invoiceNum), invoicePayload);

  // 4. Decrement per-size and total inventory in Firestore if signed-in user is Admin
  const breachedProducts: { productId: string; productTitle: string; totalQty: number; floor: number; ceiling: number }[] = [];
  if (shouldDeduct) {
    const prodMap = new Map<string, Product>();
    for (const p of currentProducts) prodMap.set(p.id, p);

    for (const item of items) {
      const prod = prodMap.get(item.productId);
      if (prod) {
        const nextStockBySize = { ...getEffectiveStockMap(prod) };
        const sz = clampStr(item.size, 20);
        if (sz && (prod.sizes.includes(sz) || sz in nextStockBySize)) {
          nextStockBySize[sz] = Math.max(0, (nextStockBySize[sz] ?? 0) - item.quantity);
        }
        const nextTotal = getTotalFromStockMap(prod.sizes, nextStockBySize);

        batch.update(doc(db, 'products', prod.id), {
          stockBySize: nextStockBySize,
          inventoryQuantity: nextTotal,
          inStock: nextTotal > 0,
          updatedAt: serverTimestamp(),
        });

        const updatedProd: Product = {
          ...prod,
          stockBySize: nextStockBySize,
          inventoryQuantity: nextTotal,
          inStock: nextTotal > 0,
        };
        prodMap.set(prod.id, updatedProd);
      }
    }

    for (const item of items) {
      const updated = prodMap.get(item.productId);
      if (updated) {
        const floor = getProductFloor(updated);
        if (updated.inventoryQuantity <= floor) {
          breachedProducts.push({
            productId: updated.id,
            productTitle: updated.title,
            totalQty: updated.inventoryQuantity,
            floor,
            ceiling: getProductCeiling(updated),
          });
        }
      }
    }
  }

  try {
    await batch.commit();
    try {
      await saveCustomerProfileInFirestore(user.uid, {
        email: String(shippingPayload.email || ''),
        firstName: String(shippingPayload.firstName || ''),
        lastName: String(shippingPayload.lastName || ''),
        phone: String(shippingPayload.phone || ''),
        clubOrTeam: customer.clubOrTeam,
        address: String(shippingPayload.address || ''),
        apartment: customer.apartment,
        city: String(shippingPayload.city || ''),
        country: String(shippingPayload.country || 'Zimbabwe'),
      });
    } catch {
      // Non-fatal if profile save skips optional validation
    }
    if (isAdminUser) {
      await appendSyncLogInFirestore({
        event: 'FIRESTORE_ORDER_CREATED',
        details: `Order ${orderNum} committed atomically with PII isolation & per-size stock deduction.`,
        status: 'success',
      });
      for (const bp of breachedProducts) {
        await checkAndEmitStockAlarmIfBreached(bp);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${orderNum}`);
  }

  return {
    orderNumber: orderNum,
    invoiceNumber: invoiceNum,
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
    stockDeducted: shouldDeduct,
  };
}

export async function getOrderTrackingFromFirestore(
  orderNumber: string
): Promise<ShipmentTrackingRecord | null> {
  const cleanOrderNum = orderNumber.trim().toUpperCase();
  if (!/^[a-zA-Z0-9_-]{3,32}$/.test(cleanOrderNum)) return null;

  const path = `tracking/${cleanOrderNum}`;
  try {
    const snap = await getDoc(doc(db, 'tracking', cleanOrderNum));
    if (snap.exists()) {
      const d = snap.data();
      return {
        orderNumber: d.orderNumber,
        orderRef: d.orderRef,
        currentStatus: d.currentStatus,
        courier: d.courier,
        trackingNumber: d.trackingNumber,
        orderDate: d.orderDate,
        estimatedDelivery: d.estimatedDelivery,
        athleteName: d.athleteName,
        athleteId: d.athleteId,
        destination: d.destination,
        items: d.items || [],
        checkpoints: d.checkpoints || [],
      };
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateOrderTrackingStatusInFirestore(
  orderNumber: string,
  newStatus: ShipmentStatus,
  checkpoints: TrackingCheckpoint[]
): Promise<void> {
  const cleanOrderNum = orderNumber.trim().toUpperCase();
  const path = `tracking/${cleanOrderNum}`;
  try {
    const snap = await getDoc(doc(db, 'tracking', cleanOrderNum));
    if (!snap.exists()) return;

    const batch = writeBatch(db);
    batch.update(doc(db, 'tracking', cleanOrderNum), {
      currentStatus: newStatus,
      checkpoints,
      updatedAt: serverTimestamp(),
    });

    const mappedOrderStatus: OrderStatus =
      newStatus === 'Ordered'
        ? 'Confirmed'
        : newStatus === 'Processing'
        ? 'Preparing Shipment'
        : newStatus === 'Shipped'
        ? 'Dispatched'
        : 'Delivered';

    const orderSnap = await getDoc(doc(db, 'orders', cleanOrderNum));
    if (orderSnap.exists()) {
      batch.update(doc(db, 'orders', cleanOrderNum), {
        status: mappedOrderStatus,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await appendSyncLogInFirestore({
      event: 'ORDER_TRACKING_UPDATED',
      details: `Order ${cleanOrderNum} transitioned to [${newStatus}] in Firestore.`,
      status: 'info',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getUserOrdersFromFirestore(uid: string): Promise<
  { orderNumber: string; date: string; total: number; status: string }[]
> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        orderNumber: data.orderNumber,
        date: data.date,
        total: Number(data.total ?? 0),
        status: data.status || 'Confirmed',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// Shared order interfaces re-exported from ../types/store

function mapOrderDoc(
  docId: string,
  data: Record<string, unknown>
): CustomerOrderRecord {
  const rawCreatedAt = data.createdAt as { toMillis?: () => number } | undefined;
  const createdAtMillis =
    typeof rawCreatedAt?.toMillis === 'function' ? Number(rawCreatedAt.toMillis()) : 0;
  const shippingMethod: 'express' | 'standard' =
    data.shippingMethod === 'standard' ? 'standard' : 'express';
  const paymentMethod: 'card' | 'offside_vault' | 'apple_pay' | 'paynow' =
    data.paymentMethod === 'paynow'
      ? 'paynow'
      : data.paymentMethod === 'offside_vault'
      ? 'offside_vault'
      : data.paymentMethod === 'apple_pay'
      ? 'apple_pay'
      : 'card';
  const rawStatus = String(data.status || 'Confirmed');
  const status: OrderStatus =
    rawStatus === 'Preparing Shipment' ||
    rawStatus === 'Dispatched' ||
    rawStatus === 'Delivered'
      ? rawStatus
      : 'Confirmed';

  return {
    orderNumber: String(data.orderNumber || docId),
    userId: String(data.userId || ''),
    orderRef: String(data.orderRef || ''),
    date: String(data.date || ''),
    items: Array.isArray(data.items)
      ? data.items.map((it: Record<string, unknown>) => ({
          productId: String(it.productId || ''),
          title: String(it.title || 'Garment'),
          price: Number(it.price ?? 0),
          size: String(it.size || 'M'),
          color: String(it.color || ''),
          quantity: Number(it.quantity ?? 1),
        }))
      : [],
    shippingMethod,
    paymentMethod,
    discountCode: data.discountCode ? String(data.discountCode) : undefined,
    discountPercentage:
      typeof data.discountPercentage === 'number' ? data.discountPercentage : undefined,
    subtotal: Number(data.subtotal ?? 0),
    discountAmount: Number(data.discountAmount ?? 0),
    shippingAmount: Number(data.shippingAmount ?? 0),
    taxAmount: Number(data.taxAmount ?? 0),
    total: Number(data.total ?? 0),
    estimatedDelivery: String(data.estimatedDelivery || ''),
    status,
    dispatchCourier: data.dispatchCourier ? String(data.dispatchCourier) : undefined,
    trackingNumber: data.trackingNumber ? String(data.trackingNumber) : undefined,
    dispatchNotes: data.dispatchNotes ? String(data.dispatchNotes) : undefined,
    dispatchedAt: data.dispatchedAt ? String(data.dispatchedAt) : undefined,
    stockDeducted: typeof data.stockDeducted === 'boolean' ? data.stockDeducted : undefined,
    createdAtMillis,
  };
}

export function subscribeToCustomerOrders(
  uid: string,
  onData: (orders: CustomerOrderRecord[]) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(collection(db, path), where('userId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const orders = snap.docs
        .map((d) => mapOrderDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMillis - a.createdAtMillis);
      onData(orders);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToAllOrdersForAdmin(
  onData: (orders: CustomerOrderRecord[]) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const orders = snap.docs
        .map((d) => mapOrderDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMillis - a.createdAtMillis);
      onData(orders);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function dispatchOrderFromAdminInFirestore(params: {
  order: CustomerOrderRecord;
  nextStatus: OrderStatus;
  courier: string;
  trackingNumber: string;
  dispatchNotes?: string;
  deductStock: boolean;
  products: Product[];
}): Promise<void> {
  const { order, nextStatus, courier, trackingNumber, dispatchNotes, deductStock, products } =
    params;
  const cleanOrderNum = order.orderNumber.trim().toUpperCase();
  const path = `orders/${cleanOrderNum}`;

  const mappedShipmentStatus: ShipmentStatus =
    nextStatus === 'Confirmed'
      ? 'Ordered'
      : nextStatus === 'Preparing Shipment'
      ? 'Processing'
      : nextStatus === 'Dispatched'
      ? 'Shipped'
      : 'Delivered';

  const statusOrder: ShipmentStatus[] = ['Ordered', 'Processing', 'Shipped', 'Delivered'];
  const newIndex = statusOrder.indexOf(mappedShipmentStatus);

  const cleanCourier = clampStr(courier, 100, 'DHL Express Athlete Priority');
  const cleanTracking = clampStr(
    trackingNumber,
    64,
    `DHL-EXP-${Math.floor(100000000 + Math.random() * 900000000)}-INT`
  );
  const nowTimestamp = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  const nowIso = new Date().toISOString();

  try {
    const batch = writeBatch(db);
    const shouldDeductNow = Boolean(deductStock && !order.stockDeducted);

    const orderUpdatePayload: Record<string, unknown> = {
      status: nextStatus,
      dispatchCourier: cleanCourier,
      trackingNumber: cleanTracking,
      stockDeducted: Boolean(order.stockDeducted || shouldDeductNow),
      updatedAt: serverTimestamp(),
    };
    if (dispatchNotes && dispatchNotes.trim()) {
      orderUpdatePayload.dispatchNotes = clampStr(dispatchNotes, 300);
    }
    if (nextStatus === 'Dispatched' || nextStatus === 'Delivered') {
      orderUpdatePayload.dispatchedAt = order.dispatchedAt || nowIso.slice(0, 64);
    }
    batch.update(doc(db, 'orders', cleanOrderNum), orderUpdatePayload);

    const trackSnap = await getDoc(doc(db, 'tracking', cleanOrderNum));
    if (trackSnap.exists()) {
      const trackData = trackSnap.data();
      const existingCheckpoints = Array.isArray(trackData.checkpoints)
        ? (trackData.checkpoints as TrackingCheckpoint[])
        : [];

      const updatedCheckpoints: TrackingCheckpoint[] = existingCheckpoints.map((cp) => {
        const cpIdx = statusOrder.indexOf(cp.step);
        const isCompleted = cpIdx <= newIndex;
        const isActive = cpIdx === newIndex;
        let nextDescription = cp.description;
        if (cp.step === 'Shipped' && isCompleted && dispatchNotes?.trim()) {
          nextDescription = clampStr(
            `Dispatched via ${cleanCourier} (${cleanTracking}) — ${dispatchNotes.trim()}`,
            240
          );
        } else if (cp.step === 'Shipped' && isCompleted) {
          nextDescription = `Dispatched from Offside Hub via ${cleanCourier} (${cleanTracking})`;
        }

        return {
          ...cp,
          completed: isCompleted,
          active: isActive,
          description: nextDescription,
          timestamp:
            isCompleted &&
            (cp.timestamp.includes('Estimated') ||
              cp.timestamp.includes('Scheduled') ||
              cp.timestamp.includes('Pending'))
              ? nowTimestamp
              : cp.timestamp,
        };
      });

      if (updatedCheckpoints.length === 4) {
        batch.update(doc(db, 'tracking', cleanOrderNum), {
          currentStatus: mappedShipmentStatus,
          courier: cleanCourier,
          trackingNumber: cleanTracking,
          checkpoints: updatedCheckpoints,
          updatedAt: serverTimestamp(),
        });
      }
    }

    const invoiceNum = `INV-${cleanOrderNum.replace(/^OF-/i, '')}`;
    const invoiceSnap = await getDoc(doc(db, 'invoices', invoiceNum));
    if (invoiceSnap.exists()) {
      batch.update(doc(db, 'invoices', invoiceNum), {
        orderStatus: nextStatus,
        dispatchCourier: cleanCourier,
        trackingNumber: cleanTracking,
        updatedAt: serverTimestamp(),
      });
    }

    const breachedProducts: {
      productId: string;
      productTitle: string;
      totalQty: number;
      floor: number;
      ceiling: number;
    }[] = [];

    if (shouldDeductNow) {
      const prodMap = new Map<string, Product>();
      for (const p of products) prodMap.set(p.id, p);

      for (const item of order.items) {
        const prod = prodMap.get(item.productId);
        if (!prod) continue;
        const nextStockBySize = { ...getEffectiveStockMap(prod) };
        const sz = clampStr(item.size, 20);
        if (sz && (prod.sizes.includes(sz) || sz in nextStockBySize)) {
          nextStockBySize[sz] = Math.max(0, (nextStockBySize[sz] ?? 0) - item.quantity);
        }
        const nextTotal = getTotalFromStockMap(prod.sizes, nextStockBySize);

        batch.update(doc(db, 'products', prod.id), {
          stockBySize: nextStockBySize,
          inventoryQuantity: nextTotal,
          inStock: nextTotal > 0,
          updatedAt: serverTimestamp(),
        });

        prodMap.set(prod.id, {
          ...prod,
          stockBySize: nextStockBySize,
          inventoryQuantity: nextTotal,
          inStock: nextTotal > 0,
        });
      }

      for (const item of order.items) {
        const updated = prodMap.get(item.productId);
        if (updated) {
          const floor = getProductFloor(updated);
          if (updated.inventoryQuantity <= floor) {
            breachedProducts.push({
              productId: updated.id,
              productTitle: updated.title,
              totalQty: updated.inventoryQuantity,
              floor,
              ceiling: getProductCeiling(updated),
            });
          }
        }
      }
    }

    await batch.commit();

    await appendSyncLogInFirestore({
      event: `DISPATCH_${nextStatus.toUpperCase().replace(/\s+/g, '_')}`,
      details: `Order ${cleanOrderNum} updated to "${nextStatus}" via ${cleanCourier} (${cleanTracking})${
        shouldDeductNow ? ' with per-size stock deduction' : ''
      }.`,
      status: 'success',
    });

    for (const bp of breachedProducts) {
      await checkAndEmitStockAlarmIfBreached(bp);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getOrderShippingDetailsFromFirestore(
  orderNumber: string
): Promise<OrderPrivateShippingInfo | null> {
  const cleanOrderNum = orderNumber.trim().toUpperCase();
  if (!/^[a-zA-Z0-9_-]{3,32}$/.test(cleanOrderNum)) return null;

  const path = `orders/${cleanOrderNum}/private/shipping`;
  try {
    const snap = await getDoc(doc(db, 'orders', cleanOrderNum, 'private', 'shipping'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      email: String(d.email || ''),
      firstName: String(d.firstName || ''),
      lastName: String(d.lastName || ''),
      athleteId: d.athleteId ? String(d.athleteId) : undefined,
      clubOrTeam: d.clubOrTeam ? String(d.clubOrTeam) : undefined,
      address: String(d.address || ''),
      apartment: d.apartment ? String(d.apartment) : undefined,
      city: String(d.city || ''),
      postalCode: String(d.postalCode || ''),
      country: String(d.country || ''),
      phone: String(d.phone || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getInvoiceByOrderNumberFromFirestore(
  orderNumber: string
): Promise<SalesInvoiceRecord | null> {
  const cleanOrderNum = orderNumber.trim().toUpperCase();
  if (!/^[a-zA-Z0-9_-]{3,32}$/.test(cleanOrderNum)) return null;
  const invoiceNum = cleanOrderNum.startsWith('INV-')
    ? cleanOrderNum
    : `INV-${cleanOrderNum.replace(/^OF-/i, '')}`;

  const path = `invoices/${invoiceNum}`;
  try {
    const snap = await getDoc(doc(db, 'invoices', invoiceNum));
    if (!snap.exists()) return null;
    const d = snap.data();
    const currency: SalesInvoiceRecord['currency'] =
      d.currency === 'EUR' || d.currency === 'GBP' ? d.currency : 'USD';
    const paymentStatus: SalesInvoiceRecord['paymentStatus'] =
      d.paymentStatus === 'PENDING' || d.paymentStatus === 'REFUNDED'
        ? d.paymentStatus
        : 'PAID';
    return {
      invoiceNumber: String(d.invoiceNumber || invoiceNum),
      orderNumber: String(d.orderNumber || cleanOrderNum),
      userId: String(d.userId || ''),
      orderRef: String(d.orderRef || ''),
      issueDate: String(d.issueDate || ''),
      storeName: String(d.storeName || DEFAULT_COMMERCE_CONFIG.storeName),
      currency,
      customerName: String(d.customerName || 'Customer'),
      destination: String(d.destination || ''),
      items: Array.isArray(d.items) ? d.items : [],
      shippingMethod: d.shippingMethod === 'standard' ? 'standard' : 'express',
      paymentMethod: (d.paymentMethod || 'card') as SalesInvoiceRecord['paymentMethod'],
      discountCode: d.discountCode ? String(d.discountCode) : undefined,
      discountPercentage:
        typeof d.discountPercentage === 'number' ? d.discountPercentage : undefined,
      taxRatePercent: typeof d.taxRatePercent === 'number' ? d.taxRatePercent : undefined,
      subtotal: Number(d.subtotal ?? 0),
      discountAmount: Number(d.discountAmount ?? 0),
      shippingAmount: Number(d.shippingAmount ?? 0),
      taxAmount: Number(d.taxAmount ?? 0),
      total: Number(d.total ?? 0),
      estimatedDelivery: String(d.estimatedDelivery || ''),
      paymentStatus,
      orderStatus: (d.orderStatus || 'Confirmed') as OrderStatus,
      dispatchCourier: d.dispatchCourier ? String(d.dispatchCourier) : undefined,
      trackingNumber: d.trackingNumber ? String(d.trackingNumber) : undefined,
      createdAtMillis:
        typeof d.createdAt?.toMillis === 'function' ? Number(d.createdAt.toMillis()) : 0,
      updatedAtMillis:
        typeof d.updatedAt?.toMillis === 'function' ? Number(d.updatedAt.toMillis()) : 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface FirestoreSavedCustomerProfile {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  clubOrTeam?: string;
  address: string;
  apartment?: string;
  city: string;
  country: string;
}

export async function getCustomerProfileFromFirestore(
  uid: string
): Promise<FirestoreSavedCustomerProfile | null> {
  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return null;
  const path = `users/${uid}/private/profile`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'profile'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      email: String(d.email || ''),
      firstName: String(d.firstName || ''),
      lastName: String(d.lastName || ''),
      phone: String(d.phone || ''),
      clubOrTeam: d.clubOrTeam ? String(d.clubOrTeam) : undefined,
      address: String(d.address || ''),
      apartment: d.apartment ? String(d.apartment) : undefined,
      city: String(d.city || ''),
      country: String(d.country || 'Zimbabwe'),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCustomerProfileInFirestore(
  uid: string,
  profile: FirestoreSavedCustomerProfile
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.uid !== uid) return;

  const email = clampStr(profile.email || user.email || '', 160);
  const firstName = clampStr(profile.firstName, 80);
  const lastName = clampStr(profile.lastName, 80);
  const phone = clampStr(profile.phone, 32);
  const address = clampStr(profile.address, 200);
  const city = clampStr(profile.city, 80);
  const country = clampStr(profile.country || 'Zimbabwe', 80);

  if (
    email.length < 3 ||
    firstName.length < 1 ||
    lastName.length < 1 ||
    phone.length < 4 ||
    address.length < 2 ||
    city.length < 1 ||
    country.length < 2
  ) {
    return;
  }

  const payload: Record<string, unknown> = {
    ownerId: uid,
    email,
    firstName,
    lastName,
    phone,
    address,
    city,
    country,
    updatedAt: serverTimestamp(),
  };
  if (profile.clubOrTeam && profile.clubOrTeam.trim()) {
    payload.clubOrTeam = clampStr(profile.clubOrTeam, 120);
  }
  if (profile.apartment && profile.apartment.trim()) {
    payload.apartment = clampStr(profile.apartment, 100);
  }

  const path = `users/${uid}/private/profile`;
  try {
    await setDoc(doc(db, 'users', uid, 'private', 'profile'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncServerCatalogToFirestoreAsAdmin(
  catalogProducts: Product[]
): Promise<number> {
  const user = auth.currentUser;
  if (!user || !(await checkIsUserAdmin(user))) return 0;

  try {
    const prodSnap = await getDocs(query(collection(db, 'products'), limit(450)));
    const existingIds = new Set(prodSnap.docs.map((d) => d.id));
    const legacySet = new Set(LEGACY_SAMPLE_PRODUCT_IDS);
    const missing = catalogProducts.filter((p) => {
      const safeId = toSafeId(p.id);
      return !existingIds.has(safeId) && !legacySet.has(safeId);
    });

    if (missing.length === 0) return 0;

    let syncedCount = 0;
    const batch = writeBatch(db);
    for (const p of missing.slice(0, 450)) {
      const safeId = toSafeId(p.id);
      const cleanSizes = sanitizeSizes(p.sizes);
      const stockMap = sanitizeStockBySize(cleanSizes, p.stockBySize, p.inventoryQuantity);
      const totalQty = getTotalFromStockMap(cleanSizes, stockMap);
      const floor = Math.max(0, Math.min(100000, getProductFloor(p)));
      const ceiling = Math.max(Math.max(1, floor), Math.min(1000000, getProductCeiling(p)));
      const titleRaw = clampStr(p.title, 120, 'Offside Item');
      const title = titleRaw.length >= 2 ? titleRaw : `${titleRaw} Kit`;
      const taglineRaw = clampStr(p.tagline, 160, 'Official Apparel');
      const tagline = taglineRaw.length >= 2 ? taglineRaw : `${taglineRaw} Apparel`;
      const descRaw = clampStr(p.description, 2000, 'Official Offside Apparell merchandise.');
      const description = descRaw.length >= 5 ? descRaw : `${descRaw} Official apparel.`;
      const handleCandidate = toHandle(p.handle || title);
      const handle = handleCandidate.length >= 2 ? handleCandidate : `sku-${handleCandidate}`;
      const discipline =
        p.discipline === 'Track & Field' ||
        p.discipline === 'Pitch & Field' ||
        p.discipline === 'Endurance' ||
        p.discipline === 'Recovery' ||
        p.discipline === 'All'
          ? p.discipline
          : 'All';
      const currency: 'USD' | 'EUR' | 'GBP' =
        p.currency === 'EUR' || p.currency === 'GBP' ? p.currency : 'USD';
      const cleanCategory = sanitizeCategory(p.category);
      const cleanSizingType = sanitizeSizingType(p.sizingType, cleanSizes, cleanCategory);

      const payload: Record<string, unknown> = {
        skuCode: clampStr(p.skuCode || safeId, 128, safeId),
        title,
        handle,
        tagline,
        description,
        price: Math.max(1, Math.min(100000, Number(p.price) || 1)),
        currency,
        category: cleanCategory,
        sizingType: cleanSizingType,
        discipline,
        image: clampStr(
          p.image,
          500,
          '/src/assets/images/product_stealth_jersey_1793037645515.jpg'
        ),
        sizes: cleanSizes,
        colors: sanitizeColors(p.colors),
        inStock: totalQty > 0,
        inventoryQuantity: totalQty,
        stockBySize: stockMap,
        stockFloor: floor,
        stockCeiling: ceiling,
        weightGsm: Math.max(10, Math.min(2000, Number(p.weightGsm) || 140)),
        fabricSpecs: {
          composition: clampStr(p.fabricSpecs?.composition, 240, 'Performance Knit'),
          treatment: clampStr(p.fabricSpecs?.treatment, 240, 'Moisture-Wicking'),
          seamType: clampStr(p.fabricSpecs?.seamType, 240, 'Reinforced Seam'),
          breathabilityRating: clampStr(
            p.fabricSpecs?.breathabilityRating,
            160,
            'High Permeability'
          ),
        },
        athleteFitNotes: clampStr(p.athleteFitNotes, 600, 'Standard tailored fit.'),
        featured: Boolean(p.featured),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof p.compareAtPrice === 'number' && p.compareAtPrice >= 0) {
        payload.compareAtPrice = Math.min(100000, p.compareAtPrice);
      }
      if (p.detailImage) {
        payload.detailImage = clampStr(p.detailImage, 500);
      }

      batch.set(doc(db, 'products', safeId), payload);
      syncedCount += 1;
    }

    if (syncedCount > 0) {
      await batch.commit();
      await appendSyncLogInFirestore({
        event: 'FIRESTORE_CATALOG_SYNCED',
        details: `Synchronized ${syncedCount} server/WooCommerce SKUs into Cloud Firestore.`,
        status: 'success',
      });
    }
    return syncedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}

export async function removeLegacySampleProductsFromFirestoreAsAdmin(): Promise<number> {
  const user = auth.currentUser;
  if (!user || !(await checkIsUserAdmin(user))) return 0;

  try {
    const legacySet = new Set(LEGACY_SAMPLE_PRODUCT_IDS);
    const prodSnap = await getDocs(collection(db, 'products'));
    const toDelete = prodSnap.docs.filter((d) => legacySet.has(d.id));
    if (toDelete.length === 0) return 0;

    const batch = writeBatch(db);
    for (const d of toDelete) {
      batch.delete(doc(db, 'products', d.id));
    }
    await batch.commit();
    await appendSyncLogInFirestore({
      event: 'FIRESTORE_SAMPLES_REMOVED',
      details: `Removed ${toDelete.length} non-WooCommerce sample product documents from Firestore.`,
      status: 'info',
    });
    return toDelete.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'products');
  }
}

// ================= OWNER-ONLY INTEGRATION CREDENTIALS BACKUP =================

export interface WooSecretsDoc {
  storeUrl: string;
  consumerKey?: string;
  consumerSecret?: string;
  webhookSecret?: string;
}

export interface PaynowSecretsDoc {
  integrationId: string;
  integrationKey: string;
}

function isVerifiedOwner(): boolean {
  const user = auth.currentUser;
  return Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()
  );
}

export async function getWooSecretsFromFirestore(): Promise<WooSecretsDoc | null> {
  if (!isVerifiedOwner()) return null;
  const path = 'adminSecrets/woocommerce';
  try {
    const snap = await getDoc(doc(db, 'adminSecrets', 'woocommerce'));
    if (!snap.exists()) return null;
    const d = snap.data();
    const storeUrl = typeof d.storeUrl === 'string' ? d.storeUrl.trim() : '';
    if (!storeUrl) return null;
    return {
      storeUrl,
      ...(typeof d.consumerKey === 'string' && d.consumerKey.trim()
        ? { consumerKey: d.consumerKey.trim() }
        : {}),
      ...(typeof d.consumerSecret === 'string' && d.consumerSecret.trim()
        ? { consumerSecret: d.consumerSecret.trim() }
        : {}),
      ...(typeof d.webhookSecret === 'string' && d.webhookSecret.trim()
        ? { webhookSecret: d.webhookSecret.trim() }
        : {}),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveWooSecretsInFirestore(params: {
  storeUrl?: string;
  consumerKey?: string;
  consumerSecret?: string;
  webhookSecret?: string;
}): Promise<boolean> {
  if (!isVerifiedOwner()) return false;
  const path = 'adminSecrets/woocommerce';
  try {
    const existing = await getWooSecretsFromFirestore().catch(() => null);
    const storeUrl = clampStr(
      params.storeUrl || existing?.storeUrl || 'https://store.offsideapparell.com',
      240
    );
    if (storeUrl.length < 8) return false;

    const payload: Record<string, unknown> = {
      storeUrl,
      updatedAt: serverTimestamp(),
    };
    const consumerKey = clampStr(params.consumerKey || existing?.consumerKey, 200);
    const consumerSecret = clampStr(params.consumerSecret || existing?.consumerSecret, 200);
    const webhookSecret = clampStr(params.webhookSecret || existing?.webhookSecret, 200);
    if (consumerKey) payload.consumerKey = consumerKey;
    if (consumerSecret) payload.consumerSecret = consumerSecret;
    if (webhookSecret) payload.webhookSecret = webhookSecret;

    await setDoc(doc(db, 'adminSecrets', 'woocommerce'), payload);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getPaynowSecretsFromFirestore(): Promise<PaynowSecretsDoc | null> {
  if (!isVerifiedOwner()) return null;
  const path = 'adminSecrets/paynow';
  try {
    const snap = await getDoc(doc(db, 'adminSecrets', 'paynow'));
    if (!snap.exists()) return null;
    const d = snap.data();
    const integrationId = typeof d.integrationId === 'string' ? d.integrationId.trim() : '';
    const integrationKey = typeof d.integrationKey === 'string' ? d.integrationKey.trim() : '';
    if (!integrationId || !integrationKey) return null;
    return { integrationId, integrationKey };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePaynowSecretsInFirestore(
  params: PaynowSecretsDoc
): Promise<boolean> {
  if (!isVerifiedOwner()) return false;
  const integrationId = clampStr(params.integrationId, 64);
  const integrationKey = clampStr(params.integrationKey, 200);
  if (!integrationId || !integrationKey) return false;
  const path = 'adminSecrets/paynow';
  try {
    await setDoc(doc(db, 'adminSecrets', 'paynow'), {
      integrationId,
      integrationKey,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ================= OWNER-ONLY AUTH VAULT (ACCOUNTS & HASHED CREDENTIALS) =================

export async function getAuthVaultFromFirestore(): Promise<AuthVaultSnapshot> {
  if (!isVerifiedOwner()) {
    return { superuser: null, users: [], rightsProfiles: [] };
  }

  let superuser: AuthSuperuserBackup | null = null;
  const users: AuthUserBackup[] = [];
  const rightsProfiles: RightsProfileBackup[] = [];

  try {
    const superSnap = await getDoc(doc(db, 'adminAuthVault', 'superuser'));
    if (superSnap.exists()) {
      const d = superSnap.data();
      if (
        typeof d.id === 'string' &&
        typeof d.username === 'string' &&
        typeof d.email === 'string' &&
        typeof d.passwordHash === 'string' &&
        typeof d.salt === 'string'
      ) {
        superuser = {
          id: d.id,
          username: d.username,
          email: d.email,
          fullName: typeof d.fullName === 'string' ? d.fullName : 'Superuser Operations Lead',
          passwordHash: d.passwordHash,
          salt: d.salt,
          active: typeof d.active === 'boolean' ? d.active : true,
          createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
        };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'adminAuthVault/superuser');
  }

  try {
    const usersSnap = await getDocs(
      query(collection(db, 'adminAuthVault', 'directory', 'users'), limit(500))
    );
    for (const docSnap of usersSnap.docs) {
      const d = docSnap.data();
      if (
        typeof d.id === 'string' &&
        typeof d.username === 'string' &&
        typeof d.email === 'string' &&
        typeof d.passwordHash === 'string' &&
        typeof d.salt === 'string'
      ) {
        const role: 'staff' | 'customer' = d.role === 'staff' ? 'staff' : 'customer';
        users.push({
          id: d.id,
          username: d.username,
          email: d.email,
          fullName: typeof d.fullName === 'string' ? d.fullName : d.username,
          role,
          passwordHash: d.passwordHash,
          salt: d.salt,
          active: typeof d.active === 'boolean' ? d.active : true,
          createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
          ...(typeof d.createdBy === 'string' && d.createdBy ? { createdBy: d.createdBy } : {}),
          ...(Array.isArray(d.permissions) ? { permissions: d.permissions } : {}),
          ...(typeof d.rightsProfileName === 'string' && d.rightsProfileName
            ? { rightsProfileName: d.rightsProfileName }
            : {}),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'adminAuthVault/directory/users');
  }

  try {
    const profilesSnap = await getDocs(
      query(collection(db, 'adminAuthVault', 'directory', 'rightsProfiles'), limit(100))
    );
    for (const docSnap of profilesSnap.docs) {
      const d = docSnap.data();
      if (
        typeof d.id === 'string' &&
        typeof d.name === 'string' &&
        Array.isArray(d.permissions) &&
        d.permissions.length > 0
      ) {
        rightsProfiles.push({
          id: d.id,
          name: d.name,
          description: typeof d.description === 'string' ? d.description : '',
          permissions: d.permissions,
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'adminAuthVault/directory/rightsProfiles');
  }

  return { superuser, users, rightsProfiles };
}

export async function syncAuthVaultToFirestore(snapshot: AuthVaultSnapshot): Promise<number> {
  if (!isVerifiedOwner()) return 0;

  type PendingWrite = { ref: ReturnType<typeof doc>; data: Record<string, unknown> };
  const writes: PendingWrite[] = [];

  if (snapshot.superuser) {
    const s = snapshot.superuser;
    writes.push({
      ref: doc(db, 'adminAuthVault', 'superuser'),
      data: {
        id: toSafeId(s.id),
        username: clampStr(s.username.toLowerCase(), 32),
        email: clampStr(s.email.toLowerCase(), 160),
        fullName: clampStr(s.fullName, 80, 'Superuser Operations Lead'),
        passwordHash: s.passwordHash,
        salt: s.salt,
        active: Boolean(s.active),
        createdAt: clampStr(s.createdAt, 64, new Date().toISOString()),
        updatedAt: serverTimestamp(),
      },
    });
  }

  for (const u of snapshot.users.slice(0, 500)) {
    const safeId = toSafeId(u.id);
    const data: Record<string, unknown> = {
      id: safeId,
      username: clampStr(u.username.toLowerCase(), 32),
      email: clampStr(u.email.toLowerCase(), 160),
      fullName: clampStr(u.fullName, 80, u.username),
      role: u.role === 'staff' ? 'staff' : 'customer',
      passwordHash: u.passwordHash,
      salt: u.salt,
      active: Boolean(u.active),
      createdAt: clampStr(u.createdAt, 64, new Date().toISOString()),
      updatedAt: serverTimestamp(),
    };
    if (u.createdBy) data.createdBy = clampStr(u.createdBy, 64);
    if (u.role === 'staff' && Array.isArray(u.permissions)) {
      data.permissions = u.permissions.slice(0, 16);
    }
    if (u.rightsProfileName) data.rightsProfileName = clampStr(u.rightsProfileName, 64);
    writes.push({
      ref: doc(db, 'adminAuthVault', 'directory', 'users', safeId),
      data,
    });
  }

  for (const p of snapshot.rightsProfiles.slice(0, 100)) {
    const safeId = toSafeId(p.id);
    if (!Array.isArray(p.permissions) || p.permissions.length === 0) continue;
    writes.push({
      ref: doc(db, 'adminAuthVault', 'directory', 'rightsProfiles', safeId),
      data: {
        id: safeId,
        name: clampStr(p.name, 64),
        description: clampStr(p.description, 180),
        permissions: p.permissions.slice(0, 16),
        updatedAt: serverTimestamp(),
      },
    });
  }

  if (writes.length === 0) return 0;

  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < writes.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const w of writes.slice(i, i + CHUNK_SIZE)) {
        batch.set(w.ref, w.data);
      }
      await batch.commit();
    }
    return writes.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'adminAuthVault');
  }
}

export async function deleteStaffBackupFromFirestore(staffId: string): Promise<void> {
  if (!isVerifiedOwner()) return;
  const safeId = toSafeId(staffId);
  const path = `adminAuthVault/directory/users/${safeId}`;
  try {
    await deleteDoc(doc(db, 'adminAuthVault', 'directory', 'users', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteRightsProfileBackupFromFirestore(profileId: string): Promise<void> {
  if (!isVerifiedOwner()) return;
  const safeId = toSafeId(profileId);
  const path = `adminAuthVault/directory/rightsProfiles/${safeId}`;
  try {
    await deleteDoc(doc(db, 'adminAuthVault', 'directory', 'rightsProfiles', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

