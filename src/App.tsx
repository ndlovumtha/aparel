import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { auth, ADMIN_BOOTSTRAP_EMAIL } from './lib/firebase';
import {
  GarmentSize,
  OrderStatus,
  Product,
  CartItem,
  StoreCommerceConfig,
  StockAlarm,
  StockAlarmType,
  SyncLogEntry,
  CheckoutCustomerInfo,
  ConfirmedOrder,
  SessionAccount,
  CustomerOrderRecord,
  StorefrontCategory,
  normalizeProductCategory,
} from './types/store';
import {
  DEFAULT_COMMERCE_CONFIG,
  INITIAL_COMMERCE_LOGS,
  getLocalCommerceConfig,
  saveLocalCommerceConfig,
  appendCommerceLog,
} from './services/ecommerce';
import {
  checkIsUserAdmin,
  subscribeToProducts,
  seedDatabaseIfEmptyAsAdmin,
  createProductInFirestore,
  updateProductStockInFirestore,
  updateProductVariantsAndStockInFirestore,
  batchRestockLowItemsInFirestore,
  applyFlashPriceSyncInFirestore,
  deleteProductInFirestore,
  subscribeToStockAlarms,
  sendStockAlarmInFirestore,
  acknowledgeStockAlarmInFirestore,
  deleteStockAlarmInFirestore,
  subscribeToAllOrdersForAdmin,
  dispatchOrderFromAdminInFirestore,
  subscribeToCommerceConfig,
  saveCommerceConfigInFirestore,
  subscribeToSyncLogs,
  appendSyncLogInFirestore,
  createOrderInFirestore,
  syncServerCatalogToFirestoreAsAdmin,
  removeLegacySampleProductsFromFirestoreAsAdmin,
} from './services/firestore';
import {
  PublicStoreOverlay,
  acknowledgeAlarmOnServerApi,
  appendSyncLogOnServerApi,
  createOrderOnServerApi,
  createProductOnServerApi,
  deleteAlarmOnServerApi,
  deleteProductOnServerApi,
  dispatchOrderOnServerApi,
  fetchOperationsSnapshot,
  fetchPublicStoreOverlay,
  logoutSession,
  runCommerceAuditOnServerApi,
  saveCommerceConfigOnServerApi,
  sendStockAlarmOnServerApi,
  updateProductVariantsOnServerApi,
} from './services/authApi';
import { getProductFloor, getProductSizeStock, getTotalFromStockMap } from './utils/inventory';
import { hasAnyOpsPermission, hasOpsPermission } from './utils/permissions';
import { INITIAL_PRODUCTS } from './data/products';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { ProductGrid } from './components/ProductGrid';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawer } from './components/CartDrawer';
import { CustomCheckoutModal } from './components/CustomCheckoutModal';
import { AuthModal } from './components/AuthModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import { AthleteFitGuideModal } from './components/AthleteFitGuideModal';
import { OrderTrackerModal } from './components/OrderTrackerModal';
import { CustomerProfileOrdersModal } from './components/CustomerProfileOrdersModal';
import { AboutPage } from './components/AboutPage';
import { WhatsAppLiveChat } from './components/WhatsAppLiveChat';
import { Footer } from './components/Footer';
import { Zap } from 'lucide-react';

const CART_STORAGE_KEY = 'offside_apparel_cart';

export default function App() {
  const [baseProducts, setBaseProducts] = useState<Product[]>([]);
  const [storeOverlay, setStoreOverlay] = useState<PublicStoreOverlay>({
    createdProducts: [],
    productPatches: {},
    deletedProductIds: [],
  });

  const [commerceConfig, setCommerceConfig] = useState<StoreCommerceConfig>(() =>
    getLocalCommerceConfig()
  );
  const [serverCommerceConfig, setServerCommerceConfig] = useState<StoreCommerceConfig | null>(null);
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>(INITIAL_COMMERCE_LOGS);
  const [serverSyncLogs, setServerSyncLogs] = useState<SyncLogEntry[]>([]);
  const [firestoreAdminOrders, setFirestoreAdminOrders] = useState<CustomerOrderRecord[]>([]);
  const [serverAdminOrders, setServerAdminOrders] = useState<CustomerOrderRecord[]>([]);
  const [firestoreAlarms, setFirestoreAlarms] = useState<StockAlarm[]>([]);
  const [serverAlarms, setServerAlarms] = useState<StockAlarm[]>([]);

  // Firebase Auth & Custom Session Auth (token held strictly in React memory)
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState<boolean>(false);
  const [sessionAccount, setSessionAccount] = useState<SessionAccount | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);

  const isCustomOpsUser = Boolean(
    sessionAccount && hasAnyOpsPermission(sessionAccount, false)
  );
  const canAccessOperations = isFirebaseAdmin || isCustomOpsUser;
  const canPersistTrackingDispatch = hasOpsPermission(
    sessionAccount,
    isFirebaseAdmin,
    'execute_order_dispatch'
  );

  // Cart State
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Navigation & Category Filter State
  const [activeView, setActiveView] = useState<'store' | 'about'>('store');
  const [selectedCategory, setSelectedCategory] = useState<'All' | StorefrontCategory>('All');
  const [isWhatsAppOpen, setIsWhatsAppOpen] = useState(false);
  const [whatsAppTopic, setWhatsAppTopic] = useState<string>('Offside Apparell');

  // Modals & Drawers
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isFitGuideOpen, setIsFitGuideOpen] = useState(false);
  const [isOrderTrackerOpen, setIsOrderTrackerOpen] = useState(false);
  const [isOrderHistoryOpen, setIsOrderHistoryOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup'>('login');
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [trackingOrderNumber, setTrackingOrderNumber] = useState('OF-849102');
  const [catalogSearchQuery, setCatalogSearchQuery] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Merge Firestore/initial catalog with persistent server overlay and enforce 4 categories
  const products = useMemo<Product[]>(() => {
    const deletedSet = new Set(storeOverlay.deletedProductIds);
    const mergedBase = baseProducts
      .filter((p) => !deletedSet.has(p.id))
      .map((p) => {
        const patch = storeOverlay.productPatches[p.id];
        const combined = patch ? { ...p, ...patch } : p;
        const sizes = combined.sizes;
        const stockBySize = combined.stockBySize;
        const totalQty = stockBySize
          ? getTotalFromStockMap(sizes, stockBySize)
          : combined.inventoryQuantity;
        return {
          ...combined,
          category: normalizeProductCategory(combined.category),
          sizes,
          stockBySize,
          inventoryQuantity: totalQty,
          inStock: totalQty > 0,
        };
      });

    const createdVisible = storeOverlay.createdProducts
      .filter((p) => !deletedSet.has(p.id))
      .map((p) => ({
        ...p,
        category: normalizeProductCategory(p.category),
      }));
    const seenIds = new Set<string>();
    const combined: Product[] = [];
    for (const p of [...createdVisible, ...mergedBase]) {
      if (!p.id || seenIds.has(p.id)) continue;
      seenIds.add(p.id);
      combined.push(p);
    }
    return combined;
  }, [baseProducts, storeOverlay]);

  const combinedOrders = useMemo<CustomerOrderRecord[]>(() => {
    const map = new Map<string, CustomerOrderRecord>();
    for (const o of firestoreAdminOrders) map.set(o.orderNumber, { ...o, source: 'firestore' });
    for (const o of serverAdminOrders) map.set(o.orderNumber, { ...o, source: 'server' });
    return Array.from(map.values()).sort((a, b) => b.createdAtMillis - a.createdAtMillis);
  }, [firestoreAdminOrders, serverAdminOrders]);

  const combinedAlarms = useMemo<StockAlarm[]>(() => {
    const map = new Map<string, StockAlarm>();
    for (const a of firestoreAlarms) map.set(a.id, a);
    for (const a of serverAlarms) map.set(a.id, a);
    return Array.from(map.values()).sort((a, b) => b.createdAtMillis - a.createdAtMillis);
  }, [firestoreAlarms, serverAlarms]);

  const activeCommerceConfig =
    serverCommerceConfig || storeOverlay.commerceConfig || commerceConfig;
  const activeSyncLogs = useMemo(() => {
    const list = [...serverSyncLogs, ...syncLogs];
    return list.length > 0 ? list.slice(0, 40) : INITIAL_COMMERCE_LOGS;
  }, [serverSyncLogs, syncLogs]);

  // Persist cart to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch (e) {
      console.warn('Failed to save cart', e);
    }
  }, [cart]);

  // Fetch public catalog overlay from Express server (with direct WooCommerce Store API fallback for static deploys)
  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const loadDirectWooFallback = async () => {
      try {
        const resp = await fetch('https://store.offsideapparell.com/wp-json/wc/store/v1/products?per_page=100');
        if (!resp.ok) return;
        const list = (await resp.json()) as Array<{
          id?: number;
          name?: string;
          slug?: string;
          sku?: string;
          description?: string;
          short_description?: string;
          is_in_stock?: boolean;
          prices?: { price?: string; regular_price?: string; currency_minor_unit?: number };
          categories?: { name?: string }[];
          images?: { src?: string }[];
        }>;
        if (!Array.isArray(list) || cancelled) return;
        const mapped: Product[] = list
          .filter((w) => typeof w?.id === 'number' && w.name)
          .map((w) => {
            const minor = w.prices?.currency_minor_unit ?? 2;
            const div = Math.pow(10, minor);
            const price = Math.max(1, Math.round((Number(w.prices?.price || 0) / div) * 100) / 100);
            const cat = normalizeProductCategory(
              [...(w.categories || []).map((c) => c.name || ''), w.name || ''].join(' ')
            );
            const cleanDesc = (w.description || w.short_description || '')
              .replace(/<[^>]*>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            return {
              id: `offside-woo-${w.id}`,
              skuCode: (w.sku || `WC-${w.id}`).slice(0, 48),
              title: String(w.name).slice(0, 120),
              handle: w.slug || `woo-${w.id}`,
              tagline: `${cat} Collection`,
              description:
                cleanDesc || `Official ${cat} apparel crafted for quality, identity, and everyday wear.`,
              price,
              currency: 'USD',
              category: cat,
              sizingType: 'apparel_alpha',
              discipline: 'All',
              image:
                w.images?.[0]?.src ||
                '/src/assets/images/product_stealth_jersey_1793037645515.jpg',
              detailImage: w.images?.[1]?.src,
              sizes: ['S', 'M', 'L', 'XL'],
              colors: [{ name: 'Pitch Carbon', hex: '#0F1115' }],
              inStock: w.is_in_stock !== false,
              inventoryQuantity: w.is_in_stock === false ? 0 : 24,
              stockBySize: { S: 6, M: 6, L: 6, XL: 6 },
              stockFloor: 8,
              stockCeiling: 80,
              weightGsm: 145,
              fabricSpecs: {
                composition: 'Performance Technical Knit',
                treatment: 'Moisture-Wicking Finish',
                seamType: 'Reinforced Twin-Needle Seam',
                breathabilityRating: 'Breathable Weave',
              },
              athleteFitNotes: 'Standard tailored sizing.',
              featured: false,
            };
          });
        if (!cancelled && mapped.length > 0) {
          setStoreOverlay((prev) => ({
            ...prev,
            createdProducts: mapped,
            wooLinkedProductIds: mapped.map((p) => p.id),
            wooConfigured: true,
            wooStoreHost: 'store.offsideapparell.com',
          }));
        }
      } catch {
        // Ignore fallback failure
      }
    };

    fetchPublicStoreOverlay()
      .then((overlay) => {
        if (cancelled) return;
        setStoreOverlay(overlay);
        if (
          overlay.wooConfigured &&
          (!overlay.wooLinkedProductIds || overlay.wooLinkedProductIds.length === 0)
        ) {
          retryTimer = setTimeout(() => {
            fetchPublicStoreOverlay()
              .then((fresh) => {
                if (cancelled) return;
                setStoreOverlay(fresh);
                if (!fresh.wooLinkedProductIds || fresh.wooLinkedProductIds.length === 0) {
                  void loadDirectWooFallback();
                }
              })
              .catch(() => {
                void loadDirectWooFallback();
              });
          }, 3500);
        }
      })
      .catch((err) => {
        console.warn('Could not load store overlay, falling back to public WooCommerce Store API:', err);
        void loadDirectWooFallback();
      });
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);

  // Detect Paynow Web returnUrl redirect (?paynow_ref=PN-...)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get('paynow_ref');
      if (ref && /^PN-[A-Za-z0-9_-]{4,64}$/.test(ref)) {
        params.delete('paynow_ref');
        const nextQs = params.toString();
        const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
        setToastMessage(`Returned from Paynow checkout (${ref}). Return to your open checkout tab or check Order History.`);
        setTimeout(() => setToastMessage(null), 6000);
      }
    } catch {
      // Ignore invalid URLSearchParams
    }
  }, []);

  // Refresh server operations snapshot for Superuser / Staff
  const refreshServerOperations = useCallback(async (token: string) => {
    try {
      const snap = await fetchOperationsSnapshot(token);
      setServerAdminOrders(snap.orders || []);
      setServerAlarms(snap.stockAlarms || []);
      if (snap.commerceConfig) setServerCommerceConfig(snap.commerceConfig);
      setServerSyncLogs(snap.syncLogs || []);
    } catch (err) {
      console.warn('Operations snapshot refresh failed:', err);
    }
  }, []);

  useEffect(() => {
    if (!isCustomOpsUser || !authToken) {
      setServerAdminOrders([]);
      setServerAlarms([]);
      setServerCommerceConfig(null);
      setServerSyncLogs([]);
      return;
    }
    refreshServerOperations(authToken);
  }, [isCustomOpsUser, authToken, refreshServerOperations]);

  // Listen to Firebase Auth state and seed Firestore if Admin signs in
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        try {
          const isAdmin = await checkIsUserAdmin(user);
          setIsFirebaseAdmin(isAdmin);
          if (isAdmin) {
            await seedDatabaseIfEmptyAsAdmin();
            await removeLegacySampleProductsFromFirestoreAsAdmin();
          }
        } catch (err) {
          console.error('Admin verification check error:', err);
          setIsFirebaseAdmin(false);
        }
      } else {
        setIsFirebaseAdmin(false);
      }
    });
    return () => unsubAuth();
  }, []);

  // Subscribe to public Storefront Products collection in Firestore
  useEffect(() => {
    const unsubProducts = subscribeToProducts((dbProducts) => {
      setBaseProducts(dbProducts);
    });
    return () => {
      unsubProducts();
    };
  }, []);

  // Subscribe to Firestore Admin-only streams when Firebase Admin is signed in
  useEffect(() => {
    if (!isFirebaseAdmin) {
      setCommerceConfig(getLocalCommerceConfig());
      setSyncLogs(INITIAL_COMMERCE_LOGS);
      setFirestoreAdminOrders([]);
      setFirestoreAlarms([]);
      return;
    }

    const unsubCommerce = subscribeToCommerceConfig((cfg) => {
      setCommerceConfig(cfg);
      saveLocalCommerceConfig(cfg);
    });
    const unsubLogs = subscribeToSyncLogs((logs) => {
      if (logs.length > 0) setSyncLogs(logs);
    });
    const unsubAlarms = subscribeToStockAlarms((alarms) => {
      setFirestoreAlarms(alarms);
    });
    const unsubOrders = subscribeToAllOrdersForAdmin((ordersList) => {
      setFirestoreAdminOrders(ordersList);
    });

    return () => {
      unsubCommerce();
      unsubLogs();
      unsubAlarms();
      unsubOrders();
    };
  }, [isFirebaseAdmin]);

  // Keep Firestore products synchronized with any server/WooCommerce products when Admin is active
  const hasSyncedCatalogRef = React.useRef(false);
  useEffect(() => {
    if (!isFirebaseAdmin) {
      hasSyncedCatalogRef.current = false;
      return;
    }
    if (hasSyncedCatalogRef.current || storeOverlay.createdProducts.length === 0) return;
    hasSyncedCatalogRef.current = true;
    void syncServerCatalogToFirestoreAsAdmin(storeOverlay.createdProducts).catch(() => {
      hasSyncedCatalogRef.current = false;
    });
  }, [isFirebaseAdmin, storeOverlay.createdProducts]);

  // Toast notification helper
  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  const handleOpenLogin = (mode: 'login' | 'signup' = 'login') => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };

  const handleCustomAuthSuccess = (user: SessionAccount, token: string) => {
    setSessionAccount(user);
    setAuthToken(token);
    setIsAuthModalOpen(false);
    if (user.role === 'superuser' || user.role === 'staff') {
      if (hasAnyOpsPermission(user, isFirebaseAdmin)) {
        setIsAdminPanelOpen(true);
        showToast(
          `Signed in as ${user.role.toUpperCase()} (@${user.username}) · ${
            user.rightsProfileName || 'Operations'
          }`
        );
      } else {
        showToast(`Signed in as @${user.username} — No operational rights assigned yet.`);
      }
    } else {
      showToast(`Welcome, ${user.fullName} (@${user.username})`);
    }
  };

  const handleLogoutAll = async () => {
    if (authToken) {
      try {
        await logoutSession(authToken);
      } catch {
        // Ignore network errors on logout
      }
    }
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
    } catch (err) {
      console.error('Sign out error:', err);
    }
    setAuthToken(null);
    setSessionAccount(null);
    setIsFirebaseAdmin(false);
    setIsAdminPanelOpen(false);
    showToast('Signed out of account');
  };

  // Add item to cart
  const handleAddToCart = (product: Product, size: string, color: string, quantity: number) => {
    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (item) => item.productId === product.id && item.size === size && item.color === color
      );
      if (existingIdx > -1) {
        const next = [...prev];
        next[existingIdx].quantity += quantity;
        return next;
      } else {
        const newItem: CartItem = {
          id: `cart-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          productId: product.id,
          title: product.title,
          price: product.price,
          size,
          color,
          quantity,
          image: product.image,
        };
        return [...prev, newItem];
      }
    });

    showToast(`Added ${quantity}x ${product.title} (Size ${size}) to Bag`);
  };

  const handleQuickAdd = (product: Product) => {
    const firstAvailableSize =
      product.sizes.find((sz) => getProductSizeStock(product, sz) > 0) || product.sizes[0] || 'M';
    if (getProductSizeStock(product, firstAvailableSize) <= 0) {
      setSelectedProduct(product);
      return;
    }
    handleAddToCart(product, firstAvailableSize, product.colors[0]?.name || 'Pitch Carbon', 1);
    setIsCartOpen(true);
  };

  const handleUpdateQuantity = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id === id) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const handleRemoveItem = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  // Operations Actions (Server API for Superuser/Staff + Firestore when Google Admin active)
  const handleBatchRestock = async (incrementAmount: number = 20) => {
    let count = 0;
    if (isCustomOpsUser && authToken) {
      const belowFloor = products.filter((p) => p.inventoryQuantity <= getProductFloor(p));
      for (const p of belowFloor) {
        const nextMap: Partial<Record<GarmentSize, number>> = { ...(p.stockBySize || {}) };
        const perSize = Math.max(1, Math.floor(incrementAmount / p.sizes.length));
        let extra = incrementAmount % p.sizes.length;
        for (const sz of p.sizes) {
          const add = perSize + (extra > 0 ? 1 : 0);
          if (extra > 0) extra -= 1;
          nextMap[sz] = Math.min(100000, (nextMap[sz] ?? 0) + add);
        }
        const res = await updateProductVariantsOnServerApi(authToken, p.id, p, {
          stockBySize: nextMap,
        });
        setStoreOverlay(res.overlay);
        count += 1;
      }
      await refreshServerOperations(authToken);
    }
    if (isFirebaseAdmin) {
      const fsCount = await batchRestockLowItemsInFirestore(products, incrementAmount);
      count = Math.max(count, fsCount);
    }
    showToast(
      count > 0
        ? `Batch restocked ${count} below-floor SKUs (+${incrementAmount} units)`
        : 'All SKUs are above stock floor thresholds'
    );
  };

  const handleCreateProduct = async (
    newProductData: Omit<Product, 'id' | 'skuCode' | 'handle'>
  ) => {
    if (isCustomOpsUser && authToken) {
      const res = await createProductOnServerApi(authToken, newProductData);
      setStoreOverlay(res.overlay);
      await refreshServerOperations(authToken);
    }
    if (isFirebaseAdmin) {
      await createProductInFirestore(newProductData);
    }
    showToast(`Created & published "${newProductData.title}"`);
  };

  const handleUpdateProductVariantsAndStock = async (
    product: Product,
    updates: {
      category?: Product['category'];
      sizingType?: Product['sizingType'];
      sizes?: GarmentSize[];
      colors?: { name: string; hex: string }[];
      stockBySize?: Partial<Record<GarmentSize, number>>;
      stockFloor?: number;
      stockCeiling?: number;
      image?: string;
      detailImage?: string;
    }
  ) => {
    if (isCustomOpsUser && authToken) {
      const res = await updateProductVariantsOnServerApi(authToken, product.id, product, updates);
      setStoreOverlay(res.overlay);
      await refreshServerOperations(authToken);
    }
    if (isFirebaseAdmin && !product.id.startsWith('offside-srv-')) {
      await updateProductVariantsAndStockInFirestore(product, updates);
    }
    showToast(`Saved variants & per-size stock for "${product.title}"`);
  };

  const handleSendStockAlarm = async (params: {
    productId: string;
    productTitle: string;
    alarmType: StockAlarmType;
    triggerScope: 'total' | 'size';
    size?: GarmentSize;
    currentQuantity: number;
    threshold: number;
    recipientEmail: string;
    message: string;
  }) => {
    if (isCustomOpsUser && authToken) {
      await sendStockAlarmOnServerApi(authToken, params);
      await refreshServerOperations(authToken);
    }
    if (isFirebaseAdmin) {
      await sendStockAlarmInFirestore(params);
    }
    showToast(`Stock alarm dispatched to ${params.recipientEmail}`);
  };

  const handleAcknowledgeAlarm = async (alarmId: string) => {
    if (isCustomOpsUser && authToken) {
      await acknowledgeAlarmOnServerApi(authToken, alarmId);
      await refreshServerOperations(authToken);
    }
    if (isFirebaseAdmin) {
      await acknowledgeStockAlarmInFirestore(alarmId);
    }
    showToast('Stock alarm acknowledged');
  };

  const handleDeleteAlarm = async (alarmId: string) => {
    if (isCustomOpsUser && authToken) {
      await deleteAlarmOnServerApi(authToken, alarmId);
      await refreshServerOperations(authToken);
    }
    if (isFirebaseAdmin) {
      await deleteStockAlarmInFirestore(alarmId);
    }
    showToast('Stock alarm dismissed');
  };

  const handleDispatchOrder = async (params: {
    order: CustomerOrderRecord;
    nextStatus: OrderStatus;
    courier: string;
    trackingNumber: string;
    dispatchNotes?: string;
    deductStock: boolean;
  }) => {
    if (params.order.source === 'server' || (isCustomOpsUser && authToken)) {
      if (authToken && params.order.source === 'server') {
        await dispatchOrderOnServerApi(authToken, {
          orderNumber: params.order.orderNumber,
          nextStatus: params.nextStatus,
          courier: params.courier,
          trackingNumber: params.trackingNumber,
          dispatchNotes: params.dispatchNotes,
          deductStock: params.deductStock,
          products,
        });
        await refreshServerOperations(authToken);
      }
    }
    if (isFirebaseAdmin && params.order.source !== 'server') {
      await dispatchOrderFromAdminInFirestore({
        ...params,
        products,
      });
    }
    showToast(`Order #${params.order.orderNumber} updated to "${params.nextStatus}"`);
  };

  const handleDeleteProduct = async (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (isCustomOpsUser && authToken) {
      const res = await deleteProductOnServerApi(authToken, productId);
      setStoreOverlay(res.overlay);
      await refreshServerOperations(authToken);
    }
    if (isFirebaseAdmin && !productId.startsWith('offside-srv-')) {
      await deleteProductInFirestore(productId, prod?.title);
    }
    showToast('Product removed from catalog');
  };

  const handleRunCatalogAudit = async (): Promise<{
    auditedCount: number;
    alertsTriggered: number;
    message: string;
  }> => {
    try {
      if (isCustomOpsUser && authToken) {
        const res = await runCommerceAuditOnServerApi(authToken, products);
        if (res.overlay) setStoreOverlay(res.overlay);
        if (res.commerceConfig) {
          setServerCommerceConfig(res.commerceConfig);
          setCommerceConfig(res.commerceConfig);
          saveLocalCommerceConfig(res.commerceConfig);
        }
        await refreshServerOperations(authToken);
        showToast(res.message);
        return {
          auditedCount: res.auditedCount,
          alertsTriggered: res.alertsTriggered,
          message: res.message,
        };
      }

      const belowFloor = products.filter((p) => p.inventoryQuantity <= getProductFloor(p));
      const updatedCfg: StoreCommerceConfig = {
        ...activeCommerceConfig,
        syncStatus: 'synced',
        lastAuditAt: new Date().toISOString(),
        itemsCount: products.length,
      };
      saveLocalCommerceConfig(updatedCfg);
      setCommerceConfig(updatedCfg);

      if (isFirebaseAdmin) {
        await saveCommerceConfigInFirestore(updatedCfg);
        await appendSyncLogInFirestore({
          event: 'INTERNAL_CATALOG_AUDIT',
          details: `Audited ${products.length} internal catalog SKUs (${belowFloor.length} floor/stockout alerts detected).`,
          status: belowFloor.length > 0 ? 'warning' : 'success',
        });
      }

      const msg = `Catalog audit complete: ${products.length} SKUs verified, ${belowFloor.length} low-stock alerts.`;
      appendCommerceLog({
        event: 'INTERNAL_CATALOG_AUDIT',
        details: msg,
        status: belowFloor.length > 0 ? 'warning' : 'success',
      });
      showToast(msg);
      return {
        auditedCount: products.length,
        alertsTriggered: belowFloor.length,
        message: msg,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Internal catalog audit failed.';
      console.error(e);
      showToast(msg);
      return { auditedCount: products.length, alertsTriggered: 0, message: msg };
    }
  };

  const handleApplyInternalPromo = async (
    type: 'stock_adjust' | 'flash_discount',
    productId?: string
  ) => {
    const target = products.find((p) => p.id === productId) || products[0];
    if (!target) return;

    if (type === 'stock_adjust') {
      const nextQty = Math.max(0, target.inventoryQuantity - 1);
      if (isCustomOpsUser && authToken) {
        const firstSz = target.sizes[0] || 'M';
        const nextMap = { ...(target.stockBySize || {}) };
        nextMap[firstSz] = Math.max(0, (nextMap[firstSz] ?? 1) - 1);
        const res = await updateProductVariantsOnServerApi(authToken, target.id, target, {
          stockBySize: nextMap,
        });
        setStoreOverlay(res.overlay);
        await appendSyncLogOnServerApi(
          authToken,
          'INTERNAL_STOCK_ADJUSTMENT',
          `Allocated 1 unit of ${target.title} (Size ${firstSz}) via internal commerce engine.`,
          'info'
        );
        await refreshServerOperations(authToken);
      }
      if (isFirebaseAdmin && !target.id.startsWith('offside-srv-')) {
        await updateProductStockInFirestore(target.id, nextQty, target);
        await appendSyncLogInFirestore({
          event: 'INTERNAL_STOCK_ADJUSTMENT',
          details: `Allocated 1 unit of ${target.title} (${nextQty} remaining).`,
          status: 'info',
        });
      }
      showToast(`Allocated 1 unit of ${target.title}`);
    } else if (type === 'flash_discount') {
      const newPrice = Math.max(1, Math.round(target.price * 0.95));
      if (isCustomOpsUser && authToken) {
        const res = await updateProductVariantsOnServerApi(authToken, target.id, target, {
          price: newPrice,
          compareAtPrice: target.price,
        });
        setStoreOverlay(res.overlay);
        await appendSyncLogOnServerApi(
          authToken,
          'INTERNAL_FLASH_DISCOUNT',
          `5% promotional markdown applied to ${target.title} ($${newPrice}).`,
          'success'
        );
        await refreshServerOperations(authToken);
      }
      if (isFirebaseAdmin && !target.id.startsWith('offside-srv-')) {
        await applyFlashPriceSyncInFirestore(target.id, target.price);
      }
      showToast(`Applied 5% markdown to ${target.title} ($${newPrice})`);
    }
  };

  // Process custom checkout (Server API for username/password accounts, Firestore for Google accounts)
  const handleProcessOrder = async (customer: CheckoutCustomerInfo): Promise<ConfirmedOrder> => {
    if (sessionAccount && authToken) {
      const res = await createOrderOnServerApi(authToken, {
        items: cart,
        customer: { ...customer, discountCode: '', discountPercentage: 0 },
        discountPercentage: 0,
        currentProducts: products,
      });
      setStoreOverlay(res.overlay);
      if (isCustomOpsUser) {
        await refreshServerOperations(authToken);
      }
      return res.order;
    }
    return await createOrderInFirestore(
      cart,
      { ...customer, discountCode: '', discountPercentage: 0 },
      0,
      products,
      activeCommerceConfig
    );
  };

  const totalCartItems = cart.reduce((acc, i) => acc + i.quantity, 0);

  const scrollToCollection = () => {
    setTimeout(() => {
      const el = document.getElementById('collection');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }, 40);
  };

  const handleSelectStorefrontCategory = (category: 'All' | StorefrontCategory) => {
    setSelectedCategory(category);
    setActiveView('store');
    scrollToCollection();
  };

  const handleOpenAbout = () => {
    setActiveView('about');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoHome = () => {
    setSelectedCategory('All');
    setActiveView('store');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenWhatsAppWithTopic = (topic: string) => {
    setWhatsAppTopic(topic);
    setIsWhatsAppOpen(true);
  };

  return (
    <div className="min-h-screen bg-white text-[#0B1B3B] flex flex-col font-sans selection:bg-[#D62328] selection:text-white">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed bottom-6 left-6 z-50 bg-[#0B1B3B] border border-[#D62328] rounded-xl text-white px-4 py-3 shadow-2xl flex items-center gap-3 text-xs font-mono animate-in fade-in slide-in-from-bottom-3 duration-200">
          <Zap className="w-4 h-4 text-[#FF6B6E] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Navigation */}
      <Navbar
        cartCount={totalCartItems}
        activeView={activeView}
        selectedCategory={selectedCategory}
        onSelectCategory={handleSelectStorefrontCategory}
        onSelectAbout={handleOpenAbout}
        onGoHome={handleGoHome}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenLogin={handleOpenLogin}
        onOpenOperations={() => {
          if (canAccessOperations) setIsAdminPanelOpen(true);
        }}
        onLogoutAll={handleLogoutAll}
        onOpenOrderHistory={() => setIsOrderHistoryOpen(true)}
        canAccessOperations={canAccessOperations}
        sessionAccount={sessionAccount}
        currentUser={currentUser}
        searchQuery={catalogSearchQuery}
        onSearchChange={(q) => {
          setCatalogSearchQuery(q);
          if (q.trim() && activeView !== 'store') {
            setActiveView('store');
          }
        }}
        onSearchSubmit={() => {
          setActiveView('store');
          scrollToCollection();
        }}
      />

      {/* Main Content */}
      <main className="flex-1">
        {activeView === 'about' ? (
          <AboutPage
            onSelectCategory={(cat) => handleSelectStorefrontCategory(cat)}
            onBackToStore={handleGoHome}
            onOpenWhatsAppChat={handleOpenWhatsAppWithTopic}
          />
        ) : (
          <>
            <Hero
              onExploreClick={scrollToCollection}
              onOpenAbout={handleOpenAbout}
              products={products}
              onSelectProduct={(product) => setSelectedProduct(product)}
              onQuickAdd={handleQuickAdd}
            />

            <ProductGrid
              products={products}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              onSelectProduct={(product) => setSelectedProduct(product)}
              onQuickAdd={handleQuickAdd}
              searchQuery={catalogSearchQuery}
              onClearSearch={() => setCatalogSearchQuery('')}
            />

            <section id="disciplines" className="bg-white py-16 px-6 border-b border-slate-200">
              <div className="max-w-7xl mx-auto">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
                  <div>
                    <span className="text-xs uppercase tracking-widest text-[#D62328] font-bold block mb-1.5">
                      Our Four Brand Divisions
                    </span>
                    <h3 className="text-2xl sm:text-3xl font-extrabold uppercase text-[#0B1B3B] tracking-tight">
                      Apparel Tailored to Every Audience
                    </h3>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 max-w-md">
                    Each brand carries its own identity, audience, and commercial proposition—from matchday kits to industrial PPE, university lifestyle, and corporate uniforms.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  <button
                    type="button"
                    onClick={() => handleSelectStorefrontCategory('Offside Sportswear')}
                    className="p-5 bg-[#F6F8FC] hover:bg-slate-100 border border-slate-200 rounded-xl text-left transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-mono font-bold text-[#D62328] uppercase block mb-1">
                      01. Sportswear &amp; Teamwear
                    </span>
                    <h4 className="text-base font-bold text-[#0B1B3B] uppercase mb-2">
                      Offside Sportswear
                    </h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Customised sportswear, teamwear, and supporter merchandise built for clubs, academies, schools, teams, and supporters.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectStorefrontCategory('Offside Industrial')}
                    className="p-5 bg-[#F6F8FC] hover:bg-slate-100 border border-slate-200 rounded-xl text-left transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-mono font-bold text-[#D62328] uppercase block mb-1">
                      02. Workwear &amp; PPE
                    </span>
                    <h4 className="text-base font-bold text-[#0B1B3B] uppercase mb-2">
                      Offside Industrial
                    </h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Industrial workwear and protective clothing engineered for mining, construction, manufacturing, logistics, and security.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectStorefrontCategory('Makokoba University')}
                    className="p-5 bg-[#F6F8FC] hover:bg-slate-100 border border-slate-200 rounded-xl text-left transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-mono font-bold text-[#D62328] uppercase block mb-1">
                      03. Campus &amp; Lifestyle
                    </span>
                    <h4 className="text-base font-bold text-[#0B1B3B] uppercase mb-2">
                      Makokoba University
                    </h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Institutional identity transformed into contemporary campus merchandise for students, alumni, staff, and supporters.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectStorefrontCategory('Sabeth Corporate Wear')}
                    className="p-5 bg-[#F6F8FC] hover:bg-slate-100 border border-slate-200 rounded-xl text-left transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-mono font-bold text-[#D62328] uppercase block mb-1">
                      04. Corporate Uniforms
                    </span>
                    <h4 className="text-base font-bold text-[#0B1B3B] uppercase mb-2">
                      Sabeth Corporate Wear
                    </h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Customised corporate clothing and uniform solutions crafted for SMEs, corporates, financial institutions, and hospitality.
                    </p>
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Modals & Slide-Overs */}
      <ProductDetailModal
        product={
          selectedProduct
            ? products.find((p) => p.id === selectedProduct.id) || selectedProduct
            : null
        }
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onOpenFitGuide={() => {
          setSelectedProduct(null);
          setIsFitGuideOpen(true);
        }}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cart}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onCheckout={() => {
          setIsCartOpen(false);
          setIsCheckoutOpen(true);
        }}
        freeShippingThreshold={activeCommerceConfig.freeShippingThreshold}
      />

      <CustomCheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        items={cart}
        discountCode=""
        discountPercentage={0}
        currentUser={currentUser}
        sessionAccount={sessionAccount}
        authToken={authToken}
        onOpenLoginModal={(mode = 'login') => handleOpenLogin(mode)}
        onProcessOrder={handleProcessOrder}
        onOrderSuccess={() => {
          setCart([]);
        }}
        onTrackOrder={(orderNum) => {
          setTrackingOrderNumber(orderNum);
          setIsOrderTrackerOpen(true);
        }}
        commerceConfig={activeCommerceConfig}
        currentProducts={products}
      />

      <AthleteFitGuideModal
        isOpen={isFitGuideOpen}
        onClose={() => setIsFitGuideOpen(false)}
      />

      <OrderTrackerModal
        isOpen={isOrderTrackerOpen}
        onClose={() => setIsOrderTrackerOpen(false)}
        initialOrderNumber={trackingOrderNumber}
        currentUser={currentUser}
        sessionAccount={sessionAccount}
        authToken={authToken}
        isAdmin={canPersistTrackingDispatch}
      />

      {/* Unified Login / Customer Sign Up / First-Run Superuser Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        initialMode={authModalMode}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthSuccess={handleCustomAuthSuccess}
        onGoogleLoginSuccess={(user) => {
          showToast(`Signed in with Google (${user.email})`);
        }}
      />

      {/* Operations Console (Accessible after Superuser, Staff, or Admin sign-in) */}
      <AdminPanelModal
        isOpen={isAdminPanelOpen && canAccessOperations}
        onClose={() => setIsAdminPanelOpen(false)}
        onLogout={handleLogoutAll}
        adminEmail={sessionAccount?.email || currentUser?.email || ADMIN_BOOTSTRAP_EMAIL}
        sessionAccount={sessionAccount}
        isFirebaseAdmin={isFirebaseAdmin}
        authToken={authToken}
        products={products}
        orders={combinedOrders}
        stockAlarms={combinedAlarms}
        commerceConfig={activeCommerceConfig}
        syncLogs={activeSyncLogs}
        onBatchRestock={handleBatchRestock}
        onCreateProduct={handleCreateProduct}
        onUpdateProductVariantsAndStock={handleUpdateProductVariantsAndStock}
        onDeleteProduct={handleDeleteProduct}
        onSendStockAlarm={handleSendStockAlarm}
        onAcknowledgeAlarm={handleAcknowledgeAlarm}
        onDeleteAlarm={handleDeleteAlarm}
        onDispatchOrder={handleDispatchOrder}
        onRunCatalogAudit={handleRunCatalogAudit}
        onSaveCommerceConfig={async (cfg) => {
          setCommerceConfig(cfg);
          saveLocalCommerceConfig(cfg);
          if (isCustomOpsUser && authToken) {
            const res = await saveCommerceConfigOnServerApi(authToken, cfg);
            setStoreOverlay(res.overlay);
            setServerCommerceConfig(res.commerceConfig);
            await refreshServerOperations(authToken);
          }
          if (isFirebaseAdmin) {
            await saveCommerceConfigInFirestore(cfg);
          }
          showToast('Internal e-commerce configuration saved');
        }}
        onApplyInternalPromo={handleApplyInternalPromo}
        onStoreOverlayUpdated={async (overlay) => {
          if (overlay) {
            setStoreOverlay(overlay);
          } else {
            const fresh = await fetchPublicStoreOverlay();
            setStoreOverlay(fresh);
          }
          if (authToken) {
            await refreshServerOperations(authToken);
          }
        }}
      />

      <CustomerProfileOrdersModal
        isOpen={isOrderHistoryOpen}
        onClose={() => setIsOrderHistoryOpen(false)}
        currentUser={currentUser}
        sessionAccount={sessionAccount}
        authToken={authToken}
        onOpenLoginModal={(mode = 'login') => handleOpenLogin(mode)}
        onLogoutAll={handleLogoutAll}
        onTrackOrder={(orderNum) => {
          setTrackingOrderNumber(orderNum);
          setIsOrderTrackerOpen(true);
        }}
        onExploreCollection={scrollToCollection}
      />

      <Footer
        onOpenLogin={() => handleOpenLogin('login')}
        onOpenOrderTracker={() => setIsOrderTrackerOpen(true)}
        onOpenOrderHistory={() => setIsOrderHistoryOpen(true)}
        onOpenAbout={handleOpenAbout}
        onSelectCategory={handleSelectStorefrontCategory}
      />

      <WhatsAppLiveChat
        isOpen={isWhatsAppOpen}
        onToggle={() => setIsWhatsAppOpen((prev) => !prev)}
        onClose={() => setIsWhatsAppOpen(false)}
        selectedTopic={whatsAppTopic}
        customerName={sessionAccount?.fullName || currentUser?.displayName || ''}
      />
    </div>
  );
}
