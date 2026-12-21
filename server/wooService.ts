import crypto from 'node:crypto';
import type {
  CartItem,
  CustomerOrderRecord,
  GarmentSize,
  OrderPrivateShippingInfo,
  OrderStatus,
  Product,
  ShipmentStatus,
  ShipmentTrackingRecord,
  SizingType,
  WooCommerceStatus,
  WooCommerceSyncSummary,
  WooCommerceTestResult,
} from '../src/types/store.ts';
import { normalizeProductCategory } from '../src/types/store.ts';
import {
  appendSyncLogOnServer,
  getEffectiveWooCredentialsConfig,
  getEffectiveServerProducts,
  getOrderEntryForWooSync,
  getWooSyncState,
  HttpError,
  isBlockedPrivateHost,
  parseValidatedWooBaseUrl,
  removeWooSyncedProductOnServer,
  updateWooSyncState,
  upsertWooSyncedOrderOnServer,
  upsertWooSyncedProductOnServer,
} from './authStore.ts';

const DEFAULT_FALLBACK_IMAGE = '/src/assets/images/product_stealth_jersey_1793037645515.jpg';

interface WooImage {
  id?: number;
  src?: string;
}

interface WooCategory {
  id?: number;
  name?: string;
  slug?: string;
}

interface WooAttribute {
  id?: number;
  name?: string;
  options?: string[];
  variation?: boolean;
}

interface WooProductPayload {
  id: number;
  name?: string;
  slug?: string;
  sku?: string;
  type?: string;
  status?: string;
  description?: string;
  short_description?: string;
  price?: string;
  regular_price?: string;
  sale_price?: string;
  stock_quantity?: number | null;
  manage_stock?: boolean;
  stock_status?: string;
  featured?: boolean;
  categories?: WooCategory[];
  images?: WooImage[];
  attributes?: WooAttribute[];
}

interface WooVariationPayload {
  id: number;
  sku?: string;
  stock_quantity?: number | null;
  manage_stock?: boolean;
  stock_status?: string;
  attributes?: { name?: string; option?: string }[];
}

interface WooOrderLineItem {
  id?: number;
  product_id?: number;
  name?: string;
  quantity?: number;
  total?: string;
  price?: number;
  meta_data?: { key?: string; value?: unknown }[];
}

interface WooOrderPayload {
  id: number;
  number?: string;
  status?: string;
  currency?: string;
  date_created?: string;
  total?: string;
  discount_total?: string;
  shipping_total?: string;
  total_tax?: string;
  payment_method?: string;
  payment_method_title?: string;
  billing?: {
    first_name?: string;
    last_name?: string;
    email?: string;
    phone?: string;
    address_1?: string;
    address_2?: string;
    city?: string;
    postcode?: string;
    country?: string;
    company?: string;
  };
  shipping?: {
    first_name?: string;
    last_name?: string;
    address_1?: string;
    address_2?: string;
    city?: string;
    postcode?: string;
    country?: string;
  };
  shipping_lines?: { method_title?: string; method_id?: string; total?: string }[];
  line_items?: WooOrderLineItem[];
}



interface WooStoreApiProductPayload {
  id: number;
  name?: string;
  slug?: string;
  sku?: string;
  type?: string;
  description?: string;
  short_description?: string;
  on_sale?: boolean;
  is_in_stock?: boolean;
  prices?: {
    price?: string;
    regular_price?: string;
    sale_price?: string;
    currency_code?: string;
    currency_minor_unit?: number;
  };
  categories?: { id?: number; name?: string; slug?: string }[];
  images?: { id?: number; src?: string; thumbnail?: string }[];
  attributes?: {
    id?: number;
    name?: string;
    terms?: { id?: number; name?: string; slug?: string }[];
  }[];
}

function getWooStoreBase(): { apiBase: string; host: string; storeUrl: string } {
  const creds = getEffectiveWooCredentialsConfig();
  const parsed = creds.storeUrl ? parseValidatedWooBaseUrl(creds.storeUrl) : null;
  if (!parsed) {
    throw new HttpError(
      400,
      'WooCommerce Store URL must be a valid public HTTPS store URL (e.g. https://store.offsideapparell.com).'
    );
  }
  return {
    apiBase: parsed.apiBase,
    host: parsed.host,
    storeUrl: creds.storeUrl,
  };
}

function getWooCredentials(): {
  apiBase: string;
  host: string;
  consumerKey: string;
  consumerSecret: string;
} {
  const creds = getEffectiveWooCredentialsConfig();
  if (!creds.storeUrl || !creds.consumerKey || !creds.consumerSecret) {
    throw new HttpError(
      503,
      'WooCommerce REST API keys are not configured. Enter your Consumer Key and Consumer Secret in Admin -> Commerce Core or set WOOCOMMERCE_CONSUMER_KEY and WOOCOMMERCE_CONSUMER_SECRET.'
    );
  }

  const parsed = parseValidatedWooBaseUrl(creds.storeUrl);
  if (!parsed) {
    throw new HttpError(
      400,
      'WOOCOMMERCE_STORE_URL must be a valid public HTTPS WooCommerce store URL (e.g. https://store.offsideapparell.com).'
    );
  }

  return {
    apiBase: parsed.apiBase,
    host: parsed.host,
    consumerKey: creds.consumerKey,
    consumerSecret: creds.consumerSecret,
  };
}

function resolveWebhookUrl(originHint?: string): string {
  if (originHint) {
    try {
      const parsed = new URL(originHint);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.origin}/api/integrations/woocommerce/webhook`;
      }
    } catch {
      // Fallback below
    }
  }
  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(appUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.origin}/api/integrations/woocommerce/webhook`;
      }
    } catch {
      // Fallback below
    }
  }
  return `http://localhost:${Number(process.env.PORT) || 3000}/api/integrations/woocommerce/webhook`;
}

export function getWooCommerceStatus(originHint?: string): WooCommerceStatus {
  const creds = getEffectiveWooCredentialsConfig();
  const parsed = creds.storeUrl ? parseValidatedWooBaseUrl(creds.storeUrl) : null;
  const configured = Boolean(parsed && creds.consumerKey && creds.consumerSecret);
  const publicSyncActive = Boolean(parsed);
  const syncState = getWooSyncState();

  return {
    configured,
    publicSyncActive,
    credentialSource: creds.credentialSource,
    webhookSecretConfigured: Boolean(creds.webhookSecret),
    storeUrl: parsed?.apiBase ?? null,
    storeHost: parsed?.host ?? null,
    webhookUrl: resolveWebhookUrl(originHint),
    autoSyncOrders: syncState.autoSyncOrders,
    lastSyncAt: syncState.lastSyncAt,
    lastSyncDirection: syncState.lastSyncDirection,
    lastError: syncState.lastError,
    linkedProductsCount: Object.keys(syncState.productLinks).length,
    linkedOrdersCount: Object.keys(syncState.orderLinks).length,
  };
}

async function wooRequest<T>(
  endpointPath: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown } = {}
): Promise<T> {
  const creds = getWooCredentials();
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  const baseUrl = `${creds.apiBase}/wp-json/wc/v3${cleanPath}`;
  const authHeader = `Basic ${Buffer.from(`${creds.consumerKey}:${creds.consumerSecret}`).toString('base64')}`;

  const doFetch = async (targetUrl: string, includeAuthHeader: boolean): Promise<Response> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'OffsideApparell-CommerceSync/1.0',
    };
    if (includeAuthHeader) {
      headers.Authorization = authHeader;
    }
    return fetch(targetUrl, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  };

  const formatWooNetworkError = (err: unknown, host: string): string => {
    const raw = err instanceof Error ? err.message : String(err || 'Unable to reach WooCommerce store.');
    const lower = raw.toLowerCase();
    const isTimeout =
      (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) ||
      lower.includes('timeout') ||
      lower.includes('aborted');
    if (isTimeout) {
      return `Connection to ${host} timed out after 15s. GoDaddy / cPanel firewalls (or Wordfence / Imunify360) may be blocking outbound requests from this cloud server IP — test from your live host or allowlist cloud/API access to /wp-json/wc/v3/.`;
    }
    if (lower.includes('enotfound') || lower.includes('getaddrinfo')) {
      return `Could not resolve hostname ${host}. Check the WooCommerce Store URL DNS setting.`;
    }
    return raw.slice(0, 260);
  };

  let resp: Response;
  try {
    resp = await doFetch(baseUrl, true);
    // Many WordPress/cPanel/LiteSpeed hosts strip the HTTP Authorization header; retry via HTTPS query auth
    if (resp.status === 401 || resp.status === 403) {
      const urlWithQuery = new URL(baseUrl);
      urlWithQuery.searchParams.set('consumer_key', creds.consumerKey);
      urlWithQuery.searchParams.set('consumer_secret', creds.consumerSecret);
      resp = await doFetch(urlWithQuery.toString(), false);
    }
    // Fallback for WordPress sites using Plain permalinks (where /wp-json/ returns 404)
    if (resp.status === 404) {
      const restRouteUrl = new URL(`${creds.apiBase}/`);
      const qIdx = cleanPath.indexOf('?');
      const routeOnly = qIdx >= 0 ? cleanPath.slice(0, qIdx) : cleanPath;
      restRouteUrl.searchParams.set('rest_route', `/wc/v3${routeOnly}`);
      if (qIdx >= 0) {
        const extraParams = new URLSearchParams(cleanPath.slice(qIdx + 1));
        extraParams.forEach((v, k) => restRouteUrl.searchParams.set(k, v));
      }
      let fallbackResp = await doFetch(restRouteUrl.toString(), true);
      if (fallbackResp.status === 401 || fallbackResp.status === 403) {
        restRouteUrl.searchParams.set('consumer_key', creds.consumerKey);
        restRouteUrl.searchParams.set('consumer_secret', creds.consumerSecret);
        fallbackResp = await doFetch(restRouteUrl.toString(), false);
      }
      resp = fallbackResp;
    }
  } catch (err) {
    const msg = formatWooNetworkError(err, creds.host);
    updateWooSyncState({ lastError: msg });
    throw new HttpError(502, `WooCommerce connection failed: ${msg}`);
  }

  const rawText = await resp.text();
  let parsedJson: unknown = null;
  if (rawText) {
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      parsedJson = null;
    }
  }

  if (!resp.ok) {
    const wooMsg =
      parsedJson &&
      typeof parsedJson === 'object' &&
      'message' in parsedJson &&
      typeof (parsedJson as { message?: unknown }).message === 'string'
        ? (parsedJson as { message: string }).message
        : resp.status === 403 && rawText.includes('<html')
        ? `WooCommerce host (${creds.host}) returned an HTML security/bot challenge (HTTP 403). Allowlist /wp-json/wc/v3/ in your firewall or CDN.`
        : `WooCommerce REST API returned HTTP ${resp.status}`;
    const safeMsg = wooMsg.slice(0, 260);
    updateWooSyncState({ lastError: safeMsg });
    throw new HttpError(resp.status >= 400 && resp.status < 500 ? 400 : 502, safeMsg);
  }

  return parsedJson as T;
}

async function wooPublicStoreRequest<T>(endpointPath: string): Promise<T> {
  const { apiBase, host } = getWooStoreBase();
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  const targetUrl = `${apiBase}/wp-json/wc/store/v1${cleanPath}`;

  let resp: Response;
  try {
    resp = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'OffsideApparell-StorefrontSync/1.0',
      },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Unable to reach WooCommerce public Store API.';
    const isTimeout =
      (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) ||
      raw.toLowerCase().includes('timeout') ||
      raw.toLowerCase().includes('aborted');
    const msg = isTimeout
      ? `Connection to ${host} timed out after 15s (firewall or hosting block on port 443).`
      : raw.slice(0, 260);
    throw new HttpError(502, `WooCommerce public API failed: ${msg}`);
  }

  const rawText = await resp.text();
  let parsedJson: unknown = null;
  if (rawText) {
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      parsedJson = null;
    }
  }
  if (!resp.ok || parsedJson === null) {
    throw new HttpError(
      resp.status >= 400 && resp.status < 500 ? 400 : 502,
      `WooCommerce Store API returned HTTP ${resp.status}`
    );
  }
  return parsedJson as T;
}

function stripHtmlClean(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeImageUrl(raw: string | undefined): string {
  if (!raw || typeof raw !== 'string') return DEFAULT_FALLBACK_IMAGE;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' && !isBlockedPrivateHost(parsed.hostname)) {
      return parsed.toString();
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_FALLBACK_IMAGE;
}

function mapWooCategory(categories?: WooCategory[], productTitle?: string): string {
  const combined = [
    ...(categories || []).map((c) => c?.name || ''),
    productTitle || '',
  ]
    .join(' ')
    .trim();
  return normalizeProductCategory(combined);
}

function inferWooSizingType(category: string, sizes: string[]): SizingType {
  const cat = category.toLowerCase();
  if (cat.includes('foot') || sizes.some((s) => s.toUpperCase().startsWith('US '))) {
    return 'footwear_us';
  }
  if (cat.includes('bottom') || sizes.some((s) => /^(28|30|32|34|36|38)$/.test(s))) {
    return 'bottoms_waist';
  }
  if (cat.includes('accessor') || cat.includes('bag') || sizes.includes('ONE SIZE')) {
    return 'accessories_one_size';
  }
  if (sizes.some((s) => s.includes('/'))) {
    return 'dual_fit';
  }
  if (sizes.some((s) => /^Y/i.test(s))) {
    return 'youth_alpha';
  }
  return 'apparel_alpha';
}

function mapWooStatusToOrderStatus(rawStatus: string | undefined): OrderStatus {
  const clean = String(rawStatus || '').toLowerCase();
  if (clean === 'completed') return 'Delivered';
  if (clean === 'processing') return 'Preparing Shipment';
  if (clean === 'on-hold' || clean === 'pending') return 'Confirmed';
  return 'Confirmed';
}

function mapOrderStatusToWooStatus(status: OrderStatus): string {
  if (status === 'Delivered') return 'completed';
  if (status === 'Dispatched' || status === 'Preparing Shipment') return 'processing';
  return 'processing';
}

function mapWooProductToStoreProduct(
  wc: WooProductPayload,
  variations: WooVariationPayload[] = []
): Omit<Product, 'id'> {
  const title = stripHtmlClean(wc.name || `Official Apparel #${wc.id}`).slice(0, 120) || `Official Apparel #${wc.id}`;
  const category = mapWooCategory(wc.categories, title);
  const description =
    stripHtmlClean(wc.description || wc.short_description).slice(0, 600) ||
    `Official ${category} apparel crafted for quality, identity, and everyday performance.`;
  const tagline =
    stripHtmlClean(wc.short_description).slice(0, 110) || `${category} Collection`;

  const regPrice = Number(wc.regular_price || wc.price || 0);
  const salePrice = Number(wc.sale_price || 0);
  const price =
    salePrice > 0 && salePrice < regPrice
      ? Math.round(salePrice * 100) / 100
      : regPrice > 0
      ? Math.round(regPrice * 100) / 100
      : 45;
  const compareAtPrice = salePrice > 0 && regPrice > salePrice ? Math.round(regPrice * 100) / 100 : undefined;

  const sizeAttr = wc.attributes?.find((a) => /size/i.test(String(a.name || '')));
  let sizes: GarmentSize[] = Array.isArray(sizeAttr?.options)
    ? sizeAttr.options.map((s) => String(s).trim().slice(0, 20)).filter(Boolean)
    : [];

  const stockBySize: Partial<Record<GarmentSize, number>> = {};
  if (variations.length > 0) {
    for (const v of variations) {
      const szOpt =
        v.attributes?.find((a) => /size/i.test(String(a.name || '')))?.option ||
        v.attributes?.[0]?.option;
      const szLabel = String(szOpt || 'M').trim().slice(0, 20);
      if (!sizes.includes(szLabel)) sizes.push(szLabel);
      const qty =
        typeof v.stock_quantity === 'number'
          ? Math.max(0, Math.floor(v.stock_quantity))
          : v.stock_status === 'outofstock'
          ? 0
          : 15;
      stockBySize[szLabel] = (stockBySize[szLabel] ?? 0) + qty;
    }
  } else {
    if (sizes.length === 0) {
      sizes = category === 'Footwear' ? ['US 8', 'US 9', 'US 10', 'US 11'] : ['S', 'M', 'L', 'XL'];
    }
    const baseTotal =
      typeof wc.stock_quantity === 'number'
        ? Math.max(0, Math.floor(wc.stock_quantity))
        : wc.stock_status === 'outofstock'
        ? 0
        : 24;
    const perSize = Math.floor(baseTotal / sizes.length);
    let rem = baseTotal % sizes.length;
    for (const sz of sizes) {
      stockBySize[sz] = perSize + (rem > 0 ? 1 : 0);
      if (rem > 0) rem -= 1;
    }
  }

  sizes = Array.from(new Set(sizes)).slice(0, 16);
  const totalQty = sizes.reduce((sum, sz) => sum + Math.max(0, stockBySize[sz] ?? 0), 0);
  const colorAttr = wc.attributes?.find((a) => /colou?r/i.test(String(a.name || '')));
  const colors =
    Array.isArray(colorAttr?.options) && colorAttr.options.length > 0
      ? colorAttr.options.slice(0, 5).map((name) => ({ name: String(name).trim(), hex: '#1E293B' }))
      : [{ name: 'Pitch Carbon', hex: '#0F1115' }];

  return {
    skuCode: (wc.sku || `WC-${wc.id}`).trim().slice(0, 48),
    title,
    handle: (wc.slug || `woo-${wc.id}`).trim().slice(0, 80),
    tagline,
    description,
    price,
    compareAtPrice,
    currency: 'USD',
    category,
    sizingType: inferWooSizingType(category, sizes),
    discipline: 'All',
    image: sanitizeImageUrl(wc.images?.[0]?.src),
    detailImage: wc.images?.[1]?.src ? sanitizeImageUrl(wc.images[1].src) : undefined,
    sizes,
    colors,
    inStock: totalQty > 0,
    inventoryQuantity: totalQty,
    stockBySize,
    stockFloor: 8,
    stockCeiling: 80,
    weightGsm: 145,
    fabricSpecs: {
      composition: 'Performance Technical Knit',
      treatment: 'Moisture-Wicking Finish',
      seamType: 'Reinforced Twin-Needle Seam',
      breathabilityRating: 'Breathable Weave',
    },
    athleteFitNotes: 'Standard tailored sizing with verified per-size warehouse stock.',
    featured: Boolean(wc.featured),
  };
}

function mapWooStoreApiProductToStoreProduct(
  wc: WooStoreApiProductPayload
): Omit<Product, 'id'> {
  const minorUnit =
    typeof wc.prices?.currency_minor_unit === 'number' && wc.prices.currency_minor_unit >= 0
      ? wc.prices.currency_minor_unit
      : 2;
  const divisor = Math.pow(10, minorUnit);
  const rawPrice = Number(wc.prices?.price || 0) / divisor;
  const rawRegular = Number(wc.prices?.regular_price || wc.prices?.price || 0) / divisor;
  const rawSale = Number(wc.prices?.sale_price || 0) / divisor;

  const sizeAttr = wc.attributes?.find((a) => /size/i.test(String(a.name || '')));
  const colorAttr = wc.attributes?.find((a) => /colou?r/i.test(String(a.name || '')));

  const converted: WooProductPayload = {
    id: wc.id,
    name: wc.name,
    slug: wc.slug,
    sku: wc.sku,
    type: wc.type,
    status: 'publish',
    description: wc.description,
    short_description: wc.short_description,
    price: Number.isFinite(rawPrice) && rawPrice > 0 ? String(rawPrice) : '45',
    regular_price: Number.isFinite(rawRegular) && rawRegular > 0 ? String(rawRegular) : '45',
    sale_price:
      wc.on_sale && Number.isFinite(rawSale) && rawSale > 0 && rawSale < rawRegular
        ? String(rawSale)
        : '',
    stock_status: wc.is_in_stock === false ? 'outofstock' : 'instock',
    categories: wc.categories,
    images: wc.images,
    attributes: [
      ...(sizeAttr
        ? [
            {
              name: sizeAttr.name,
              options: (sizeAttr.terms || [])
                .map((t) => String(t.name || '').trim())
                .filter((n) => n && n.toLowerCase() !== 'default title'),
            },
          ]
        : []),
      ...(colorAttr
        ? [
            {
              name: colorAttr.name,
              options: (colorAttr.terms || [])
                .map((t) => String(t.name || '').trim())
                .filter((n) => n && n.toLowerCase() !== 'default title'),
            },
          ]
        : []),
    ],
  };

  return mapWooProductToStoreProduct(converted);
}

function mapWooOrderToEntry(wcOrder: WooOrderPayload) {
  const orderNumber = `WC-${String(wcOrder.number || wcOrder.id).replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const total = Math.max(0, Math.round(Number(wcOrder.total || 0) * 100) / 100);
  const discountAmount = Math.max(0, Math.round(Number(wcOrder.discount_total || 0) * 100) / 100);
  const shippingAmount = Math.max(0, Math.round(Number(wcOrder.shipping_total || 0) * 100) / 100);
  const taxAmount = Math.max(0, Math.round(Number(wcOrder.total_tax || 0) * 100) / 100);
  const subtotal = Math.max(0, Math.round((total - shippingAmount - taxAmount + discountAmount) * 100) / 100);

  const rawDate = wcOrder.date_created ? new Date(wcOrder.date_created) : new Date();
  const safeDate = Number.isNaN(rawDate.getTime()) ? new Date() : rawDate;
  const dateLabel = safeDate.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const deliveryDate = new Date(safeDate.getTime() + 3 * 24 * 60 * 60 * 1000);
  const estimatedDelivery = deliveryDate.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const shippingMethodTitle = String(wcOrder.shipping_lines?.[0]?.method_title || '').toLowerCase();
  const isExpress = shippingMethodTitle.includes('express') || shippingMethodTitle.includes('priority');
  const orderStatus = mapWooStatusToOrderStatus(wcOrder.status);
  const shipmentStatus: ShipmentStatus =
    orderStatus === 'Delivered'
      ? 'Delivered'
      : orderStatus === 'Dispatched'
      ? 'Shipped'
      : orderStatus === 'Preparing Shipment'
      ? 'Processing'
      : 'Ordered';

  const items = (wcOrder.line_items || []).slice(0, 30).map((li) => {
    const qty = Math.max(1, Math.floor(Number(li.quantity || 1)));
    const lineTotal = Number(li.total || 0);
    const unitPrice =
      typeof li.price === 'number' && li.price > 0
        ? Math.round(li.price * 100) / 100
        : Math.round((lineTotal / qty) * 100) / 100;
    const sizeMeta = li.meta_data?.find((m) => /size/i.test(String(m.key || '')));
    const colorMeta = li.meta_data?.find((m) => /colou?r/i.test(String(m.key || '')));
    return {
      productId: li.product_id ? `offside-woo-${li.product_id}` : 'woo-item',
      title: String(li.name || 'WooCommerce Item').slice(0, 120),
      price: unitPrice,
      size: String(sizeMeta?.value || 'M').slice(0, 20),
      color: String(colorMeta?.value || 'Standard').slice(0, 60),
      quantity: qty,
    };
  });

  const bill = wcOrder.billing || {};
  const ship = wcOrder.shipping || {};
  const firstName = String(ship.first_name || bill.first_name || 'WooCommerce').slice(0, 80);
  const lastName = String(ship.last_name || bill.last_name || 'Customer').slice(0, 80);
  const city = String(ship.city || bill.city || 'Harare').slice(0, 80);
  const country = String(ship.country || bill.country || 'ZW').slice(0, 80);

  const rawMethod = String(wcOrder.payment_method || '').toLowerCase();
  const paymentMethod: CustomerOrderRecord['paymentMethod'] = rawMethod.includes('paynow')
    ? 'paynow'
    : 'card';

  const order: CustomerOrderRecord = {
    orderNumber,
    userId: `woo-customer-${wcOrder.id}`,
    orderRef: `WOO-#${wcOrder.id}`,
    date: dateLabel,
    items,
    shippingMethod: isExpress ? 'express' : 'standard',
    paymentMethod,
    subtotal,
    discountAmount,
    shippingAmount,
    taxAmount,
    total,
    estimatedDelivery,
    status: orderStatus,
    stockDeducted: true,
    createdAtMillis: safeDate.getTime(),
    source: 'server',
  };

  const shipping: OrderPrivateShippingInfo = {
    email: String(bill.email || 'customer@woocommerce.store').slice(0, 160),
    firstName,
    lastName,
    clubOrTeam: bill.company ? String(bill.company).slice(0, 120) : undefined,
    address: String(ship.address_1 || bill.address_1 || 'Store Pickup / Shipping').slice(0, 200),
    apartment: String(ship.address_2 || bill.address_2 || '').slice(0, 100) || undefined,
    city,
    postalCode: String(ship.postcode || bill.postcode || '00000').slice(0, 24),
    country,
    phone: String(bill.phone || '').slice(0, 32),
  };

  const trackingNumber = `WOO-${wcOrder.id}`;
  const tracking: ShipmentTrackingRecord = {
    orderNumber,
    orderRef: `WOO-#${wcOrder.id}`,
    currentStatus: shipmentStatus,
    courier: wcOrder.shipping_lines?.[0]?.method_title || 'WooCommerce Dispatch',
    trackingNumber,
    orderDate: dateLabel,
    estimatedDelivery,
    athleteName: `${firstName} ${lastName}`.trim(),
    destination: `${city}, ${country}`,
    items: items.map((i) => ({ title: i.title, size: i.size, quantity: i.quantity })),
    checkpoints: [
      {
        step: 'Ordered',
        timestamp: dateLabel,
        location: 'WooCommerce Storefront',
        description: `Order #${wcOrder.id} synchronized from WooCommerce (${wcOrder.payment_method_title || 'Gateway'}).`,
        completed: true,
        active: shipmentStatus === 'Ordered',
      },
      {
        step: 'Processing',
        timestamp: shipmentStatus === 'Ordered' ? 'Scheduled' : dateLabel,
        location: 'Offside Fulfillment Hub',
        description: 'Order queued for warehouse picking & inspection.',
        completed: shipmentStatus !== 'Ordered',
        active: shipmentStatus === 'Processing',
      },
      {
        step: 'Shipped',
        timestamp: shipmentStatus === 'Shipped' || shipmentStatus === 'Delivered' ? dateLabel : 'Pending Dispatch',
        location: 'Courier Network',
        description: 'Handed over to courier carrier.',
        completed: shipmentStatus === 'Shipped' || shipmentStatus === 'Delivered',
        active: shipmentStatus === 'Shipped',
      },
      {
        step: 'Delivered',
        timestamp: shipmentStatus === 'Delivered' ? dateLabel : `Estimated ${estimatedDelivery}`,
        location: `${city}, ${country}`,
        description: 'Delivered to customer address.',
        completed: shipmentStatus === 'Delivered',
        active: shipmentStatus === 'Delivered',
      },
    ],
  };

  return { order, shipping, tracking };
}

export async function testWooCommerceConnection(): Promise<WooCommerceTestResult> {
  const effectiveCreds = getEffectiveWooCredentialsConfig();
  const startedAt = Date.now();

  if (!effectiveCreds.consumerKey || !effectiveCreds.consumerSecret) {
    const storeBase = getWooStoreBase();
    const publicCheck = await wooPublicStoreRequest<WooStoreApiProductPayload[]>('/products?per_page=1');
    const latencyMs = Date.now() - startedAt;
    updateWooSyncState({ lastError: null });
    appendSyncLogOnServer(
      'WOO_CONNECTION_VERIFIED',
      `Connected to WooCommerce public Store API on ${storeBase.host} (${Array.isArray(publicCheck) ? publicCheck.length : 0} sample items) in ${latencyMs}ms.`,
      'success'
    );
    return {
      ok: true,
      storeHost: storeBase.host,
      latencyMs,
      message: `Connected to public Store API on ${storeBase.host} in ${latencyMs}ms. Add Consumer Key & Secret for two-way order/inventory sync.`,
    };
  }

  const creds = getWooCredentials();

  try {
    const statusPayload = await wooRequest<{
      environment?: { version?: string };
      settings?: { currency?: string };
    }>('/system_status');
    const latencyMs = Date.now() - startedAt;
    updateWooSyncState({ lastError: null });
    appendSyncLogOnServer(
      'WOO_CONNECTION_VERIFIED',
      `Connected to WooCommerce (${creds.host}) in ${latencyMs}ms.`,
      'success'
    );
    return {
      ok: true,
      storeHost: creds.host,
      wcVersion: statusPayload?.environment?.version,
      currency: statusPayload?.settings?.currency,
      latencyMs,
      message: `Connected to ${creds.host}${statusPayload?.environment?.version ? ` (WooCommerce ${statusPayload.environment.version})` : ''} in ${latencyMs}ms.`,
    };
  } catch (err) {
    // Some stores restrict /system_status but allow /products?per_page=1 for catalog keys
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('cannot view') || msg.toLowerCase().includes('401') || msg.toLowerCase().includes('403')) {
      const productsCheck = await wooRequest<WooProductPayload[]>('/products?per_page=1');
      const latencyMs = Date.now() - startedAt;
      updateWooSyncState({ lastError: null });
      appendSyncLogOnServer(
        'WOO_CONNECTION_VERIFIED',
        `Connected to WooCommerce catalog endpoint on ${creds.host} (${Array.isArray(productsCheck) ? productsCheck.length : 0} sample items) in ${latencyMs}ms.`,
        'success'
      );
      return {
        ok: true,
        storeHost: creds.host,
        latencyMs,
        message: `Connected to ${creds.host} in ${latencyMs}ms.`,
      };
    }
    throw err;
  }
}

export async function pullProductsFromWooCommerce(
  actorLabel: string,
  originHint?: string
): Promise<WooCommerceSyncSummary> {
  const effectiveCreds = getEffectiveWooCredentialsConfig();
  if (!effectiveCreds.consumerKey || !effectiveCreds.consumerSecret) {
    return pullProductsFromWooCommercePublicApi(actorLabel, originHint);
  }

  const wooProducts = await wooRequest<WooProductPayload[]>('/products?per_page=100&status=publish');
  const rawList = Array.isArray(wooProducts) ? wooProducts : [];

  const validProducts: WooProductPayload[] = [];
  let skippedCount = 0;

  for (const wcProd of rawList) {
    if (!wcProd || typeof wcProd.id !== 'number') {
      skippedCount += 1;
      continue;
    }
    const cleanTitle = stripHtmlClean(wcProd.name).toLowerCase();
    const numericPrice = Number(wcProd.regular_price || wcProd.price || 0);
    const isEmptyPlaceholder =
      (!Number.isFinite(numericPrice) || numericPrice <= 0) &&
      (!cleanTitle || cleanTitle === '(no title)' || cleanTitle === 'product');
    if (isEmptyPlaceholder) {
      skippedCount += 1;
      continue;
    }
    validProducts.push(wcProd);
  }

  // Fetch variations for variable products in small concurrent batches
  const variationsMap = new Map<number, WooVariationPayload[]>();
  const variableProducts = validProducts.filter((p) => p.type === 'variable');
  const CONCURRENCY = 5;
  for (let i = 0; i < variableProducts.length; i += CONCURRENCY) {
    const chunk = variableProducts.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (wcProd) => {
        try {
          const vars = await wooRequest<WooVariationPayload[]>(
            `/products/${wcProd.id}/variations?per_page=50`
          );
          variationsMap.set(wcProd.id, Array.isArray(vars) ? vars : []);
        } catch {
          variationsMap.set(wcProd.id, []);
        }
      })
    );
  }

  let createdCount = 0;
  let updatedCount = 0;

  for (const wcProd of validProducts) {
    const variations = variationsMap.get(wcProd.id) || [];
    const productData = mapWooProductToStoreProduct(wcProd, variations);
    const result = upsertWooSyncedProductOnServer({
      wooProductId: wcProd.id,
      productData,
      actorLabel,
    });
    if (result.action === 'created') createdCount += 1;
    else updatedCount += 1;
  }

  updateWooSyncState({
    lastSyncAt: new Date().toISOString(),
    lastSyncDirection: 'pull_products',
    lastError: null,
  });

  const message = `Imported ${createdCount} new and updated ${updatedCount} WooCommerce products (${skippedCount} skipped).`;
  appendSyncLogOnServer('WOO_PULL_PRODUCTS', `${actorLabel}: ${message}`, 'success');

  return {
    ok: true,
    direction: 'pull_products',
    createdCount,
    updatedCount,
    skippedCount,
    message,
    status: getWooCommerceStatus(originHint),
  };
}

export async function pullProductsFromWooCommercePublicApi(
  actorLabel: string,
  originHint?: string
): Promise<WooCommerceSyncSummary> {
  const allProducts: WooStoreApiProductPayload[] = [];
  for (let page = 1; page <= 5; page += 1) {
    const batch = await wooPublicStoreRequest<WooStoreApiProductPayload[]>(
      `/products?per_page=100&page=${page}`
    );
    if (!Array.isArray(batch) || batch.length === 0) break;
    allProducts.push(...batch);
    if (batch.length < 100) break;
  }

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  for (const wcProd of allProducts) {
    if (!wcProd || typeof wcProd.id !== 'number') {
      skippedCount += 1;
      continue;
    }
    const cleanTitle = stripHtmlClean(wcProd.name).toLowerCase();
    if (!cleanTitle || cleanTitle === '(no title)') {
      skippedCount += 1;
      continue;
    }
    const productData = mapWooStoreApiProductToStoreProduct(wcProd);
    const result = upsertWooSyncedProductOnServer({
      wooProductId: wcProd.id,
      productData,
      actorLabel,
    });
    if (result.action === 'created') createdCount += 1;
    else updatedCount += 1;
  }

  updateWooSyncState({
    lastSyncAt: new Date().toISOString(),
    lastSyncDirection: 'pull_products',
    lastError: null,
  });

  const message = `Imported ${createdCount} new and updated ${updatedCount} WooCommerce Store API products (${skippedCount} skipped).`;
  appendSyncLogOnServer('WOO_PULL_PRODUCTS', `${actorLabel}: ${message}`, 'success');

  return {
    ok: true,
    direction: 'pull_products',
    createdCount,
    updatedCount,
    skippedCount,
    message,
    status: getWooCommerceStatus(originHint),
  };
}

let inFlightPublicWooSync: Promise<void> | null = null;
let lastPublicWooSyncAttemptMs = 0;
const PUBLIC_WOO_SYNC_TTL_MS = 5 * 60 * 1000;

export async function ensureWooProductsSyncedForPublicStore(): Promise<void> {
  const status = getWooCommerceStatus();
  if (!status.configured && !status.publicSyncActive) return;

  const now = Date.now();
  const hasLinkedProducts = status.linkedProductsCount > 0;
  if (hasLinkedProducts && now - lastPublicWooSyncAttemptMs < PUBLIC_WOO_SYNC_TTL_MS) {
    return;
  }
  if (!hasLinkedProducts && now - lastPublicWooSyncAttemptMs < 30 * 1000) {
    return;
  }

  if (!inFlightPublicWooSync) {
    lastPublicWooSyncAttemptMs = now;
    const syncJob = status.configured
      ? pullProductsFromWooCommerce('Storefront Auto-Sync').catch(() =>
          pullProductsFromWooCommercePublicApi('Storefront Public Auto-Sync')
        )
      : pullProductsFromWooCommercePublicApi('Storefront Public Auto-Sync');

    inFlightPublicWooSync = syncJob
      .then(() => undefined)
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'WooCommerce storefront auto-sync failed.';
        updateWooSyncState({ lastError: msg });
      })
      .finally(() => {
        inFlightPublicWooSync = null;
      });
  }

  if (!hasLinkedProducts) {
    await Promise.race([
      inFlightPublicWooSync,
      new Promise<void>((resolve) => setTimeout(resolve, 8000)),
    ]);
  }
}

export async function pushProductsToWooCommerce(params: {
  actorLabel: string;
  currentProducts?: Product[];
  originHint?: string;
}): Promise<WooCommerceSyncSummary> {
  const productsToPush = getEffectiveServerProducts(params.currentProducts);
  const syncState = getWooSyncState();
  const nextLinks = { ...syncState.productLinks };

  // Fetch existing WooCommerce categories so products attach to real category IDs
  const existingCategories = await wooRequest<WooCategory[]>('/products/categories?per_page=100');
  const categoryIdMap = new Map<string, number>();
  for (const cat of Array.isArray(existingCategories) ? existingCategories : []) {
    if (cat.id && cat.name) {
      categoryIdMap.set(cat.name.toLowerCase(), cat.id);
    }
  }

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  for (const prod of productsToPush) {
    if (!prod || !prod.id) {
      skippedCount += 1;
      continue;
    }

    const catName = (prod.category || 'Offside Sportswear').trim();
    let catId = categoryIdMap.get(catName.toLowerCase());
    if (!catId) {
      try {
        const createdCat = await wooRequest<WooCategory>('/products/categories', {
          method: 'POST',
          body: { name: catName },
        });
        if (createdCat?.id) {
          catId = createdCat.id;
          categoryIdMap.set(catName.toLowerCase(), catId);
        }
      } catch {
        // Non-fatal if category creation fails
      }
    }

    const stockQty = Math.max(0, Math.floor(Number(prod.inventoryQuantity ?? 0)));
    const payload = {
      name: prod.title,
      type: 'simple',
      sku: prod.skuCode,
      regular_price: String(prod.compareAtPrice && prod.compareAtPrice > prod.price ? prod.compareAtPrice : prod.price),
      sale_price:
        prod.compareAtPrice && prod.compareAtPrice > prod.price ? String(prod.price) : '',
      description: prod.description,
      short_description: prod.tagline,
      manage_stock: true,
      stock_quantity: stockQty,
      stock_status: stockQty > 0 ? 'instock' : 'outofstock',
      featured: Boolean(prod.featured),
      categories: catId ? [{ id: catId }] : [],
      attributes: [
        {
          name: 'Size',
          position: 0,
          visible: true,
          variation: false,
          options: prod.sizes.length > 0 ? prod.sizes : ['M'],
        },
        {
          name: 'Color',
          position: 1,
          visible: true,
          variation: false,
          options: prod.colors.map((c) => c.name),
        },
      ],
    };

    let existingWooId = nextLinks[prod.id];
    if (!existingWooId && prod.skuCode) {
      try {
        const matches = await wooRequest<WooProductPayload[]>(
          `/products?sku=${encodeURIComponent(prod.skuCode)}`
        );
        if (Array.isArray(matches) && matches[0]?.id) {
          existingWooId = matches[0].id;
        }
      } catch {
        // Proceed with creation
      }
    }

    if (existingWooId) {
      const updated = await wooRequest<WooProductPayload>(`/products/${existingWooId}`, {
        method: 'PUT',
        body: payload,
      });
      nextLinks[prod.id] = updated.id;
      updatedCount += 1;
    } else {
      const created = await wooRequest<WooProductPayload>('/products', {
        method: 'POST',
        body: payload,
      });
      nextLinks[prod.id] = created.id;
      createdCount += 1;
    }
  }

  updateWooSyncState({
    productLinks: nextLinks,
    lastSyncAt: new Date().toISOString(),
    lastSyncDirection: 'push_products',
    lastError: null,
  });

  const message = `Pushed ${createdCount} created and ${updatedCount} updated SKUs to WooCommerce (${skippedCount} skipped).`;
  appendSyncLogOnServer('WOO_PUSH_PRODUCTS', `${params.actorLabel}: ${message}`, 'success');

  return {
    ok: true,
    direction: 'push_products',
    createdCount,
    updatedCount,
    skippedCount,
    message,
    status: getWooCommerceStatus(params.originHint),
  };
}

export async function pullOrdersFromWooCommerce(
  actorLabel: string,
  originHint?: string
): Promise<WooCommerceSyncSummary> {
  const wooOrders = await wooRequest<WooOrderPayload[]>('/orders?per_page=25');
  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  for (const wcOrder of Array.isArray(wooOrders) ? wooOrders : []) {
    if (!wcOrder || typeof wcOrder.id !== 'number') {
      skippedCount += 1;
      continue;
    }
    const entry = mapWooOrderToEntry(wcOrder);
    const result = upsertWooSyncedOrderOnServer({
      wooOrderId: wcOrder.id,
      entry,
      actorLabel,
    });
    if (result.action === 'created') createdCount += 1;
    else updatedCount += 1;
  }

  updateWooSyncState({
    lastSyncAt: new Date().toISOString(),
    lastSyncDirection: 'pull_orders',
    lastError: null,
  });

  const message = `Synced ${createdCount} new and ${updatedCount} updated orders from WooCommerce.`;
  appendSyncLogOnServer('WOO_PULL_ORDERS', `${actorLabel}: ${message}`, 'success');

  return {
    ok: true,
    direction: 'pull_orders',
    createdCount,
    updatedCount,
    skippedCount,
    message,
    status: getWooCommerceStatus(originHint),
  };
}

export async function syncLocalOrderToWooCommerce(orderNumber: string): Promise<void> {
  const status = getWooCommerceStatus();
  const syncState = getWooSyncState();
  if (!status.configured || !syncState.autoSyncOrders) return;

  const entry = getOrderEntryForWooSync(orderNumber);
  if (!entry) return;

  try {
    const existingWooOrderId = syncState.orderLinks[entry.order.orderNumber];
    if (existingWooOrderId) {
      await wooRequest<WooOrderPayload>(`/orders/${existingWooOrderId}`, {
        method: 'PUT',
        body: {
          status: mapOrderStatusToWooStatus(entry.order.status),
        },
      });
      if (entry.order.trackingNumber) {
        await wooRequest(`/orders/${existingWooOrderId}/notes`, {
          method: 'POST',
          body: {
            note: `Offside Dispatch Update: ${entry.order.status} via ${entry.order.dispatchCourier || 'Courier'} (${entry.order.trackingNumber}).`,
            customer_note: entry.order.status === 'Dispatched',
          },
        });
      }
      appendSyncLogOnServer(
        'WOO_ORDER_SYNCED',
        `Updated WooCommerce Order #${existingWooOrderId} (${entry.order.orderNumber} -> ${entry.order.status}).`,
        'info'
      );
      return;
    }

    const lineItems = (entry.order.items || []).map((item: CartItem | { productId: string; title: string; price: number; size: string; color: string; quantity: number }) => {
      const linkedProductId = syncState.productLinks[item.productId];
      return {
        ...(linkedProductId ? { product_id: linkedProductId } : {}),
        name: `${item.title} (${item.size})`,
        quantity: item.quantity,
        total: String(Math.round(item.price * item.quantity * 100) / 100),
      };
    });

    const createdWooOrder = await wooRequest<WooOrderPayload>('/orders', {
      method: 'POST',
      body: {
        status: mapOrderStatusToWooStatus(entry.order.status),
        payment_method: entry.order.paymentMethod,
        payment_method_title:
          entry.order.paymentMethod === 'paynow' ? 'Paynow Zimbabwe' : 'Offside Apparell Checkout',
        set_paid: true,
        billing: {
          first_name: entry.shipping.firstName,
          last_name: entry.shipping.lastName,
          email: entry.shipping.email,
          phone: entry.shipping.phone,
          address_1: entry.shipping.address,
          address_2: entry.shipping.apartment || '',
          city: entry.shipping.city,
          postcode: entry.shipping.postalCode,
          country: entry.shipping.country,
        },
        shipping: {
          first_name: entry.shipping.firstName,
          last_name: entry.shipping.lastName,
          address_1: entry.shipping.address,
          address_2: entry.shipping.apartment || '',
          city: entry.shipping.city,
          postcode: entry.shipping.postalCode,
          country: entry.shipping.country,
        },
        line_items: lineItems,
        shipping_lines: [
          {
            method_id: entry.order.shippingMethod,
            method_title:
              entry.order.shippingMethod === 'express' ? 'DHL Express Priority' : 'Standard Courier',
            total: String(entry.order.shippingAmount),
          },
        ],
      },
    });

    if (createdWooOrder?.id) {
      updateWooSyncState({
        orderLinks: {
          ...syncState.orderLinks,
          [entry.order.orderNumber]: createdWooOrder.id,
        },
      });
      appendSyncLogOnServer(
        'WOO_ORDER_PUSHED',
        `Forwarded Order ${entry.order.orderNumber} to WooCommerce Order #${createdWooOrder.id}.`,
        'success'
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'WooCommerce order sync failed.';
    appendSyncLogOnServer(
      'WOO_ORDER_SYNC_FAILED',
      `Order ${entry.order.orderNumber} could not sync to WooCommerce: ${msg}`,
      'warning'
    );
  }
}

export function setWooAutoOrderSync(enabled: boolean, actorLabel: string, originHint?: string): WooCommerceStatus {
  updateWooSyncState({ autoSyncOrders: enabled });
  appendSyncLogOnServer(
    'WOO_SETTINGS_UPDATED',
    `${actorLabel} ${enabled ? 'enabled' : 'disabled'} automatic order forwarding to WooCommerce.`,
    'info'
  );
  return getWooCommerceStatus(originHint);
}

export async function handleWooCommerceWebhook(params: {
  rawBody?: Buffer;
  body: unknown;
  signatureHeader?: string;
  topicHeader?: string;
}): Promise<{ accepted: boolean; topic?: string; ping?: boolean }> {
  const topic = String(params.topicHeader || '').trim().toLowerCase();
  const bodyObj =
    params.body && typeof params.body === 'object' ? (params.body as Record<string, unknown>) : {};

  // WooCommerce sends an initial form-encoded webhook_id=... ping without a topic when saving a webhook
  if (!topic && typeof bodyObj.webhook_id !== 'undefined' && !params.signatureHeader) {
    return { accepted: true, ping: true };
  }

  const webhookSecret = getEffectiveWooCredentialsConfig().webhookSecret;
  if (!webhookSecret) {
    throw new HttpError(
      503,
      'WooCommerce webhook secret is not configured on the server to verify incoming webhooks.'
    );
  }

  const providedSig = String(params.signatureHeader || '').trim();
  if (!providedSig || !params.rawBody) {
    throw new HttpError(401, 'Missing WooCommerce webhook signature header.');
  }

  const expectedSig = crypto
    .createHmac('sha256', webhookSecret)
    .update(params.rawBody)
    .digest('base64');

  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  const providedBuf = Buffer.from(providedSig, 'utf8');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    appendSyncLogOnServer(
      'WOO_WEBHOOK_REJECTED',
      `Rejected WooCommerce webhook (${topic || 'unknown'}) due to invalid signature.`,
      'warning'
    );
    throw new HttpError(403, 'Invalid WooCommerce webhook signature.');
  }

  if (topic === 'product.created' || topic === 'product.updated') {
    const wcProd = bodyObj as unknown as WooProductPayload;
    if (typeof wcProd.id === 'number') {
      const mapped = mapWooProductToStoreProduct(wcProd);
      upsertWooSyncedProductOnServer({
        wooProductId: wcProd.id,
        productData: mapped,
        actorLabel: 'WooCommerce Webhook',
      });
    }
  } else if (topic === 'product.deleted') {
    const wcId = Number(bodyObj.id);
    if (Number.isFinite(wcId) && wcId > 0) {
      removeWooSyncedProductOnServer(wcId, 'WooCommerce Webhook');
    }
  } else if (topic === 'order.created' || topic === 'order.updated') {
    const wcOrder = bodyObj as unknown as WooOrderPayload;
    if (typeof wcOrder.id === 'number') {
      const entry = mapWooOrderToEntry(wcOrder);
      upsertWooSyncedOrderOnServer({
        wooOrderId: wcOrder.id,
        entry,
        actorLabel: 'WooCommerce Webhook',
      });
    }
  }

  updateWooSyncState({
    lastSyncAt: new Date().toISOString(),
    lastSyncDirection: 'webhook',
    lastError: null,
  });

  return { accepted: true, topic: topic || 'unknown' };
}
