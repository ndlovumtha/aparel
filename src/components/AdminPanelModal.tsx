import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ALL_STAFF_PERMISSIONS,
  DEFAULT_RIGHTS_PROFILES,
  PREDEFINED_PRODUCT_CATEGORIES,
  SIZING_TYPE_PRESETS,
  GarmentSize,
  OrderStatus,
  Product,
  ProductCategory,
  RightsProfileDefinition,
  StoreCommerceConfig,
  SizingType,
  STAFF_PERMISSION_CATALOG,
  StockAlarm,
  StockAlarmType,
  SyncLogEntry,
  SessionAccount,
  StaffMemberSummary,
  StaffPermission,
  WooCommerceStatus,
  WooCommerceTestResult,
} from '../types/store';
import {
  auth,
  FIRESTORE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  testConnection,
} from '../lib/firebase';
import {
  CustomerOrderRecord,
  OrderPrivateShippingInfo,
  deleteRightsProfileBackupFromFirestore,
  deleteStaffBackupFromFirestore,
  getOrderShippingDetailsFromFirestore,
  getInvoiceByOrderNumberFromFirestore,
  removeLegacySampleProductsFromFirestoreAsAdmin,
  savePaynowSecretsInFirestore,
  saveWooSecretsInFirestore,
  syncServerCatalogToFirestoreAsAdmin,
} from '../services/firestore';
import { isVerifiedOwnerUser, runOwnerAuthVaultSync } from '../utils/authVaultSync';
import {
  fetchStaffList,
  fetchAllRegisteredUsersApi,
  uploadProductImageApi,
  createStaffAccountApi,
  updateStaffAccountApi,
  deleteStaffAccountApi,
  fetchRightsProfiles,
  createRightsProfileApi,
  deleteRightsProfileApi,
  fetchOrderShippingOnServerApi,
  fetchOrderInvoiceOnServerApi,
  fetchWooCommerceStatusApi,
  testWooCommerceConnectionApi,
  updateWooCommerceSettingsApi,
  pullWooProductsApi,
  pushWooProductsApi,
  pullWooOrdersApi,
  saveWooCommerceCredentialsApi,
  savePaynowCredentialsApi,
  fetchPaynowConfigApi,
  fetchDatabaseStatsApi,
  downloadDatabaseExportApi,
  syncMysqlDatabaseApi,
  saveMysqlConnectionStringApi,
  clearMysqlConnectionStringApi,
  resetServerDatabaseApi,
  type RegisteredUserSummary,
  type ServerDatabaseStats,
  type PublicStoreOverlay,
} from '../services/authApi';
import {
  buildInvoiceFromOrderRecord,
  buildInvoiceFromPersistedInvoice,
  downloadSalesOrderInvoicePdf,
} from '../utils/invoicePdf';
import {
  DEFAULT_STOCK_CEILING,
  DEFAULT_STOCK_FLOOR,
  evaluateProductStockHealth,
  getEffectiveStockMap,
  getProductCeiling,
  getProductFloor,
  getSizingTypePreset,
  getTotalFromStockMap,
  inferSizingTypeFromProduct,
  suggestSizingTypeForCategory,
} from '../utils/inventory';
import { hasOpsPermission } from '../utils/permissions';
import {
  X,
  Plus,
  Package,
  RefreshCw,
  Search,
  CheckCircle,
  AlertTriangle,
  Trash2,
  Edit,
  LogOut,
  Check,
  BellRing,
  Truck,
  Send,
  MapPin,
  Palette,
  SlidersHorizontal,
  Users,
  UserPlus,
  Key,
  Lock,
  BookmarkPlus,
  Home,
  Inbox,
  Tag,
  BadgePercent,
  Globe,
  BarChart2,
  ArrowUpRight,
  ChevronRight,
  ArrowDownToLine,
  ArrowUpFromLine,
  Copy,
  Link2,
  Database,
  Download,
  Upload,
} from 'lucide-react';

interface AdminPanelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogout: () => void;
  adminEmail: string;
  sessionAccount: SessionAccount | null;
  isFirebaseAdmin?: boolean;
  authToken: string | null;
  products: Product[];
  orders: CustomerOrderRecord[];
  stockAlarms: StockAlarm[];
  commerceConfig: StoreCommerceConfig;
  syncLogs: SyncLogEntry[];
  onBatchRestock: (incrementAmount?: number) => Promise<void> | void;
  onCreateProduct: (newProductData: Omit<Product, 'id' | 'skuCode' | 'handle'>) => Promise<void> | void;
  onUpdateProductVariantsAndStock: (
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
  ) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void> | void;
  onSendStockAlarm: (params: {
    productId: string;
    productTitle: string;
    alarmType: StockAlarmType;
    triggerScope: 'total' | 'size';
    size?: GarmentSize;
    currentQuantity: number;
    threshold: number;
    recipientEmail: string;
    message: string;
  }) => Promise<void>;
  onAcknowledgeAlarm: (alarmId: string) => Promise<void>;
  onDeleteAlarm: (alarmId: string) => Promise<void>;
  onDispatchOrder: (params: {
    order: CustomerOrderRecord;
    nextStatus: OrderStatus;
    courier: string;
    trackingNumber: string;
    dispatchNotes?: string;
    deductStock: boolean;
  }) => Promise<void>;
  onRunCatalogAudit: () => Promise<{
    auditedCount: number;
    alertsTriggered: number;
    message: string;
  } | void>;
  onSaveCommerceConfig: (config: StoreCommerceConfig) => Promise<void> | void;
  onApplyInternalPromo: (type: 'stock_adjust' | 'flash_discount', productId?: string) => Promise<void> | void;
  onStoreOverlayUpdated?: (overlay?: PublicStoreOverlay) => Promise<void> | void;
}

type AdminTab =
  | 'home'
  | 'dispatch'
  | 'products'
  | 'stock'
  | 'staff'
  | 'discounts'
  | 'integrations'
  | 'analytics';

const PERMISSION_MODULES: ('Stock & Alarms' | 'Inventory' | 'Order Dispatch' | 'Commerce Core')[] = [
  'Stock & Alarms',
  'Inventory',
  'Order Dispatch',
  'Commerce Core',
];

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  isOpen,
  onClose,
  onLogout,
  adminEmail,
  sessionAccount,
  isFirebaseAdmin = false,
  authToken,
  products,
  orders,
  stockAlarms,
  commerceConfig,
  syncLogs,
  onBatchRestock,
  onCreateProduct,
  onUpdateProductVariantsAndStock,
  onDeleteProduct,
  onSendStockAlarm,
  onAcknowledgeAlarm,
  onDeleteAlarm,
  onDispatchOrder,
  onRunCatalogAudit,
  onSaveCommerceConfig,
  onApplyInternalPromo,
  onStoreOverlayUpdated,
}) => {
  const isSuperuser = sessionAccount?.role === 'superuser';

  // Granular Employee Permissions
  const canEditStock = hasOpsPermission(sessionAccount, isFirebaseAdmin, 'manage_stock_thresholds');
  const canViewStock =
    canEditStock || hasOpsPermission(sessionAccount, isFirebaseAdmin, 'view_stock_alarms');
  const canManageCatalog = hasOpsPermission(sessionAccount, isFirebaseAdmin, 'manage_catalog_variants');
  const canExecuteDispatch = hasOpsPermission(sessionAccount, isFirebaseAdmin, 'execute_order_dispatch');
  const canViewDispatch =
    canExecuteDispatch || hasOpsPermission(sessionAccount, isFirebaseAdmin, 'view_dispatch_orders');
  const canManageIntegrations = hasOpsPermission(
    sessionAccount,
    isFirebaseAdmin,
    'manage_integrations'
  );

  const allowedTabs = useMemo(() => {
    const tabs: AdminTab[] = [];
    const hasAnyAccess =
      canViewStock || canManageCatalog || canViewDispatch || isSuperuser || canManageIntegrations;
    if (hasAnyAccess) tabs.push('home');
    if (canViewDispatch) tabs.push('dispatch');
    if (canManageCatalog) tabs.push('products');
    if (canViewStock) tabs.push('stock');
    if (hasAnyAccess) tabs.push('staff');
    if (canManageIntegrations) {
      tabs.push('discounts');
      tabs.push('integrations');
    }
    if (hasAnyAccess) tabs.push('analytics');
    return tabs;
  }, [canViewStock, canManageCatalog, canViewDispatch, isSuperuser, canManageIntegrations]);

  const [activeTab, setActiveTab] = useState<AdminTab>('products');
  const [productsSubView, setProductsSubView] = useState<'inventory' | 'collections' | 'add'>('inventory');
  const [commerceSubView, setCommerceSubView] = useState<'all' | 'pricing' | 'woocommerce' | 'logs'>('all');
  const [staffSubView, setStaffSubView] = useState<'users' | 'directory' | 'profiles' | 'create'>('users');

  const [stockSearch, setStockSearch] = useState('');
  const [stockStatusFilter, setStockStatusFilter] = useState<
    'all' | 'below_floor' | 'above_ceiling' | 'out' | 'ok'
  >('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');

  // Superuser Staff Accounts & Registered Users Directory state
  const [staffList, setStaffList] = useState<StaffMemberSummary[]>([]);
  const [registeredUsers, setRegisteredUsers] = useState<RegisteredUserSummary[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [usersSearch, setUsersSearch] = useState('');
  const [usersRoleFilter, setUsersRoleFilter] = useState<'all' | 'customer' | 'staff' | 'superuser'>('all');
  const [rightsProfiles, setRightsProfiles] = useState<RightsProfileDefinition[]>(DEFAULT_RIGHTS_PROFILES);
  const [isLoadingStaff, setIsLoadingStaff] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [staffNotice, setStaffNotice] = useState<string | null>(null);
  const [newStaffFullName, setNewStaffFullName] = useState('');
  const [newStaffUsername, setNewStaffUsername] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPassword, setNewStaffPassword] = useState('');
  const [newStaffSelectedProfileId, setNewStaffSelectedProfileId] = useState<string>(
    DEFAULT_RIGHTS_PROFILES[0].id
  );
  const [newStaffProfileName, setNewStaffProfileName] = useState<string>(
    DEFAULT_RIGHTS_PROFILES[0].name
  );
  const [newStaffPermissions, setNewStaffPermissions] = useState<StaffPermission[]>(
    DEFAULT_RIGHTS_PROFILES[0].permissions
  );
  const [isCreatingStaff, setIsCreatingStaff] = useState(false);
  const [confirmDeleteStaffId, setConfirmDeleteStaffId] = useState<string | null>(null);

  // Per-employee inline Rights Assignment editor
  const [editingRightsStaffId, setEditingRightsStaffId] = useState<string | null>(null);
  const [editStaffProfileName, setEditStaffProfileName] = useState('');
  const [editStaffPermissions, setEditStaffPermissions] = useState<StaffPermission[]>([]);
  const [isSavingStaffRights, setIsSavingStaffRights] = useState(false);

  // Custom Rights Profile creator
  const [showNewProfileBuilder, setShowNewProfileBuilder] = useState(false);
  const [customProfileName, setCustomProfileName] = useState('');
  const [customProfileDesc, setCustomProfileDesc] = useState('');
  const [customProfilePerms, setCustomProfilePerms] = useState<StaffPermission[]>([
    'view_stock_alarms',
  ]);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Inline per-SKU stock & threshold draft edits in Stock tab
  const [stockDrafts, setStockDrafts] = useState<
    Record<
      string,
      {
        stockBySize: Partial<Record<GarmentSize, number>>;
        floor: number;
        ceiling: number;
      }
    >
  >({});
  const [savingStockId, setSavingStockId] = useState<string | null>(null);
  const [sendingAlarmId, setSendingAlarmId] = useState<string | null>(null);
  const [alarmRecipientEmail, setAlarmRecipientEmail] = useState<string>(
    adminEmail || 'blujay1809@gmail.com'
  );

  // Inventory list search & category filter
  const [inventorySearch, setInventorySearch] = useState('');
  const [inventoryCategoryFilter, setInventoryCategoryFilter] = useState<'all' | ProductCategory>('all');

  // Product Variant Editor state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editCategory, setEditCategory] = useState<ProductCategory>('Offside Sportswear');
  const [editSizingType, setEditSizingType] = useState<SizingType>('apparel_alpha');
  const [editSizes, setEditSizes] = useState<GarmentSize[]>([]);
  const [editCustomSizeInput, setEditCustomSizeInput] = useState('');
  const [editStockBySize, setEditStockBySize] = useState<Partial<Record<GarmentSize, number>>>({});
  const [editColors, setEditColors] = useState<{ name: string; hex: string }[]>([]);
  const [editColorName, setEditColorName] = useState('');
  const [editColorHex, setEditColorHex] = useState('#1B2028');
  const [editFloor, setEditFloor] = useState<number>(DEFAULT_STOCK_FLOOR);
  const [editCeiling, setEditCeiling] = useState<number>(DEFAULT_STOCK_CEILING);
  const [editImage, setEditImage] = useState<string>('');
  const [isUploadingEditImage, setIsUploadingEditImage] = useState(false);
  const [isUploadingNewImage, setIsUploadingNewImage] = useState(false);
  const [editFormError, setEditFormError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // New Product Creator Modal / Section state
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTagline, setNewTagline] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newPrice, setNewPrice] = useState<number>(140);
  const [newComparePrice, setNewComparePrice] = useState<number | undefined>(160);
  const [newCategory, setNewCategory] = useState<ProductCategory>('Offside Sportswear');
  const [newSizingType, setNewSizingType] = useState<SizingType>('apparel_alpha');
  const [sizingManuallyChanged, setSizingManuallyChanged] = useState(false);
  const [newCustomSizeInput, setNewCustomSizeInput] = useState('');
  const [newFormError, setNewFormError] = useState<string | null>(null);
  const [newDiscipline, setNewDiscipline] = useState<
    'Track & Field' | 'Pitch & Field' | 'Endurance' | 'Recovery' | 'All'
  >('Track & Field');
  const [newGsm, setNewGsm] = useState<number>(95);
  const [newImage, setNewImage] = useState<string>(
    '/src/assets/images/product_stealth_jersey_1793037645515.jpg'
  );
  const [newSizes, setNewSizes] = useState<GarmentSize[]>(['XS', 'S', 'M', 'L', 'XL']);
  const [newStockBySize, setNewStockBySize] = useState<Partial<Record<GarmentSize, number>>>({
    XS: 4,
    S: 8,
    M: 10,
    L: 8,
    XL: 4,
    XXL: 2,
  });
  const [newColors, setNewColors] = useState<{ name: string; hex: string }[]>([
    { name: 'Pitch Carbon', hex: '#0F1115' },
    { name: 'Monolith Grey', hex: '#2A2E35' },
  ]);
  const [newColorInputName, setNewColorInputName] = useState('');
  const [newColorInputHex, setNewColorInputHex] = useState('#22C55E');
  const [newStockFloor, setNewStockFloor] = useState<number>(10);
  const [newStockCeiling, setNewStockCeiling] = useState<number>(80);
  const [newComposition, setNewComposition] = useState('80% Recycled Micro-Polyamide, 20% Elastane');
  const [newSeamType, setNewSeamType] = useState('Ultrasonic Thermo-Bonded (Zero-Chafe)');
  const [newBreathability, setNewBreathability] = useState('1,600 g/m²/24h');
  const [newFitNotes, setNewFitNotes] = useState(
    'Athletic anatomical contour. Fits true to size with snug aerodynamic chest profile.'
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Order Dispatch System state
  const [dispatchSearch, setDispatchSearch] = useState('');
  const [dispatchFilter, setDispatchFilter] = useState<'All' | OrderStatus>('All');
  const [expandedOrderNum, setExpandedOrderNum] = useState<string | null>(null);
  const [shippingByOrder, setShippingByOrder] = useState<
    Record<string, OrderPrivateShippingInfo | null>
  >({});
  const [dispatchDrafts, setDispatchDrafts] = useState<
    Record<
      string,
      {
        courier: string;
        trackingNumber: string;
        notes: string;
        deductStock: boolean;
      }
    >
  >({});
  const [dispatchingOrderNum, setDispatchingOrderNum] = useState<string | null>(null);
  const [downloadingInvoiceFor, setDownloadingInvoiceFor] = useState<string | null>(null);

  // Internal E-Commerce Engine Configuration state
  const [storeNameDraft, setStoreNameDraft] = useState(commerceConfig.storeName);
  const [currencyDraft, setCurrencyDraft] = useState<'USD' | 'EUR' | 'GBP'>(commerceConfig.currency);
  const [taxRateDraft, setTaxRateDraft] = useState<number>(commerceConfig.taxRatePercent);
  const [expressFeeDraft, setExpressFeeDraft] = useState<number>(commerceConfig.expressShippingFee);
  const [standardFeeDraft, setStandardFeeDraft] = useState<number>(commerceConfig.standardShippingFee);
  const [freeThresholdDraft, setFreeThresholdDraft] = useState<number>(
    commerceConfig.freeShippingThreshold
  );
  const [autoDeductDraft, setAutoDeductDraft] = useState<boolean>(commerceConfig.autoDeductStock);
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditNotice, setAuditNotice] = useState<string | null>(null);
  const [targetSkuForPromo, setTargetSkuForPromo] = useState<string>(products[0]?.id || '');
  const [commerceSavedNotice, setCommerceSavedNotice] = useState(false);

  // WooCommerce REST API & Webhook Integration state
  const [wooStatus, setWooStatus] = useState<WooCommerceStatus | null>(null);
  const [isLoadingWoo, setIsLoadingWoo] = useState(false);
  const [wooBusyAction, setWooBusyAction] = useState<
    'test' | 'pull_products' | 'push_products' | 'pull_orders' | 'settings' | 'credentials' | 'paynow' | null
  >(null);
  const [wooTestResult, setWooTestResult] = useState<WooCommerceTestResult | null>(null);
  const [wooNotice, setWooNotice] = useState<string | null>(null);
  const [wooError, setWooError] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [showWooCredsForm, setShowWooCredsForm] = useState(false);
  const [wooStoreUrlDraft, setWooStoreUrlDraft] = useState('https://store.offsideapparell.com');
  const [wooConsumerKeyDraft, setWooConsumerKeyDraft] = useState('');
  const [wooConsumerSecretDraft, setWooConsumerSecretDraft] = useState('');
  const [wooWebhookSecretDraft, setWooWebhookSecretDraft] = useState('');
  const [paynowConfiguredStatus, setPaynowConfiguredStatus] = useState<{
    configured: boolean;
    source?: 'env' | 'saved' | 'none';
  } | null>(null);
  const [paynowIdDraft, setPaynowIdDraft] = useState('');
  const [paynowKeyDraft, setPaynowKeyDraft] = useState('');

  // Database Storage Overview state (MySQL primary + SQLite server cache)
  const [dbStats, setDbStats] = useState<ServerDatabaseStats | null>(null);
  const [isLoadingDbStats, setIsLoadingDbStats] = useState(false);
  const [isExportingDb, setIsExportingDb] = useState<'db' | 'sql' | null>(null);
  const [dbNotice, setDbNotice] = useState<string | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);
  const [mysqlBusyAction, setMysqlBusyAction] = useState<
    'test' | 'pull' | 'push' | 'flush' | 'save' | 'clear' | 'reset' | null
  >(null);
  const [showMysqlForm, setShowMysqlForm] = useState(false);
  const [mysqlUrlDraft, setMysqlUrlDraft] = useState('');
  const [mysqlHostDraft, setMysqlHostDraft] = useState('');
  const [mysqlPortDraft, setMysqlPortDraft] = useState('3306');
  const [mysqlDbDraft, setMysqlDbDraft] = useState('');
  const [mysqlUserDraft, setMysqlUserDraft] = useState('');
  const [mysqlPasswordDraft, setMysqlPasswordDraft] = useState('');
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [preserveAccountsOnReset, setPreserveAccountsOnReset] = useState(true);

  // Keep draft stock rows synced with live products
  useEffect(() => {
    setStockDrafts((prev) => {
      const next: typeof prev = {};
      for (const p of products) {
        next[p.id] = {
          stockBySize: getEffectiveStockMap(p),
          floor: getProductFloor(p),
          ceiling: getProductCeiling(p),
        };
      }
      return next;
    });
  }, [products]);

  useEffect(() => {
    setStoreNameDraft(commerceConfig.storeName);
    setCurrencyDraft(commerceConfig.currency);
    setTaxRateDraft(commerceConfig.taxRatePercent);
    setExpressFeeDraft(commerceConfig.expressShippingFee);
    setStandardFeeDraft(commerceConfig.standardShippingFee);
    setFreeThresholdDraft(commerceConfig.freeShippingThreshold);
    setAutoDeductDraft(commerceConfig.autoDeductStock);
  }, [commerceConfig]);

  useEffect(() => {
    if (adminEmail) setAlarmRecipientEmail(adminEmail);
  }, [adminEmail]);

  useEffect(() => {
    if (!isOpen || !expandedOrderNum) return;
    if (expandedOrderNum in shippingByOrder) return;
    let cancelled = false;
    const matchedOrder = orders.find((o) => o.orderNumber === expandedOrderNum);

    const loadOrderShipping = async () => {
      if (matchedOrder?.source === 'server' && authToken) {
        const res = await fetchOrderShippingOnServerApi(authToken, expandedOrderNum);
        return res.shipping;
      }
      try {
        const fsInfo = await getOrderShippingDetailsFromFirestore(expandedOrderNum);
        if (fsInfo) return fsInfo;
      } catch {
        // Fallback to server lookup if Firebase Admin session isn't active
      }
      if (authToken) {
        const res = await fetchOrderShippingOnServerApi(authToken, expandedOrderNum);
        return res.shipping;
      }
      return null;
    };

    loadOrderShipping()
      .then((info) => {
        if (!cancelled) {
          setShippingByOrder((prev) => ({ ...prev, [expandedOrderNum]: info }));
        }
      })
      .catch((err) => {
        console.warn('Could not load order shipping info:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, expandedOrderNum, shippingByOrder, orders, authToken]);

  useEffect(() => {
    if (!isOpen) return;
    if (allowedTabs.length > 0 && !allowedTabs.includes(activeTab)) {
      setActiveTab(allowedTabs[0]);
    }
  }, [isOpen, allowedTabs, activeTab]);

  useEffect(() => {
    if (!isOpen || !isSuperuser || !authToken) {
      setStaffList([]);
      return;
    }
    let cancelled = false;
    setIsLoadingStaff(true);
    Promise.all([fetchStaffList(authToken), fetchRightsProfiles(authToken)])
      .then(([staffRes, profRes]) => {
        if (!cancelled) {
          setStaffList(staffRes.staff || []);
          if (Array.isArray(profRes.profiles) && profRes.profiles.length > 0) {
            setRightsProfiles(profRes.profiles);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) setStaffError(err instanceof Error ? err.message : 'Failed to load staff directory.');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingStaff(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isSuperuser, authToken, activeTab]);

  const resolveOpsToken = useCallback(async (): Promise<string | null> => {
    if (authToken) return authToken;
    if (isFirebaseAdmin && auth.currentUser) {
      try {
        return await auth.currentUser.getIdToken();
      } catch {
        return null;
      }
    }
    return null;
  }, [authToken, isFirebaseAdmin]);

  const loadWooStatus = useCallback(async () => {
    if (!canManageIntegrations) return;
    const token = await resolveOpsToken();
    if (!token) return;
    setIsLoadingWoo(true);
    setWooError(null);
    try {
      const [status, paynowCfg] = await Promise.all([
        fetchWooCommerceStatusApi(token),
        fetchPaynowConfigApi().catch(() => null),
      ]);
      setWooStatus(status);
      if (status.storeUrl) {
        setWooStoreUrlDraft(status.storeUrl);
      }
      if (!status.configured) {
        setShowWooCredsForm(true);
      }
      if (paynowCfg) {
        setPaynowConfiguredStatus({
          configured: paynowCfg.configured,
          source: paynowCfg.credentialSource,
        });
      }
    } catch (err) {
      setShowWooCredsForm(true);
      setWooError(err instanceof Error ? err.message : 'Unable to check WooCommerce status.');
    } finally {
      setIsLoadingWoo(false);
    }
  }, [canManageIntegrations, resolveOpsToken]);

  const loadDatabaseStats = useCallback(async () => {
    const token = await resolveOpsToken();
    if (!token) return;
    setIsLoadingDbStats(true);
    try {
      const stats = await fetchDatabaseStatsApi(token);
      setDbStats(stats);
    } catch {
      // Ignore if endpoint is temporarily unavailable
    } finally {
      setIsLoadingDbStats(false);
    }
  }, [resolveOpsToken]);

  const loadRegisteredUsers = useCallback(async () => {
    const token = await resolveOpsToken();
    if (!token) return;
    setIsLoadingUsers(true);
    setUsersError(null);
    try {
      const res = await fetchAllRegisteredUsersApi(token);
      setRegisteredUsers(res.users || []);
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Unable to load signed-up users.');
    } finally {
      setIsLoadingUsers(false);
    }
  }, [resolveOpsToken]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'staff') return;
    void loadRegisteredUsers();
  }, [isOpen, activeTab, loadRegisteredUsers]);

  const handleProductImageFileSelect = async (
    file: File | null,
    target: 'new' | 'edit'
  ) => {
    if (!file) return;
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      const msg = 'Please select a JPEG, PNG, WebP, or GIF image file.';
      if (target === 'new') setNewFormError(msg);
      else setEditFormError(msg);
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      const msg = 'Image file must be 4 MB or smaller.';
      if (target === 'new') setNewFormError(msg);
      else setEditFormError(msg);
      return;
    }
    const token = await resolveOpsToken();
    if (!token) {
      const msg = 'Please sign in again before uploading images.';
      if (target === 'new') setNewFormError(msg);
      else setEditFormError(msg);
      return;
    }
    if (target === 'new') {
      setIsUploadingNewImage(true);
      setNewFormError(null);
    } else {
      setIsUploadingEditImage(true);
      setEditFormError(null);
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read the selected file.'));
        reader.readAsDataURL(file);
      });
      const res = await uploadProductImageApi(token, dataUrl);
      if (target === 'new') {
        setNewImage(res.url);
      } else {
        setEditImage(res.url);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image upload failed.';
      if (target === 'new') setNewFormError(msg);
      else setEditFormError(msg);
    } finally {
      if (target === 'new') setIsUploadingNewImage(false);
      else setIsUploadingEditImage(false);
    }
  };

  useEffect(() => {
    if (!isOpen || (activeTab !== 'home' && activeTab !== 'integrations')) return;
    void loadDatabaseStats();
  }, [isOpen, activeTab, loadDatabaseStats]);

  useEffect(() => {
    if (!isOpen || !canManageIntegrations || activeTab !== 'integrations') return;
    void loadWooStatus();
  }, [isOpen, canManageIntegrations, activeTab, loadWooStatus]);

  const availableCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of PREDEFINED_PRODUCT_CATEGORIES) {
      const clean = c.trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        list.push(clean);
      }
    }
    const extra: string[] = [];
    for (const p of products) {
      const clean = (p.category || '').trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        extra.push(clean);
      }
    }
    extra.sort((a, b) => a.localeCompare(b));
    return [...list, ...extra];
  }, [products]);

  const inUseCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const p of products) {
      const clean = (p.category || '').trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        list.push(clean);
      }
    }
    return list;
  }, [products]);

  const categorySummary = useMemo(() => {
    return inUseCategories.map((cat) => {
      const items = products.filter((p) => p.category.toLowerCase() === cat.toLowerCase());
      const units = items.reduce((acc, p) => acc + p.inventoryQuantity, 0);
      const value = items.reduce((acc, p) => acc + p.price * p.inventoryQuantity, 0);
      return { name: cat, count: items.length, units, value };
    });
  }, [inUseCategories, products]);

  if (!isOpen) return null;

  const permissionLabel = (perm: StaffPermission): string =>
    STAFF_PERMISSION_CATALOG.find((item) => item.key === perm)?.label || perm;

  const handleSelectProfileForNewStaff = (profileId: string) => {
    setNewStaffSelectedProfileId(profileId);
    const prof = rightsProfiles.find((p) => p.id === profileId);
    if (prof) {
      setNewStaffPermissions([...prof.permissions]);
      setNewStaffProfileName(prof.name);
    }
  };

  const toggleNewStaffPermission = (perm: StaffPermission) => {
    setNewStaffPermissions((prev) => {
      const next = prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm];
      const exactMatch = rightsProfiles.find(
        (p) =>
          p.permissions.length === next.length &&
          p.permissions.every((reqPerm) => next.includes(reqPerm))
      );
      if (exactMatch) {
        setNewStaffSelectedProfileId(exactMatch.id);
        setNewStaffProfileName(exactMatch.name);
      } else {
        setNewStaffSelectedProfileId('custom');
        setNewStaffProfileName(next.length === 0 ? 'Unassigned (No Access)' : 'Custom Rights Profile');
      }
      return next;
    });
  };

  const openStaffRightsEditor = (member: StaffMemberSummary) => {
    if (editingRightsStaffId === member.id) {
      setEditingRightsStaffId(null);
      return;
    }
    setEditingRightsStaffId(member.id);
    setEditStaffPermissions([...(member.permissions || [])]);
    setEditStaffProfileName(member.rightsProfileName || 'Custom Rights Profile');
    setStaffError(null);
  };

  const applyProfileToEditingStaff = (profileId: string) => {
    const prof = rightsProfiles.find((p) => p.id === profileId);
    if (!prof) return;
    setEditStaffPermissions([...prof.permissions]);
    setEditStaffProfileName(prof.name);
  };

  const toggleEditingStaffPermission = (perm: StaffPermission) => {
    setEditStaffPermissions((prev) => {
      const next = prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm];
      const exactMatch = rightsProfiles.find(
        (p) =>
          p.permissions.length === next.length &&
          p.permissions.every((reqPerm) => next.includes(reqPerm))
      );
      setEditStaffProfileName(
        exactMatch
          ? exactMatch.name
          : next.length === 0
          ? 'Unassigned (No Access)'
          : 'Custom Rights Profile'
      );
      return next;
    });
  };

  const handleSaveStaffRights = async (member: StaffMemberSummary) => {
    if (!authToken || !isSuperuser) return;
    setStaffError(null);
    setStaffNotice(null);
    setIsSavingStaffRights(true);
    try {
      const res = await updateStaffAccountApi(authToken, member.id, {
        permissions: editStaffPermissions,
        rightsProfileName: editStaffProfileName.trim() || undefined,
      });
      setStaffList((prev) => prev.map((s) => (s.id === member.id ? res.staff : s)));
      setEditingRightsStaffId(null);
      setStaffNotice(
        `Assigned rights profile "${res.staff.rightsProfileName}" (${res.staff.permissions.length} rights) to @${res.staff.username}.`
      );
      if (isFirebaseAdmin && isVerifiedOwnerUser(auth.currentUser)) {
        void runOwnerAuthVaultSync(auth.currentUser).catch(() => undefined);
      }
    } catch (err: unknown) {
      setStaffError(err instanceof Error ? err.message : 'Failed to save user rights.');
    } finally {
      setIsSavingStaffRights(false);
    }
  };

  const handleCreateCustomProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !isSuperuser) return;
    setStaffError(null);
    setStaffNotice(null);
    setIsSavingProfile(true);
    try {
      const res = await createRightsProfileApi(authToken, {
        name: customProfileName,
        description: customProfileDesc,
        permissions: customProfilePerms,
      });
      setRightsProfiles((prev) => [...prev, res.profile]);
      setCustomProfileName('');
      setCustomProfileDesc('');
      setCustomProfilePerms(['view_stock_alarms']);
      setShowNewProfileBuilder(false);
      setStaffNotice(`Created reusable user rights profile "${res.profile.name}".`);
      if (isFirebaseAdmin && isVerifiedOwnerUser(auth.currentUser)) {
        void runOwnerAuthVaultSync(auth.currentUser).catch(() => undefined);
      }
    } catch (err: unknown) {
      setStaffError(err instanceof Error ? err.message : 'Failed to save rights profile.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleDeleteCustomProfile = async (profile: RightsProfileDefinition) => {
    if (!authToken || !isSuperuser || profile.builtIn) return;
    setStaffError(null);
    try {
      await deleteRightsProfileApi(authToken, profile.id);
      setRightsProfiles((prev) => prev.filter((p) => p.id !== profile.id));
      setStaffNotice(`Removed custom rights profile "${profile.name}".`);
      if (isFirebaseAdmin && isVerifiedOwnerUser(auth.currentUser)) {
        void deleteRightsProfileBackupFromFirestore(profile.id).catch(() => undefined);
      }
    } catch (err: unknown) {
      setStaffError(err instanceof Error ? err.message : 'Failed to delete profile.');
    }
  };

  const handleCreateStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !isSuperuser) return;
    setStaffError(null);
    setStaffNotice(null);
    setIsCreatingStaff(true);
    try {
      const res = await createStaffAccountApi(authToken, {
        fullName: newStaffFullName,
        username: newStaffUsername,
        email: newStaffEmail,
        password: newStaffPassword,
        permissions: newStaffPermissions,
        rightsProfileName: newStaffProfileName,
      });
      setStaffList((prev) => [res.staff, ...prev]);
      setNewStaffFullName('');
      setNewStaffUsername('');
      setNewStaffEmail('');
      setNewStaffPassword('');
      setStaffNotice(
        `Staff account @${res.staff.username} created with profile "${res.staff.rightsProfileName}" (${res.staff.permissions.length} rights).`
      );
      if (isFirebaseAdmin && isVerifiedOwnerUser(auth.currentUser)) {
        void runOwnerAuthVaultSync(auth.currentUser).catch(() => undefined);
      }
    } catch (err: unknown) {
      setStaffError(err instanceof Error ? err.message : 'Failed to create staff account.');
    } finally {
      setIsCreatingStaff(false);
    }
  };

  const handleToggleStaffActive = async (member: StaffMemberSummary) => {
    if (!authToken || !isSuperuser) return;
    setStaffError(null);
    try {
      const res = await updateStaffAccountApi(authToken, member.id, { active: !member.active });
      setStaffList((prev) => prev.map((s) => (s.id === member.id ? res.staff : s)));
      setStaffNotice(
        `Staff account @${res.staff.username} is now ${res.staff.active ? 'Active' : 'Suspended'}.`
      );
      if (isFirebaseAdmin && isVerifiedOwnerUser(auth.currentUser)) {
        void runOwnerAuthVaultSync(auth.currentUser).catch(() => undefined);
      }
    } catch (err: unknown) {
      setStaffError(err instanceof Error ? err.message : 'Failed to update staff status.');
    }
  };

  const handleDeleteStaffMember = async (staffId: string) => {
    if (!authToken || !isSuperuser) return;
    setStaffError(null);
    try {
      await deleteStaffAccountApi(authToken, staffId);
      setStaffList((prev) => prev.filter((s) => s.id !== staffId));
      setConfirmDeleteStaffId(null);
      if (editingRightsStaffId === staffId) setEditingRightsStaffId(null);
      setStaffNotice('Staff account permanently removed.');
      if (isFirebaseAdmin && isVerifiedOwnerUser(auth.currentUser)) {
        void deleteStaffBackupFromFirestore(staffId).catch(() => undefined);
      }
    } catch (err: unknown) {
      setStaffError(err instanceof Error ? err.message : 'Failed to delete staff account.');
    }
  };

  // Stock & Alarm Metrics
  const totalUnits = products.reduce((acc, p) => acc + p.inventoryQuantity, 0);
  const breachedProducts = products.filter((p) => {
    const h = evaluateProductStockHealth(p);
    return h.state !== 'OPTIMAL';
  });
  const unacknowledgedAlarms = stockAlarms.filter((a) => !a.acknowledged);
  const totalValuation = products.reduce((acc, p) => acc + p.price * p.inventoryQuantity, 0);
  const totalOrderRevenue = orders.reduce((acc, o) => acc + Number(o.total || 0), 0);

  // Order Dispatch Metrics
  const pendingOrdersCount = orders.filter(
    (o) => o.status === 'Confirmed' || o.status === 'Preparing Shipment'
  ).length;
  const dispatchedOrdersCount = orders.filter((o) => o.status === 'Dispatched').length;
  const deliveredOrdersCount = orders.filter((o) => o.status === 'Delivered').length;

  // Filtered Products for Stock Management
  const filteredStockList = products.filter((p) => {
    const matchesSearch =
      p.title.toLowerCase().includes(stockSearch.toLowerCase()) ||
      p.category.toLowerCase().includes(stockSearch.toLowerCase()) ||
      p.discipline.toLowerCase().includes(stockSearch.toLowerCase());

    const matchesCategory = selectedCategoryFilter === 'all' || p.category === selectedCategoryFilter;
    const health = evaluateProductStockHealth(p);

    let matchesStatus = true;
    if (stockStatusFilter === 'below_floor') {
      matchesStatus = health.state === 'BELOW_FLOOR' || health.state === 'OUT_OF_STOCK';
    }
    if (stockStatusFilter === 'above_ceiling') matchesStatus = health.state === 'ABOVE_CEILING';
    if (stockStatusFilter === 'out') matchesStatus = health.state === 'OUT_OF_STOCK';
    if (stockStatusFilter === 'ok') matchesStatus = health.state === 'OPTIMAL';

    return matchesSearch && matchesCategory && matchesStatus;
  });

  // Filtered Products for Inventory List View
  const filteredInventoryList = products.filter((p) => {
    const q = inventorySearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.discipline.toLowerCase().includes(q) ||
      p.skuCode.toLowerCase().includes(q) ||
      p.colors.some((c) => c.name.toLowerCase().includes(q));
    const matchesCategory =
      inventoryCategoryFilter === 'all' ||
      p.category.toLowerCase() === inventoryCategoryFilter.toLowerCase();
    return matchesSearch && matchesCategory;
  });

  // Filtered Orders for Dispatch Tab
  const filteredDispatchOrders = orders.filter((o) => {
    const matchesStatus = dispatchFilter === 'All' || o.status === dispatchFilter;
    const q = dispatchSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      o.orderNumber.toLowerCase().includes(q) ||
      o.items.some((i) => i.title.toLowerCase().includes(q));
    return matchesStatus && matchesQuery;
  });

  const getDraftForProduct = (p: Product) =>
    stockDrafts[p.id] || {
      stockBySize: getEffectiveStockMap(p),
      floor: getProductFloor(p),
      ceiling: getProductCeiling(p),
    };

  const handleDraftSizeChange = (product: Product, size: GarmentSize, value: number) => {
    const clamped = Math.max(0, Math.min(100000, Math.floor(Number.isNaN(value) ? 0 : value)));
    setStockDrafts((prev) => {
      const current = prev[product.id] || {
        stockBySize: getEffectiveStockMap(product),
        floor: getProductFloor(product),
        ceiling: getProductCeiling(product),
      };
      return {
        ...prev,
        [product.id]: {
          ...current,
          stockBySize: {
            ...current.stockBySize,
            [size]: clamped,
          },
        },
      };
    });
  };

  const handleDraftThresholdChange = (
    product: Product,
    field: 'floor' | 'ceiling',
    value: number
  ) => {
    const clamped = Math.max(0, Math.min(1000000, Math.floor(Number.isNaN(value) ? 0 : value)));
    setStockDrafts((prev) => {
      const current = prev[product.id] || {
        stockBySize: getEffectiveStockMap(product),
        floor: getProductFloor(product),
        ceiling: getProductCeiling(product),
      };
      return {
        ...prev,
        [product.id]: {
          ...current,
          [field]: clamped,
        },
      };
    });
  };

  const handleSaveRowStockAndThresholds = async (product: Product) => {
    const draft = getDraftForProduct(product);
    const safeFloor = Math.max(0, draft.floor);
    const safeCeiling = Math.max(Math.max(1, safeFloor), draft.ceiling);

    setSavingStockId(product.id);
    try {
      await onUpdateProductVariantsAndStock(product, {
        stockBySize: draft.stockBySize,
        stockFloor: safeFloor,
        stockCeiling: safeCeiling,
      });
    } finally {
      setSavingStockId(null);
    }
  };

  const handleTriggerManualAlarm = async (product: Product) => {
    const health = evaluateProductStockHealth(product);
    const alarmType: StockAlarmType =
      health.totalStock === 0
        ? 'OUT_OF_STOCK'
        : health.totalStock >= health.ceiling
        ? 'ABOVE_CEILING'
        : 'BELOW_FLOOR';
    const threshold = alarmType === 'ABOVE_CEILING' ? health.ceiling : health.floor;
    const message =
      alarmType === 'OUT_OF_STOCK'
        ? `Manual Alarm: ${product.title} has 0 units available across all sizes (Floor: ${health.floor}).`
        : alarmType === 'ABOVE_CEILING'
        ? `Manual Ceiling Alarm: ${product.title} at ${health.totalStock} units vs Ceiling limit of ${health.ceiling}.`
        : `Manual Floor Alarm: ${product.title} at ${health.totalStock} units (Floor: ${health.floor}${
            health.emptySizes.length > 0 ? `, Out sizes: ${health.emptySizes.join(', ')}` : ''
          }).`;

    setSendingAlarmId(product.id);
    try {
      await onSendStockAlarm({
        productId: product.id,
        productTitle: product.title,
        alarmType,
        triggerScope: 'total',
        currentQuantity: health.totalStock,
        threshold,
        recipientEmail: alarmRecipientEmail.trim() || adminEmail || 'blujay1809@gmail.com',
        message,
      });
    } finally {
      setSendingAlarmId(null);
    }
  };

  // Variant Editor handlers
  const openProductVariantEditor = (product: Product) => {
    setEditingProduct(product);
    setEditCategory(product.category || 'Offside Sportswear');
    setEditSizingType(inferSizingTypeFromProduct(product));
    setEditSizes([...product.sizes]);
    setEditCustomSizeInput('');
    setEditStockBySize(getEffectiveStockMap(product));
    setEditColors([...product.colors]);
    setEditFloor(getProductFloor(product));
    setEditCeiling(getProductCeiling(product));
    setEditImage(product.image || '');
    setEditColorName('');
    setEditColorHex('#22C55E');
    setEditFormError(null);
  };

  const handleSelectEditSizingType = (nextType: SizingType) => {
    setEditSizingType(nextType);
    const preset = getSizingTypePreset(nextType);
    if (nextType !== 'custom' && preset.defaultSelectedSizes.length > 0) {
      const nextSizes = [...preset.defaultSelectedSizes];
      setEditSizes(nextSizes);
      setEditStockBySize((prev) => {
        const nextMap = { ...prev };
        for (const sz of nextSizes) {
          if (typeof nextMap[sz] !== 'number') {
            nextMap[sz] = nextType === 'accessories_one_size' ? 12 : 5;
          }
        }
        return nextMap;
      });
    } else if (editSizes.length === 0) {
      setEditSizes(['STD']);
      setEditStockBySize((prev) => ({ ...prev, STD: prev.STD ?? 5 }));
    }
  };

  const toggleEditSize = (sz: GarmentSize) => {
    if (editSizes.includes(sz)) {
      if (editSizes.length > 1) {
        setEditSizes(editSizes.filter((s) => s !== sz));
      }
    } else if (editSizes.length < 16) {
      setEditSizes([...editSizes, sz]);
      setEditStockBySize((prev) => ({
        ...prev,
        [sz]: prev[sz] ?? 5,
      }));
    }
  };

  const handleAddEditCustomSize = () => {
    const clean = editCustomSizeInput.trim().slice(0, 20);
    if (!clean || editSizes.length >= 16) return;
    if (editSizes.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setEditCustomSizeInput('');
      return;
    }
    setEditSizes([...editSizes, clean]);
    setEditStockBySize((prev) => ({ ...prev, [clean]: prev[clean] ?? 5 }));
    setEditCustomSizeInput('');
  };

  const handleAddEditColor = () => {
    const cleanName = editColorName.trim();
    if (!cleanName || editColors.length >= 6) return;
    if (editColors.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) return;
    setEditColors([...editColors, { name: cleanName.slice(0, 60), hex: editColorHex }]);
    setEditColorName('');
  };

  const handleSaveVariantEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    const safeCategory = editCategory.trim().slice(0, 60);
    if (safeCategory.length < 2) {
      setEditFormError('Category must be at least 2 characters.');
      return;
    }
    setEditFormError(null);
    setIsSavingEdit(true);
    try {
      const safeFloor = Math.max(0, editFloor);
      const safeCeiling = Math.max(Math.max(1, safeFloor), editCeiling);
      await onUpdateProductVariantsAndStock(editingProduct, {
        category: safeCategory,
        sizingType: editSizingType,
        sizes: editSizes,
        colors: editColors.length > 0 ? editColors : [{ name: 'Pitch Carbon', hex: '#0F1115' }],
        stockBySize: editStockBySize,
        stockFloor: safeFloor,
        stockCeiling: safeCeiling,
        ...(editImage.trim() ? { image: editImage.trim() } : {}),
      });
      setEditingProduct(null);
    } finally {
      setIsSavingEdit(false);
    }
  };

  // New Product Creator helpers
  const applyNewSizingPreset = (nextType: SizingType, markManual = true) => {
    setNewSizingType(nextType);
    if (markManual) setSizingManuallyChanged(true);
    const preset = getSizingTypePreset(nextType);
    if (nextType !== 'custom' && preset.defaultSelectedSizes.length > 0) {
      const nextSizes = [...preset.defaultSelectedSizes];
      setNewSizes(nextSizes);
      setNewStockBySize((prev) => {
        const nextMap = { ...prev };
        for (const sz of nextSizes) {
          if (typeof nextMap[sz] !== 'number') {
            nextMap[sz] = nextType === 'accessories_one_size' ? 12 : 6;
          }
        }
        return nextMap;
      });
    } else if (newSizes.length === 0) {
      setNewSizes(['STD']);
      setNewStockBySize((prev) => ({ ...prev, STD: prev.STD ?? 6 }));
    }
  };

  const handleNewCategoryChange = (nextCategoryValue: string, autoSyncSizing = true) => {
    setNewCategory(nextCategoryValue);
    setNewFormError(null);
    if (autoSyncSizing && !sizingManuallyChanged) {
      const suggested = suggestSizingTypeForCategory(nextCategoryValue);
      if (suggested !== newSizingType) {
        applyNewSizingPreset(suggested, false);
      }
    }
  };

  const toggleNewSize = (size: GarmentSize) => {
    if (newSizes.includes(size)) {
      if (newSizes.length > 1) {
        setNewSizes(newSizes.filter((s) => s !== size));
      }
    } else if (newSizes.length < 16) {
      setNewSizes([...newSizes, size]);
      setNewStockBySize((prev) => ({ ...prev, [size]: prev[size] ?? 6 }));
    }
  };

  const handleAddNewCustomSize = () => {
    const clean = newCustomSizeInput.trim().slice(0, 20);
    if (!clean || newSizes.length >= 16) return;
    if (newSizes.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setNewCustomSizeInput('');
      return;
    }
    setNewSizes([...newSizes, clean]);
    setNewStockBySize((prev) => ({ ...prev, [clean]: prev[clean] ?? 6 }));
    setNewCustomSizeInput('');
  };

  const handleAddNewColor = () => {
    const cleanName = newColorInputName.trim();
    if (!cleanName || newColors.length >= 6) return;
    if (newColors.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) return;
    setNewColors([...newColors, { name: cleanName.slice(0, 60), hex: newColorInputHex }]);
    setNewColorInputName('');
  };

  const computedNewTotalStock = getTotalFromStockMap(newSizes, newStockBySize);

  const handleCreateProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const safeCategory = newCategory.trim().slice(0, 60);
    if (safeCategory.length < 2) {
      setNewFormError('Please provide a category name (at least 2 characters).');
      return;
    }
    setNewFormError(null);

    const cleanSizeStock: Partial<Record<GarmentSize, number>> = {};
    for (const sz of newSizes) {
      cleanSizeStock[sz] = Math.max(0, Math.floor(Number(newStockBySize[sz] ?? 0)));
    }
    const totalQty = getTotalFromStockMap(newSizes, cleanSizeStock);
    const safeFloor = Math.max(0, Math.floor(Number(newStockFloor) || 0));
    const safeCeiling = Math.max(Math.max(1, safeFloor), Math.floor(Number(newStockCeiling) || 80));

    await onCreateProduct({
      title: newTitle.trim(),
      tagline: newTagline.trim() || 'Minimalist Performance Apparel',
      description: newDescription.trim() || 'Engineered for relentless competition with bonded seams.',
      price: Number(newPrice) || 120,
      compareAtPrice: newComparePrice ? Number(newComparePrice) : undefined,
      currency: 'USD',
      category: safeCategory,
      sizingType: newSizingType,
      discipline: newDiscipline,
      image: newImage,
      detailImage: '/src/assets/images/craft_technical_fabric_1793037647097.jpg',
      sizes: newSizes,
      colors: newColors.length > 0 ? newColors : [{ name: 'Pitch Carbon', hex: '#0F1115' }],
      inStock: totalQty > 0,
      inventoryQuantity: totalQty,
      stockBySize: cleanSizeStock,
      stockFloor: safeFloor,
      stockCeiling: safeCeiling,
      weightGsm: Number(newGsm) || 100,
      fabricSpecs: {
        composition: newComposition,
        treatment: 'Coldblack® UV Reflector & Anti-Odor Silver Ion',
        seamType: newSeamType,
        breathabilityRating: newBreathability,
      },
      athleteFitNotes: newFitNotes,
      featured: false,
    });

    setNewTitle('');
    setNewTagline('');
    setNewDescription('');
    setNewCategory('Offside Sportswear');
    setNewSizingType('apparel_alpha');
    setSizingManuallyChanged(false);
    setNewSizes(['XS', 'S', 'M', 'L', 'XL']);
    setNewCustomSizeInput('');
    setIsCreatingProduct(false);
    setProductsSubView('inventory');
  };

  const getDispatchDraft = (order: CustomerOrderRecord) =>
    dispatchDrafts[order.orderNumber] || {
      courier:
        order.dispatchCourier ||
        (order.shippingMethod === 'express'
          ? 'DHL Express Athlete Priority'
          : 'Carbon-Neutral Ground Fleet'),
      trackingNumber:
        order.trackingNumber || `DHL-EXP-${order.orderNumber.replace('OF-', '')}902-INT`,
      notes: order.dispatchNotes || '',
      deductStock: !order.stockDeducted,
    };

  const updateDispatchDraft = (
    order: CustomerOrderRecord,
    patch: Partial<{ courier: string; trackingNumber: string; notes: string; deductStock: boolean }>
  ) => {
    const current = getDispatchDraft(order);
    setDispatchDrafts((prev) => ({
      ...prev,
      [order.orderNumber]: { ...current, ...patch },
    }));
  };

  const handleDispatchAction = async (order: CustomerOrderRecord, nextStatus: OrderStatus) => {
    const draft = getDispatchDraft(order);
    setDispatchingOrderNum(order.orderNumber);
    try {
      await onDispatchOrder({
        order,
        nextStatus,
        courier: draft.courier,
        trackingNumber: draft.trackingNumber,
        dispatchNotes: draft.notes,
        deductStock: draft.deductStock,
      });
    } finally {
      setDispatchingOrderNum(null);
    }
  };

  const handleDownloadOrderInvoice = async (order: CustomerOrderRecord) => {
    setDownloadingInvoiceFor(order.orderNumber);
    try {
      if (order.source === 'server' && authToken) {
        const res = await fetchOrderInvoiceOnServerApi(authToken, order.orderNumber);
        await downloadSalesOrderInvoicePdf(
          buildInvoiceFromPersistedInvoice(res.invoice, res.shipping)
        );
        return;
      }

      let shipping = shippingByOrder[order.orderNumber] ?? null;
      if (!shipping) {
        try {
          shipping = await getOrderShippingDetailsFromFirestore(order.orderNumber);
        } catch {
          shipping = null;
        }
      }

      try {
        const fsInvoice = await getInvoiceByOrderNumberFromFirestore(order.orderNumber);
        if (fsInvoice) {
          await downloadSalesOrderInvoicePdf(
            buildInvoiceFromPersistedInvoice(fsInvoice, shipping)
          );
          return;
        }
      } catch {
        // Fallback to server API or order record
      }

      if (authToken) {
        try {
          const res = await fetchOrderInvoiceOnServerApi(authToken, order.orderNumber);
          await downloadSalesOrderInvoicePdf(
            buildInvoiceFromPersistedInvoice(res.invoice, res.shipping || shipping)
          );
          return;
        } catch {
          // Fallback to order record below
        }
      }

      await downloadSalesOrderInvoicePdf(
        buildInvoiceFromOrderRecord(order, shipping, commerceConfig)
      );
    } catch (err) {
      console.error('Invoice PDF download failed:', err);
    } finally {
      setDownloadingInvoiceFor(null);
    }
  };

  const handleRunAuditClick = async () => {
    setIsAuditing(true);
    setAuditNotice(null);
    try {
      const res = await onRunCatalogAudit();
      if (res && res.message) {
        setAuditNotice(res.message);
      } else {
        setAuditNotice(`Verified ${products.length} catalog SKUs in internal commerce ledger.`);
      }
    } finally {
      setIsAuditing(false);
    }
  };

  const handleSaveCommerceSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveCommerceConfig({
      ...commerceConfig,
      storeName: storeNameDraft.trim() || 'Offside Apparell',
      currency: currencyDraft,
      taxRatePercent: Math.max(0, Math.min(30, Number(taxRateDraft) || 0)),
      expressShippingFee: Math.max(0, Math.min(500, Number(expressFeeDraft) || 0)),
      standardShippingFee: Math.max(0, Math.min(500, Number(standardFeeDraft) || 0)),
      freeShippingThreshold: Math.max(0, Math.min(5000, Number(freeThresholdDraft) || 0)),
      autoDeductStock: Boolean(autoDeductDraft),
    });
    setCommerceSavedNotice(true);
    setTimeout(() => setCommerceSavedNotice(false), 2500);
  };

  const breadcrumbTrail = (): { section: string; detail?: string } => {
    if (activeTab === 'home') return { section: 'Home' };
    if (activeTab === 'dispatch') {
      return {
        section: 'Orders',
        detail: dispatchFilter === 'All' ? 'All orders' : dispatchFilter,
      };
    }
    if (activeTab === 'products') {
      return {
        section: 'Products',
        detail: isCreatingProduct
          ? 'Add product'
          : productsSubView === 'collections'
          ? 'Collections'
          : 'Inventory',
      };
    }
    if (activeTab === 'stock') return { section: 'Products', detail: 'Stock & alarms' };
    if (activeTab === 'staff') {
      return {
        section: isSuperuser ? 'Users & Staff' : 'Signed-up Users',
        detail:
          staffSubView === 'users' || !isSuperuser
            ? 'All users'
            : staffSubView === 'profiles'
            ? 'Rights profiles'
            : staffSubView === 'create'
            ? 'Add staff'
            : 'Team directory',
      };
    }
    if (activeTab === 'discounts') return { section: 'Discounts', detail: 'Promotions & markdowns' };
    if (activeTab === 'integrations') {
      return {
        section: 'Commerce Core',
        detail:
          commerceSubView === 'pricing'
            ? 'Pricing & shipping'
            : commerceSubView === 'woocommerce'
            ? 'WooCommerce'
            : commerceSubView === 'logs'
            ? 'Audit log'
            : 'Configuration',
      };
    }
    return { section: 'Analytics', detail: 'Inventory & fulfillment' };
  };

  const crumbs = breadcrumbTrail();
  const isProductsGroupActive = activeTab === 'products' || activeTab === 'stock';

  const navItemClass = (active: boolean) =>
    `w-auto sm:w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-[13.5px] tracking-[-0.01em] transition-all duration-150 cursor-pointer shrink-0 whitespace-nowrap ${
      active
        ? 'bg-gradient-to-b from-[#323236] to-[#26262a] text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.4)]'
        : 'text-[#d4d4d8] font-medium hover:bg-[#1b1b1e] hover:text-white'
    }`;

  const subNavClass = (active: boolean) =>
    `w-full text-left pl-10 pr-3 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer whitespace-nowrap truncate ${
      active
        ? 'text-white font-medium bg-[#1d1d21]'
        : 'text-[#9a9aa0] hover:text-white hover:bg-[#17171a]'
    }`;

  const panelCardClass = 'bg-[#1f1f23] border border-[#2c2c31] rounded-xl';
  const inputClass =
    'w-full bg-[#141416] border border-[#303036] focus:border-[#71717a] focus:outline-none rounded-lg text-[#f4f4f5] px-3 py-2 text-xs transition-colors';
  const primaryBtnClass =
    'px-4 py-2 bg-white hover:bg-[#e4e4e7] text-[#111113] font-semibold rounded-lg text-xs transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0';
  const secondaryBtnClass =
    'px-3.5 py-2 bg-[#27272c] hover:bg-[#323238] text-[#f4f4f5] border border-[#38383f] font-medium rounded-lg text-xs transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0';

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5">
      <div
        className="relative bg-[#161618] border border-[#2a2a2e] rounded-2xl w-full max-w-[1400px] h-[92vh] max-h-[94vh] overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.75)] flex flex-col font-sans text-[#e4e4e7]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Admin Workspace Header (3-Zone Clean Bar) */}
        <header className="px-5 py-3 bg-[#111113] border-b border-[#242427] flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/Logo_c65ddf9c.png"
                alt="Offside Apparell Logo"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="font-semibold text-white whitespace-nowrap shrink-0">Offside HQ</span>
              <ChevronRight className="w-3.5 h-3.5 text-[#71717a] shrink-0" />
              <span className="text-[#d4d4d8] font-medium whitespace-nowrap shrink-0">
                {crumbs.section}
              </span>
              {crumbs.detail && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-[#71717a] shrink-0" />
                  <span className="text-[#a1a1aa] truncate">{crumbs.detail}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden md:inline-block text-xs text-[#9a9aa0] whitespace-nowrap">
              {isSuperuser
                ? `Superuser · @${sessionAccount?.username}`
                : sessionAccount?.role === 'staff'
                ? `@${sessionAccount.username} · ${sessionAccount.rightsProfileName || 'Staff'}`
                : 'Authorized Admin'}
            </span>

            <button
              onClick={onLogout}
              className="px-3 py-1.5 bg-[#1b1b1f] hover:bg-[#27272c] text-[#d4d4d8] hover:text-white border border-[#2e2e33] rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 text-[#9a9aa0]" />
              <span>Log out</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#9a9aa0] hover:text-white hover:bg-[#1d1d21] transition-colors cursor-pointer"
              aria-label="Close Admin Panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Split: Left Dark Charcoal Sidebar + Right Workspace */}
        <div className="flex flex-col sm:flex-row flex-1 min-h-0 overflow-hidden">
          <aside
            aria-label="Admin Dashboard Navigation"
            className="w-full sm:w-56 lg:w-60 shrink-0 border-b sm:border-b-0 sm:border-r border-[#242427] bg-[#111113] p-2.5 flex flex-row sm:flex-col gap-0.5 overflow-x-auto sm:overflow-y-auto"
          >
            {/* Home */}
            {allowedTabs.includes('home') && (
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className={`${navItemClass(activeTab === 'home')} ${
                  activeTab !== 'home' ? 'bg-[#171719]' : ''
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Home
                    strokeWidth={1.75}
                    className={`w-[18px] h-[18px] shrink-0 ${
                      activeTab === 'home' ? 'text-white' : 'text-[#8e8e93]'
                    }`}
                  />
                  <span className="truncate">Home</span>
                </span>
              </button>
            )}

            {/* Orders */}
            {canViewDispatch && (
              <div>
                <button
                  type="button"
                  onClick={() => setActiveTab('dispatch')}
                  className={navItemClass(activeTab === 'dispatch')}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Inbox
                      strokeWidth={1.75}
                      className={`w-[18px] h-[18px] shrink-0 ${
                        activeTab === 'dispatch' ? 'text-white' : 'text-[#8e8e93]'
                      }`}
                    />
                    <span className="truncate">Orders</span>
                  </span>
                  {pendingOrdersCount > 0 && (
                    <span className="text-xs font-mono tabular-nums text-[#a1a1aa]">
                      {pendingOrdersCount}
                    </span>
                  )}
                </button>

                {activeTab === 'dispatch' && (
                  <div className="hidden sm:flex flex-col mt-0.5 mb-1.5 space-y-0.5">
                    {(['All', 'Confirmed', 'Preparing Shipment', 'Dispatched', 'Delivered'] as const).map(
                      (statusOpt) => (
                        <button
                          key={statusOpt}
                          type="button"
                          onClick={() => setDispatchFilter(statusOpt)}
                          className={subNavClass(dispatchFilter === statusOpt)}
                        >
                          {statusOpt === 'All' ? 'All orders' : statusOpt}
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Products (With Nested Sub-Navigation matching reference style) */}
            {(canManageCatalog || canViewStock) && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    if (canManageCatalog) {
                      setActiveTab('products');
                      setProductsSubView('inventory');
                      setIsCreatingProduct(false);
                    } else {
                      setActiveTab('stock');
                    }
                  }}
                  className={navItemClass(isProductsGroupActive)}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Tag
                      strokeWidth={1.75}
                      className={`w-[18px] h-[18px] shrink-0 ${
                        isProductsGroupActive ? 'text-white' : 'text-[#8e8e93]'
                      }`}
                    />
                    <span className="truncate">Products</span>
                  </span>
                </button>

                {isProductsGroupActive && (
                  <div className="hidden sm:flex flex-col mt-0.5 mb-1.5 space-y-0.5">
                    {canManageCatalog && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('products');
                            setProductsSubView('collections');
                            setIsCreatingProduct(false);
                          }}
                          className={subNavClass(
                            activeTab === 'products' && productsSubView === 'collections' && !isCreatingProduct
                          )}
                        >
                          Collections
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('products');
                            setProductsSubView('inventory');
                            setIsCreatingProduct(false);
                            setInventoryCategoryFilter('all');
                          }}
                          className={subNavClass(
                            activeTab === 'products' && productsSubView === 'inventory' && !isCreatingProduct
                          )}
                        >
                          Inventory
                        </button>
                      </>
                    )}

                    {canViewStock && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('stock');
                          setIsCreatingProduct(false);
                        }}
                        className={subNavClass(activeTab === 'stock')}
                      >
                        Stock &amp; alarms
                      </button>
                    )}

                    {canManageCatalog && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('products');
                          setProductsSubView('add');
                          setEditingProduct(null);
                          setIsCreatingProduct(true);
                        }}
                        className={subNavClass(activeTab === 'products' && isCreatingProduct)}
                      >
                        Add product
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Signed-up Users & Staff */}
            {allowedTabs.includes('staff') && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('staff');
                    setStaffSubView('users');
                  }}
                  className={navItemClass(activeTab === 'staff')}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Users
                      strokeWidth={1.75}
                      className={`w-[18px] h-[18px] shrink-0 ${
                        activeTab === 'staff' ? 'text-white' : 'text-[#8e8e93]'
                      }`}
                    />
                    <span className="truncate">{isSuperuser ? 'Users & Staff' : 'Signed-up Users'}</span>
                  </span>
                </button>

                {activeTab === 'staff' && (
                  <div className="hidden sm:flex flex-col mt-0.5 mb-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => setStaffSubView('users')}
                      className={subNavClass(staffSubView === 'users')}
                    >
                      All users
                    </button>
                    {isSuperuser && (
                      <>
                        <button
                          type="button"
                          onClick={() => setStaffSubView('directory')}
                          className={subNavClass(staffSubView === 'directory')}
                        >
                          Team directory
                        </button>
                        <button
                          type="button"
                          onClick={() => setStaffSubView('profiles')}
                          className={subNavClass(staffSubView === 'profiles')}
                        >
                          Rights profiles
                        </button>
                        <button
                          type="button"
                          onClick={() => setStaffSubView('create')}
                          className={subNavClass(staffSubView === 'create')}
                        >
                          Provision staff
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Discounts */}
            {canManageIntegrations && (
              <button
                type="button"
                onClick={() => setActiveTab('discounts')}
                className={navItemClass(activeTab === 'discounts')}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <BadgePercent
                    strokeWidth={1.75}
                    className={`w-[18px] h-[18px] shrink-0 ${
                      activeTab === 'discounts' ? 'text-white' : 'text-[#8e8e93]'
                    }`}
                  />
                  <span className="truncate">Discounts</span>
                </span>
              </button>
            )}

            {/* Commerce Core / Markets */}
            {canManageIntegrations && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('integrations');
                    setCommerceSubView('all');
                  }}
                  className={navItemClass(activeTab === 'integrations')}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Globe
                      strokeWidth={1.75}
                      className={`w-[18px] h-[18px] shrink-0 ${
                        activeTab === 'integrations' ? 'text-white' : 'text-[#8e8e93]'
                      }`}
                    />
                    <span className="truncate">Commerce Core</span>
                  </span>
                </button>

                {activeTab === 'integrations' && (
                  <div className="hidden sm:flex flex-col mt-0.5 mb-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => setCommerceSubView('all')}
                      className={subNavClass(commerceSubView === 'all')}
                    >
                      Overview &amp; audit
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommerceSubView('pricing')}
                      className={subNavClass(commerceSubView === 'pricing')}
                    >
                      Pricing &amp; shipping
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommerceSubView('woocommerce')}
                      className={subNavClass(commerceSubView === 'woocommerce')}
                    >
                      WooCommerce
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommerceSubView('logs')}
                      className={subNavClass(commerceSubView === 'logs')}
                    >
                      Audit ledger
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Analytics */}
            {allowedTabs.includes('analytics') && (
              <button
                type="button"
                onClick={() => setActiveTab('analytics')}
                className={navItemClass(activeTab === 'analytics')}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <BarChart2
                    strokeWidth={1.75}
                    className={`w-[18px] h-[18px] shrink-0 ${
                      activeTab === 'analytics' ? 'text-white' : 'text-[#8e8e93]'
                    }`}
                  />
                  <span className="truncate">Analytics</span>
                </span>
              </button>
            )}
          </aside>

          {/* Right Content Canvas */}
          <div className="bg-[#18181b] p-5 sm:p-7 overflow-y-auto flex-1 min-w-0">
            {/* ================= TAB: HOME OVERVIEW ================= */}
            {activeTab === 'home' && (
              <div className="space-y-6 max-w-6xl">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-semibold text-white tracking-tight">
                      Store overview
                    </h2>
                    <p className="text-xs text-[#a1a1aa] mt-0.5">
                      {commerceConfig.storeName} · {commerceConfig.currency} · {products.length} active SKUs
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {canManageCatalog && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('products');
                          setProductsSubView('add');
                          setIsCreatingProduct(true);
                        }}
                        className={primaryBtnClass}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add product</span>
                      </button>
                    )}
                    {canManageIntegrations && (
                      <button
                        type="button"
                        onClick={handleRunAuditClick}
                        disabled={isAuditing}
                        className={secondaryBtnClass}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isAuditing ? 'animate-spin' : ''}`} />
                        <span>{isAuditing ? 'Auditing...' : 'Run catalog audit'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {auditNotice && (
                  <div className="p-3 bg-[#1d281f] border border-emerald-700/40 rounded-xl text-emerald-200 text-xs flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{auditNotice}</span>
                  </div>
                )}

                {/* 4-Column KPI Row */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Inventory valuation</span>
                    <span className="text-2xl font-semibold text-white font-mono tabular-nums">
                      ${totalValuation.toLocaleString()}
                    </span>
                    <span className="text-[11px] text-[#71717a] block mt-1 font-mono tabular-nums">
                      {totalUnits} units in stock
                    </span>
                  </div>

                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Order revenue</span>
                    <span className="text-2xl font-semibold text-white font-mono tabular-nums">
                      ${totalOrderRevenue.toLocaleString()}
                    </span>
                    <span className="text-[11px] text-[#71717a] block mt-1 font-mono tabular-nums">
                      {orders.length} total orders
                    </span>
                  </div>

                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Awaiting dispatch</span>
                    <span
                      className={`text-2xl font-semibold font-mono tabular-nums ${
                        pendingOrdersCount > 0 ? 'text-amber-300' : 'text-white'
                      }`}
                    >
                      {pendingOrdersCount}
                    </span>
                    <span className="text-[11px] text-[#71717a] block mt-1 font-mono tabular-nums">
                      {dispatchedOrdersCount} dispatched · {deliveredOrdersCount} delivered
                    </span>
                  </div>

                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Stock threshold alerts</span>
                    <span
                      className={`text-2xl font-semibold font-mono tabular-nums ${
                        breachedProducts.length > 0 ? 'text-amber-300' : 'text-emerald-400'
                      }`}
                    >
                      {breachedProducts.length}
                    </span>
                    <span className="text-[11px] text-[#71717a] block mt-1 font-mono tabular-nums">
                      {unacknowledgedAlarms.length} unacknowledged alarms
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Recent Orders Feed */}
                  {canViewDispatch && (
                    <div className={`${panelCardClass} lg:col-span-7 overflow-hidden`}>
                      <div className="px-5 py-3.5 border-b border-[#2a2a2f] flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-white">Recent orders</h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('dispatch')}
                          className="text-xs text-[#a1a1aa] hover:text-white flex items-center gap-1 cursor-pointer"
                        >
                          <span>View all</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="divide-y divide-[#28282d]">
                        {orders.length === 0 ? (
                          <div className="p-8 text-center text-xs text-[#9a9aa0]">
                            No orders placed yet. Orders from Express Checkout will appear here.
                          </div>
                        ) : (
                          orders.slice(0, 5).map((ord) => (
                            <div
                              key={ord.orderNumber}
                              onClick={() => {
                                setActiveTab('dispatch');
                                setExpandedOrderNum(ord.orderNumber);
                              }}
                              className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-[#242429] transition-colors cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="font-mono font-semibold text-white">
                                    #{ord.orderNumber}
                                  </span>
                                  <span className="text-[#71717a]">·</span>
                                  <span
                                    className={
                                      ord.status === 'Delivered'
                                        ? 'text-emerald-400'
                                        : ord.status === 'Dispatched'
                                        ? 'text-sky-300'
                                        : 'text-amber-300'
                                    }
                                  >
                                    {ord.status}
                                  </span>
                                </div>
                                <p className="text-xs text-[#9a9aa0] truncate mt-0.5">
                                  {ord.items.map((it) => `${it.quantity}× ${it.title}`).join(', ')}
                                </p>
                              </div>
                              <div className="text-right shrink-0 font-mono tabular-nums">
                                <span className="text-xs font-semibold text-white block">
                                  ${ord.total}
                                </span>
                                <span className="text-[11px] text-[#71717a]">{ord.date}</span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {/* Stock Health Snapshot */}
                  <div
                    className={`${panelCardClass} ${
                      canViewDispatch ? 'lg:col-span-5' : 'lg:col-span-12'
                    } overflow-hidden`}
                  >
                    <div className="px-5 py-3.5 border-b border-[#2a2a2f] flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-white">Inventory alerts</h3>
                      {canViewStock && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('stock')}
                          className="text-xs text-[#a1a1aa] hover:text-white flex items-center gap-1 cursor-pointer"
                        >
                          <span>Manage stock</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="divide-y divide-[#28282d]">
                      {breachedProducts.length === 0 ? (
                        <div className="p-8 text-center text-xs text-[#9a9aa0]">
                          All products are currently within Floor and Ceiling thresholds.
                        </div>
                      ) : (
                        breachedProducts.slice(0, 5).map((p) => {
                          const h = evaluateProductStockHealth(p);
                          return (
                            <div
                              key={p.id}
                              className="px-5 py-3 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-white truncate">{p.title}</p>
                                <p className="text-[11px] text-[#9a9aa0]">
                                  {p.category} · Floor {h.floor} / Ceiling {h.ceiling}
                                </p>
                              </div>
                              <span
                                className={`text-xs font-mono tabular-nums shrink-0 ${
                                  h.state === 'OUT_OF_STOCK'
                                    ? 'text-rose-400'
                                    : h.state === 'ABOVE_CEILING'
                                    ? 'text-sky-300'
                                    : 'text-amber-300'
                                }`}
                              >
                                {h.totalStock} units
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>

                {/* MySQL Database Environment Overview */}
                <div className={`${panelCardClass} p-5 space-y-4`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-[#27272c] border border-[#38383f] flex items-center justify-center shrink-0">
                        <Database className="w-4 h-4 text-emerald-400" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-white">
                          MySQL Database Environment
                        </h3>
                        <p className="text-[11px] text-[#9a9aa0] font-mono">
                          {dbStats?.engine || 'SQLite local vault (MySQL ready)'}
                          {dbStats?.mysql?.configured && dbStats.mysql.host
                            ? ` · ${dbStats.mysql.host}/${dbStats.mysql.database || ''}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const token = await resolveOpsToken();
                          if (!token) return;
                          setMysqlBusyAction('test');
                          setDbNotice(null);
                          setDbError(null);
                          try {
                            const res = await syncMysqlDatabaseApi(token, 'test');
                            setDbStats(res.stats);
                            if (res.ok) {
                              setDbNotice(res.message || 'Connected to MySQL.');
                            } else {
                              setDbError(res.message || 'Could not reach MySQL.');
                              setShowMysqlForm(true);
                            }
                          } catch (err) {
                            setDbError(err instanceof Error ? err.message : 'MySQL connection test failed.');
                          } finally {
                            setMysqlBusyAction(null);
                          }
                        }}
                        disabled={mysqlBusyAction !== null}
                        className={secondaryBtnClass}
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${mysqlBusyAction === 'test' ? 'animate-spin' : ''}`}
                        />
                        <span>{mysqlBusyAction === 'test' ? 'Testing...' : 'Test MySQL'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowMysqlForm((prev) => !prev)}
                        className={secondaryBtnClass}
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>{showMysqlForm ? 'Hide Connection' : 'Configure MySQL'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void loadDatabaseStats()}
                        disabled={isLoadingDbStats}
                        className={secondaryBtnClass}
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${isLoadingDbStats ? 'animate-spin' : ''}`}
                        />
                        <span>Refresh</span>
                      </button>
                    </div>
                  </div>

                  {/* Connection Status Pill */}
                  <div
                    className={`p-2.5 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
                      dbStats?.mysql?.status === 'connected'
                        ? 'bg-[#162018] border-emerald-700/40 text-emerald-200'
                        : dbStats?.mysql?.status === 'error'
                          ? 'bg-[#2a1717] border-red-700/40 text-red-200'
                          : 'bg-[#221d14] border-amber-700/40 text-amber-200'
                    }`}
                  >
                    <span>
                      MySQL status:{' '}
                      <span className="font-semibold">
                        {dbStats?.mysql?.status === 'connected'
                          ? 'Connected'
                          : dbStats?.mysql?.status === 'connecting'
                            ? 'Connecting...'
                            : dbStats?.mysql?.status === 'error'
                              ? 'Connection error'
                              : 'Not configured (using fresh local SQLite cache until MySQL host is added)'}
                      </span>
                    </span>
                    {dbStats?.mysql?.lastSyncedAt && (
                      <span className="font-mono text-[11px] opacity-80">
                        Last sync: {new Date(dbStats.mysql.lastSyncedAt).toLocaleString()}
                      </span>
                    )}
                  </div>

                  {dbStats?.mysql?.lastError && (
                    <div className="p-2.5 rounded-lg border bg-[#2a1717] border-red-700/40 text-red-200 text-xs font-mono">
                      {dbStats.mysql.lastError}
                    </div>
                  )}

                  {/* MySQL Setup Form */}
                  {(showMysqlForm || !dbStats?.mysql?.configured) && (
                    <div className="p-4 rounded-xl bg-[#18181b] border border-[#2c2c31] space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          Connect a MySQL / MariaDB database
                        </span>
                        <span className="text-[11px] text-[#71717a] font-mono">
                          Or set MYSQL_HOST, MYSQL_DATABASE, MYSQL_USER, MYSQL_PASSWORD env vars
                        </span>
                      </div>

                      <div>
                        <label className="block text-[11px] text-[#a1a1aa] mb-1">
                          Connection string (optional shortcut)
                        </label>
                        <input
                          type="text"
                          value={mysqlUrlDraft}
                          onChange={(e) => setMysqlUrlDraft(e.target.value)}
                          placeholder="mysql://username:password@host:3306/database_name"
                          className={`${inputClass} font-mono`}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                        <div className="lg:col-span-2">
                          <label className="block text-[11px] text-[#a1a1aa] mb-1">Host</label>
                          <input
                            type="text"
                            value={mysqlHostDraft}
                            onChange={(e) => setMysqlHostDraft(e.target.value)}
                            placeholder="e.g. localhost or db.example.com"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#a1a1aa] mb-1">Port</label>
                          <input
                            type="number"
                            value={mysqlPortDraft}
                            onChange={(e) => setMysqlPortDraft(e.target.value)}
                            placeholder="3306"
                            className={`${inputClass} font-mono`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#a1a1aa] mb-1">Database</label>
                          <input
                            type="text"
                            value={mysqlDbDraft}
                            onChange={(e) => setMysqlDbDraft(e.target.value)}
                            placeholder="offside_db"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#a1a1aa] mb-1">Username</label>
                          <input
                            type="text"
                            value={mysqlUserDraft}
                            onChange={(e) => setMysqlUserDraft(e.target.value)}
                            placeholder="db_user"
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                        <div>
                          <label className="block text-[11px] text-[#a1a1aa] mb-1">Password</label>
                          <input
                            type="password"
                            value={mysqlPasswordDraft}
                            onChange={(e) => setMysqlPasswordDraft(e.target.value)}
                            placeholder="Database password"
                            className={inputClass}
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={mysqlBusyAction !== null}
                            onClick={async () => {
                              const token = await resolveOpsToken();
                              if (!token) return;
                              setMysqlBusyAction('save');
                              setDbNotice(null);
                              setDbError(null);
                              try {
                                const payload = mysqlUrlDraft.trim()
                                  ? mysqlUrlDraft.trim()
                                  : {
                                      host: mysqlHostDraft.trim(),
                                      port: Number(mysqlPortDraft) || 3306,
                                      database: mysqlDbDraft.trim(),
                                      username: mysqlUserDraft.trim(),
                                      password: mysqlPasswordDraft,
                                    };
                                const res = await saveMysqlConnectionStringApi(token, payload);
                                setDbStats(res.stats);
                                if (res.ok) {
                                  setDbNotice(res.message);
                                  setMysqlPasswordDraft('');
                                  setShowMysqlForm(false);
                                } else {
                                  setDbError(res.message);
                                }
                              } catch (err) {
                                setDbError(
                                  err instanceof Error ? err.message : 'Unable to save MySQL connection.'
                                );
                              } finally {
                                setMysqlBusyAction(null);
                              }
                            }}
                            className={primaryBtnClass}
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span>{mysqlBusyAction === 'save' ? 'Connecting...' : 'Save & connect'}</span>
                          </button>
                          {dbStats?.mysql?.source === 'saved' && (
                            <button
                              type="button"
                              disabled={mysqlBusyAction !== null}
                              onClick={async () => {
                                const token = await resolveOpsToken();
                                if (!token) return;
                                setMysqlBusyAction('clear');
                                setDbNotice(null);
                                setDbError(null);
                                try {
                                  const res = await clearMysqlConnectionStringApi(token);
                                  setDbStats(res.stats);
                                  setDbNotice(res.message);
                                } catch (err) {
                                  setDbError(
                                    err instanceof Error ? err.message : 'Unable to clear saved MySQL link.'
                                  );
                                } finally {
                                  setMysqlBusyAction(null);
                                }
                              }}
                              className={secondaryBtnClass}
                            >
                              <span>Clear saved link</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Table Counts */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs">
                    <div className="p-2.5 bg-[#141416] border border-[#2c2c31] rounded-lg">
                      <span className="text-[11px] text-[#71717a] block">Products</span>
                      <span className="font-mono font-semibold text-white text-sm tabular-nums">
                        {dbStats?.tableCounts.products ?? products.length}
                      </span>
                    </div>
                    <div className="p-2.5 bg-[#141416] border border-[#2c2c31] rounded-lg">
                      <span className="text-[11px] text-[#71717a] block">Orders</span>
                      <span className="font-mono font-semibold text-white text-sm tabular-nums">
                        {dbStats?.tableCounts.orders ?? orders.length}
                      </span>
                    </div>
                    <div className="p-2.5 bg-[#141416] border border-[#2c2c31] rounded-lg">
                      <span className="text-[11px] text-[#71717a] block">Invoices</span>
                      <span className="font-mono font-semibold text-white text-sm tabular-nums">
                        {dbStats?.tableCounts.invoices ?? 0}
                      </span>
                    </div>
                    <div className="p-2.5 bg-[#141416] border border-[#2c2c31] rounded-lg">
                      <span className="text-[11px] text-[#71717a] block">Accounts</span>
                      <span className="font-mono font-semibold text-white text-sm tabular-nums">
                        {dbStats?.tableCounts.users ?? 0}
                      </span>
                    </div>
                    <div className="p-2.5 bg-[#141416] border border-[#2c2c31] rounded-lg">
                      <span className="text-[11px] text-[#71717a] block">Profiles</span>
                      <span className="font-mono font-semibold text-white text-sm tabular-nums">
                        {dbStats?.tableCounts.customerProfiles ?? 0}
                      </span>
                    </div>
                    <div className="p-2.5 bg-[#141416] border border-[#2c2c31] rounded-lg">
                      <span className="text-[11px] text-[#71717a] block">Paynow</span>
                      <span className="font-mono font-semibold text-white text-sm tabular-nums">
                        {dbStats?.tableCounts.paynowTransactions ?? 0}
                      </span>
                    </div>
                    <div className="p-2.5 bg-[#141416] border border-[#2c2c31] rounded-lg">
                      <span className="text-[11px] text-[#71717a] block">Alarms</span>
                      <span className="font-mono font-semibold text-white text-sm tabular-nums">
                        {dbStats?.tableCounts.stockAlarms ?? stockAlarms.length}
                      </span>
                    </div>
                    <div className="p-2.5 bg-[#141416] border border-[#2c2c31] rounded-lg">
                      <span className="text-[11px] text-[#71717a] block">Audit logs</span>
                      <span className="font-mono font-semibold text-white text-sm tabular-nums">
                        {dbStats?.tableCounts.syncLogs ?? syncLogs.length}
                      </span>
                    </div>
                  </div>

                  {/* Sync, Export & Fresh Reset Controls */}
                  <div className="pt-2 border-t border-[#2a2a2f] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={mysqlBusyAction !== null || !dbStats?.mysql?.configured}
                        onClick={async () => {
                          const token = await resolveOpsToken();
                          if (!token) return;
                          setMysqlBusyAction('push');
                          setDbNotice(null);
                          setDbError(null);
                          try {
                            const res = await syncMysqlDatabaseApi(token, 'push');
                            setDbStats(res.stats);
                            setDbNotice(`Pushed ${res.pushedRows ?? 0} rows to MySQL.`);
                          } catch (err) {
                            setDbError(err instanceof Error ? err.message : 'Push to MySQL failed.');
                          } finally {
                            setMysqlBusyAction(null);
                          }
                        }}
                        className={secondaryBtnClass}
                      >
                        <ArrowUpFromLine className="w-3.5 h-3.5" />
                        <span>{mysqlBusyAction === 'push' ? 'Pushing...' : 'Push to MySQL'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={mysqlBusyAction !== null || !dbStats?.mysql?.configured}
                        onClick={async () => {
                          const token = await resolveOpsToken();
                          if (!token) return;
                          setMysqlBusyAction('pull');
                          setDbNotice(null);
                          setDbError(null);
                          try {
                            const res = await syncMysqlDatabaseApi(token, 'pull');
                            setDbStats(res.stats);
                            setDbNotice(`Pulled ${res.pulledRows ?? 0} rows from MySQL.`);
                            if (onStoreOverlayUpdated) await onStoreOverlayUpdated();
                          } catch (err) {
                            setDbError(err instanceof Error ? err.message : 'Pull from MySQL failed.');
                          } finally {
                            setMysqlBusyAction(null);
                          }
                        }}
                        className={secondaryBtnClass}
                      >
                        <ArrowDownToLine className="w-3.5 h-3.5" />
                        <span>{mysqlBusyAction === 'pull' ? 'Pulling...' : 'Pull from MySQL'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isExportingDb !== null}
                        onClick={async () => {
                          const token = await resolveOpsToken();
                          if (!token) return;
                          setIsExportingDb('sql');
                          setDbNotice(null);
                          setDbError(null);
                          try {
                            await downloadDatabaseExportApi(token, 'sql');
                            setDbNotice('Downloaded fresh MySQL dump (offside.sql).');
                          } catch (err) {
                            setDbError(err instanceof Error ? err.message : 'Unable to export SQL dump.');
                          } finally {
                            setIsExportingDb(null);
                          }
                        }}
                        className={secondaryBtnClass}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isExportingDb === 'sql' ? 'Preparing...' : 'Export MySQL .sql'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isExportingDb !== null}
                        onClick={async () => {
                          const token = await resolveOpsToken();
                          if (!token) return;
                          setIsExportingDb('db');
                          setDbNotice(null);
                          setDbError(null);
                          try {
                            await downloadDatabaseExportApi(token, 'db');
                            setDbNotice('Downloaded SQLite backup (offside.db).');
                          } catch (err) {
                            setDbError(err instanceof Error ? err.message : 'Unable to export backup.');
                          } finally {
                            setIsExportingDb(null);
                          }
                        }}
                        className={secondaryBtnClass}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isExportingDb === 'db' ? 'Preparing...' : 'Export .db'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={mysqlBusyAction !== null}
                      onClick={() => setShowResetConfirm((prev) => !prev)}
                      className="px-3 py-1.5 rounded-lg border border-red-700/50 bg-red-950/40 hover:bg-red-900/50 text-red-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Reset database afresh</span>
                    </button>
                  </div>

                  {showResetConfirm && (
                    <div className="p-3.5 rounded-xl bg-[#2a1717] border border-red-700/50 text-xs text-red-100 space-y-2.5">
                      <p className="font-semibold">
                        This clears catalog products, orders, invoices, alarms, and logs in the local database (and connected MySQL server).
                      </p>
                      <label className="flex items-center gap-2 text-red-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={preserveAccountsOnReset}
                          onChange={(e) => setPreserveAccountsOnReset(e.target.checked)}
                          className="accent-red-500 rounded"
                        />
                        <span>Keep existing superuser, staff, and customer accounts</span>
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={mysqlBusyAction !== null}
                          onClick={async () => {
                            const token = await resolveOpsToken();
                            if (!token) return;
                            setMysqlBusyAction('reset');
                            setDbNotice(null);
                            setDbError(null);
                            try {
                              const res = await resetServerDatabaseApi(token, {
                                preserveAccounts: preserveAccountsOnReset,
                              });
                              setDbStats(res.stats);
                              setDbNotice(res.message);
                              setShowResetConfirm(false);
                              if (onStoreOverlayUpdated) await onStoreOverlayUpdated();
                            } catch (err) {
                              setDbError(
                                err instanceof Error ? err.message : 'Unable to reset database.'
                              );
                            } finally {
                              setMysqlBusyAction(null);
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {mysqlBusyAction === 'reset' ? 'Resetting...' : 'Confirm fresh reset'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowResetConfirm(false)}
                          className={secondaryBtnClass}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {dbNotice && (
                    <div className="p-2.5 bg-[#1d281f] border border-emerald-700/40 rounded-lg text-emerald-200 text-xs">
                      {dbNotice}
                    </div>
                  )}
                  {dbError && (
                    <div className="p-2.5 bg-[#2a1717] border border-red-700/40 rounded-lg text-red-200 text-xs">
                      {dbError}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ================= TAB: STOCK MANAGEMENT & ALARMS ================= */}
            {activeTab === 'stock' && canViewStock && (
              <div className="space-y-5 max-w-6xl">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-semibold text-white tracking-tight">
                      Stock &amp; alarms
                    </h2>
                    <p className="text-xs text-[#a1a1aa] mt-0.5">
                      Monitor per-size garment availability and Floor/Ceiling threshold alerts.
                    </p>
                  </div>

                  {(canEditStock || canManageCatalog) && (
                    <div className="flex items-center gap-2 shrink-0">
                      {canEditStock && (
                        <button
                          type="button"
                          onClick={() => onBatchRestock(20)}
                          className={secondaryBtnClass}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Restock low (+20)</span>
                        </button>
                      )}
                      {canManageCatalog && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('products');
                            setProductsSubView('add');
                            setIsCreatingProduct(true);
                          }}
                          className={primaryBtnClass}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add product</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {!canEditStock && (
                  <div className="p-3 bg-[#1f1f23] border border-amber-600/40 rounded-xl text-amber-200 text-xs flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      Read-only mode: Your rights profile ({sessionAccount?.rightsProfileName}) permits viewing stock levels and alarms without editing quantities.
                    </span>
                  </div>
                )}

                {/* Summary KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Warehouse units</span>
                    <span className="text-2xl font-semibold font-mono text-white tabular-nums">
                      {totalUnits}
                    </span>
                    <span className="text-[11px] text-[#71717a] block mt-0.5">Across all sizes</span>
                  </div>

                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Threshold breaches</span>
                    <span
                      className={`text-2xl font-semibold font-mono tabular-nums ${
                        breachedProducts.length > 0 ? 'text-amber-300' : 'text-emerald-400'
                      }`}
                    >
                      {breachedProducts.length}
                    </span>
                    <span className="text-[11px] text-[#71717a] block mt-0.5">
                      Floor or ceiling alerts
                    </span>
                  </div>

                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Active alarms</span>
                    <span className="text-2xl font-semibold font-mono text-amber-300 tabular-nums">
                      {unacknowledgedAlarms.length}
                    </span>
                    <span className="text-[11px] text-[#71717a] block mt-0.5">
                      {stockAlarms.length} total alarm logs
                    </span>
                  </div>

                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Inventory valuation</span>
                    <span className="text-2xl font-semibold font-mono text-white tabular-nums">
                      ${totalValuation.toLocaleString()}
                    </span>
                    <span className="text-[11px] text-[#71717a] block mt-0.5">
                      Retail value equivalent
                    </span>
                  </div>
                </div>

                {/* Alarm Center */}
                <div className={`${panelCardClass} p-5 space-y-3`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <BellRing className="w-4 h-4 text-amber-400 shrink-0" />
                      <div>
                        <h3 className="text-sm font-semibold text-white">
                          Floor &amp; Ceiling Alarm Center
                        </h3>
                        <p className="text-xs text-[#9a9aa0]">
                          Alerts fire automatically when product totals cross your configured bounds.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-[#9a9aa0] shrink-0">Notify email:</span>
                      <input
                        type="email"
                        value={alarmRecipientEmail}
                        onChange={(e) => setAlarmRecipientEmail(e.target.value)}
                        className="bg-[#141416] border border-[#303036] text-white px-2.5 py-1.5 rounded-lg text-xs font-mono focus:outline-none focus:border-[#71717a] w-52"
                        placeholder="ops-alerts@offside.com"
                      />
                    </div>
                  </div>

                  {stockAlarms.length === 0 && breachedProducts.length === 0 ? (
                    <div className="p-3 bg-[#18181b] border border-[#2a2a2f] rounded-lg text-xs text-[#a1a1aa] flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-emerald-400" />
                      <span>All warehouse SKUs are within Floor and Ceiling bounds.</span>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#2a2a2f] border border-[#2a2a2f] rounded-lg bg-[#18181b] max-h-52 overflow-y-auto">
                      {stockAlarms.slice(0, 8).map((alarm) => (
                        <div
                          key={alarm.id}
                          className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                            alarm.acknowledged ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-[11px] font-medium ${
                                  alarm.alarmType === 'OUT_OF_STOCK'
                                    ? 'text-rose-400'
                                    : alarm.alarmType === 'ABOVE_CEILING'
                                    ? 'text-sky-300'
                                    : 'text-amber-300'
                                }`}
                              >
                                {alarm.alarmType.replace(/_/g, ' ')}
                              </span>
                              <span className="text-[#52525b]">·</span>
                              <span className="text-white font-medium">{alarm.productTitle}</span>
                              <span className="text-[#52525b]">·</span>
                              <span className="text-[#9a9aa0] font-mono text-[11px]">
                                {alarm.recipientEmail}
                              </span>
                            </div>
                            <p className="text-xs text-[#a1a1aa]">{alarm.message}</p>
                          </div>

                          {canEditStock && (
                            <div className="flex items-center gap-2 shrink-0">
                              {!alarm.acknowledged ? (
                                <button
                                  type="button"
                                  onClick={() => onAcknowledgeAlarm(alarm.id)}
                                  className="px-2.5 py-1 bg-[#27272c] hover:bg-[#323238] text-white border border-[#38383f] rounded-md text-xs font-medium cursor-pointer"
                                >
                                  Acknowledge
                                </button>
                              ) : (
                                <span className="text-xs text-[#71717a] px-2">Acknowledged</span>
                              )}
                              <button
                                type="button"
                                onClick={() => onDeleteAlarm(alarm.id)}
                                className="p-1 text-[#71717a] hover:text-rose-400 cursor-pointer"
                                title="Remove alarm"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Filter Toolbar */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#71717a]" />
                    <input
                      type="text"
                      value={stockSearch}
                      onChange={(e) => setStockSearch(e.target.value)}
                      placeholder="Filter by SKU or title..."
                      className="w-full bg-[#141416] border border-[#2c2c31] rounded-lg text-white pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-[#71717a]"
                    />
                  </div>

                  <select
                    value={stockStatusFilter}
                    onChange={(e) =>
                      setStockStatusFilter(
                        e.target.value as 'all' | 'below_floor' | 'above_ceiling' | 'out' | 'ok'
                      )
                    }
                    className="bg-[#141416] border border-[#2c2c31] rounded-lg text-xs text-white px-3 py-2 focus:outline-none focus:border-[#71717a]"
                  >
                    <option value="all">All stock statuses</option>
                    <option value="below_floor">Below floor / low</option>
                    <option value="above_ceiling">Above ceiling</option>
                    <option value="ok">Within range</option>
                    <option value="out">Out of stock (0)</option>
                  </select>

                  <select
                    value={selectedCategoryFilter}
                    onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                    className="bg-[#141416] border border-[#2c2c31] rounded-lg text-xs text-white px-3 py-2 focus:outline-none focus:border-[#71717a]"
                  >
                    <option value="all">All categories</option>
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Stock Rows */}
                <div className="space-y-3">
                  {filteredStockList.length === 0 ? (
                    <div className={`${panelCardClass} p-8 text-center text-[#9a9aa0] text-xs`}>
                      No inventory matches the active stock filters.
                    </div>
                  ) : (
                    filteredStockList.map((prod) => {
                      const draft = getDraftForProduct(prod);
                      const draftTotal = getTotalFromStockMap(prod.sizes, draft.stockBySize);
                      const isBelowFloor = draftTotal > 0 && draftTotal <= draft.floor;
                      const isOut = draftTotal === 0;
                      const isAboveCeiling = draftTotal >= draft.ceiling;
                      const isSavingRow = savingStockId === prod.id;
                      const isSendingAlarm = sendingAlarmId === prod.id;

                      return (
                        <div key={prod.id} className={`${panelCardClass} p-4 space-y-4`}>
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={prod.image}
                                alt={prod.title}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-lg object-cover bg-[#141416] border border-[#2e2e33] shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h4 className="text-white font-semibold text-sm truncate">
                                    {prod.title}
                                  </h4>
                                  <span className="text-[#52525b]">·</span>
                                  <span
                                    className={`text-xs font-medium ${
                                      isOut
                                        ? 'text-rose-400'
                                        : isBelowFloor
                                        ? 'text-amber-300'
                                        : isAboveCeiling
                                        ? 'text-sky-300'
                                        : 'text-emerald-400'
                                    }`}
                                  >
                                    {isOut
                                      ? 'Out of stock'
                                      : isBelowFloor
                                      ? `Below floor (${draftTotal} ≤ ${draft.floor})`
                                      : isAboveCeiling
                                      ? `Above ceiling (${draftTotal} ≥ ${draft.ceiling})`
                                      : `Healthy (${draftTotal} units)`}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-xs text-[#9a9aa0] mt-0.5">
                                  <span>{prod.category}</span>
                                  <span>·</span>
                                  <span className="font-mono tabular-nums">${prod.price}</span>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-1.5">
                                    {prod.colors.map((c) => (
                                      <span
                                        key={c.name}
                                        title={c.name}
                                        className="w-2.5 h-2.5 rounded-full border border-white/25 inline-block"
                                        style={{ backgroundColor: c.hex }}
                                      />
                                    ))}
                                    <span>{prod.colors.map((c) => c.name).join(', ')}</span>
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {canEditStock && (
                                <button
                                  type="button"
                                  onClick={() => handleTriggerManualAlarm(prod)}
                                  disabled={isSendingAlarm}
                                  className="px-3 py-1.5 bg-[#27272c] hover:bg-[#323238] text-amber-300 border border-[#38383f] rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <BellRing className="w-3.5 h-3.5" />
                                  <span>{isSendingAlarm ? 'Sending...' : 'Send alarm'}</span>
                                </button>
                              )}

                              {canManageCatalog && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveTab('products');
                                    openProductVariantEditor(prod);
                                  }}
                                  className={secondaryBtnClass}
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                  <span>Variants</span>
                                </button>
                              )}

                              {canEditStock && (
                                <button
                                  type="button"
                                  onClick={() => handleSaveRowStockAndThresholds(prod)}
                                  disabled={isSavingRow}
                                  className={primaryBtnClass}
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{isSavingRow ? 'Saving...' : 'Save stock'}</span>
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-[#2a2a2f]">
                            <div className="lg:col-span-8">
                              <span className="text-xs text-[#9a9aa0] block mb-2">
                                Stock by size (Total:{' '}
                                <span className="font-mono tabular-nums text-white">{draftTotal}</span>)
                              </span>
                              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                                {prod.sizes.map((sz) => {
                                  const qty = draft.stockBySize[sz] ?? 0;
                                  return (
                                    <div
                                      key={sz}
                                      className="p-2 rounded-lg bg-[#18181b] border border-[#2c2c31]"
                                    >
                                      <div className="flex items-center justify-between text-[11px] mb-1">
                                        <span className="font-semibold text-white">{sz}</span>
                                        <span
                                          className={
                                            qty === 0
                                              ? 'text-rose-400'
                                              : qty <= 2
                                              ? 'text-amber-300'
                                              : 'text-emerald-400'
                                          }
                                        >
                                          {qty === 0 ? 'Out' : 'OK'}
                                        </span>
                                      </div>
                                      <input
                                        type="number"
                                        min={0}
                                        max={100000}
                                        disabled={!canEditStock}
                                        value={qty}
                                        onChange={(e) =>
                                          handleDraftSizeChange(prod, sz, parseInt(e.target.value, 10))
                                        }
                                        aria-label={`${prod.title} Size ${sz} Stock`}
                                        className="w-full bg-[#121214] border border-[#2f2f35] rounded-md text-white px-2 py-1 text-xs text-center font-mono font-semibold tabular-nums focus:outline-none focus:border-[#71717a] disabled:opacity-60"
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="lg:col-span-4">
                              <span className="text-xs text-[#9a9aa0] block mb-2">
                                Alarm thresholds
                              </span>
                              <div className="grid grid-cols-2 gap-2">
                                <div className="p-2 rounded-lg bg-[#18181b] border border-[#2c2c31]">
                                  <label className="text-[11px] text-amber-300 block mb-1">
                                    Floor (Min)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={100000}
                                    disabled={!canEditStock}
                                    value={draft.floor}
                                    onChange={(e) =>
                                      handleDraftThresholdChange(
                                        prod,
                                        'floor',
                                        parseInt(e.target.value, 10)
                                      )
                                    }
                                    className="w-full bg-[#121214] border border-[#2f2f35] rounded-md text-white px-2 py-1 text-xs text-center font-mono font-semibold tabular-nums focus:outline-none focus:border-amber-400 disabled:opacity-60"
                                  />
                                </div>

                                <div className="p-2 rounded-lg bg-[#18181b] border border-[#2c2c31]">
                                  <label className="text-[11px] text-sky-300 block mb-1">
                                    Ceiling (Max)
                                  </label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={1000000}
                                    disabled={!canEditStock}
                                    value={draft.ceiling}
                                    onChange={(e) =>
                                      handleDraftThresholdChange(
                                        prod,
                                        'ceiling',
                                        parseInt(e.target.value, 10)
                                      )
                                    }
                                    className="w-full bg-[#121214] border border-[#2f2f35] rounded-md text-white px-2 py-1 text-xs text-center font-mono font-semibold tabular-nums focus:outline-none focus:border-sky-400 disabled:opacity-60"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* ================= TAB: INVENTORY / COLLECTIONS / PRODUCTS ================= */}
            {activeTab === 'products' && canManageCatalog && (
              <div className="space-y-5 max-w-6xl">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-semibold text-white tracking-tight">
                      {isCreatingProduct
                        ? 'Add product'
                        : productsSubView === 'collections'
                        ? 'Collections & categories'
                        : 'Inventory'}
                    </h2>
                    <p className="text-xs text-[#a1a1aa] mt-0.5">
                      Manage store products, predefined categories, sizing type presets, colors, and stock limits.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {productsSubView === 'collections' && !isCreatingProduct && (
                      <button
                        type="button"
                        onClick={() => setProductsSubView('inventory')}
                        className={secondaryBtnClass}
                      >
                        <span>All inventory</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProduct(null);
                        const nextOpen = !isCreatingProduct;
                        setIsCreatingProduct(nextOpen);
                        setProductsSubView(nextOpen ? 'add' : 'inventory');
                      }}
                      className={primaryBtnClass}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isCreatingProduct ? 'Close form' : 'Add product'}</span>
                    </button>
                  </div>
                </div>

                {/* Collections Breakdown View */}
                {productsSubView === 'collections' && !isCreatingProduct && !editingProduct && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {categorySummary.map((col) => (
                      <button
                        key={col.name}
                        type="button"
                        onClick={() => {
                          setInventoryCategoryFilter(col.name);
                          setProductsSubView('inventory');
                        }}
                        className={`${panelCardClass} p-4 text-left hover:bg-[#25252a] transition-colors cursor-pointer space-y-2`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-white">{col.name}</span>
                          <ChevronRight className="w-4 h-4 text-[#71717a]" />
                        </div>
                        <div className="flex items-center gap-2 text-xs text-[#9a9aa0] font-mono tabular-nums">
                          <span>{col.count} SKUs</span>
                          <span>·</span>
                          <span>{col.units} units</span>
                          <span>·</span>
                          <span>${col.value.toLocaleString()}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Existing Product Editor */}
                {editingProduct && (
                  <form
                    onSubmit={handleSaveVariantEditor}
                    className={`${panelCardClass} p-6 space-y-5 text-xs`}
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-[#2a2a2f]">
                      <div className="flex items-center gap-2">
                        <SlidersHorizontal className="w-4 h-4 text-white" />
                        <h3 className="text-sm font-semibold text-white">
                          Edit product — {editingProduct.title}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingProduct(null)}
                        className="text-[#9a9aa0] hover:text-white p-1 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {editFormError && (
                      <div className="p-3 bg-rose-950/50 border border-rose-700/50 rounded-lg text-rose-200 text-xs">
                        {editFormError}
                      </div>
                    )}

                    {/* Category */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="inventory-edit-category"
                          className="text-xs font-medium text-[#e4e4e7]"
                        >
                          Product category
                        </label>
                        <span className="text-xs text-[#9a9aa0]">
                          Assigned: <span className="text-white">{editCategory || '—'}</span>
                        </span>
                      </div>
                      <input
                        id="inventory-edit-category"
                        type="text"
                        required
                        minLength={2}
                        maxLength={60}
                        value={editCategory}
                        onChange={(e) => {
                          setEditCategory(e.target.value);
                          setEditFormError(null);
                        }}
                        placeholder="Type a custom category or select below..."
                        className={inputClass}
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {availableCategories.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => {
                              setEditCategory(cat);
                              setEditFormError(null);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                              editCategory.trim().toLowerCase() === cat.toLowerCase()
                                ? 'bg-white text-[#111113] border-white font-semibold'
                                : 'bg-[#18181b] text-[#d4d4d8] border-[#2e2e33] hover:text-white'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Sizing Type & Per-Size Stock */}
                    <div className="pt-4 border-t border-[#2a2a2f] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-medium text-[#e4e4e7]">
                          Sizing type &amp; sizes ({editSizes.length}/16 selected)
                        </label>
                        <span className="text-xs text-[#9a9aa0]">
                          {getSizingTypePreset(editSizingType).label}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {SIZING_TYPE_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleSelectEditSizingType(preset.id)}
                            className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                              editSizingType === preset.id
                                ? 'bg-[#2a2a30] border-white/60 text-white'
                                : 'bg-[#18181b] border-[#2c2c31] text-[#a1a1aa] hover:border-[#3f3f46]'
                            }`}
                          >
                            <div className="text-xs font-semibold text-white">{preset.shortLabel}</div>
                            <div className="text-[11px] text-[#9a9aa0] truncate">
                              {preset.defaultSelectedSizes.join(', ')}
                            </div>
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        {Array.from(
                          new Set([
                            ...getSizingTypePreset(editSizingType).availableSizes,
                            ...editSizes,
                          ])
                        ).map((sz) => {
                          const isChecked = editSizes.includes(sz);
                          return (
                            <button
                              type="button"
                              key={sz}
                              onClick={() => toggleEditSize(sz)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                                isChecked
                                  ? 'bg-white text-[#111113] border-white font-semibold'
                                  : 'bg-[#18181b] text-[#a1a1aa] border-[#2e2e33] hover:text-white'
                              }`}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>

                      {editSizes.length < 16 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={editCustomSizeInput}
                            onChange={(e) => setEditCustomSizeInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddEditCustomSize();
                              }
                            }}
                            maxLength={20}
                            placeholder="Add custom size label (e.g. US 10.5, 42 EU)"
                            className="flex-1 min-w-[200px] bg-[#141416] border border-[#303036] rounded-lg text-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#71717a]"
                          />
                          <button
                            type="button"
                            onClick={handleAddEditCustomSize}
                            className={secondaryBtnClass}
                          >
                            + Add size
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 pt-1">
                        {editSizes.map((sz) => (
                          <div key={sz} className="p-2.5 rounded-lg bg-[#18181b] border border-[#2c2c31]">
                            <label className="text-[11px] text-[#a1a1aa] block mb-1 truncate">
                              {sz} stock
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={100000}
                              value={editStockBySize[sz] ?? 0}
                              onChange={(e) =>
                                setEditStockBySize((prev) => ({
                                  ...prev,
                                  [sz]: Math.max(0, parseInt(e.target.value, 10) || 0),
                                }))
                              }
                              className="w-full bg-[#121214] border border-[#303036] rounded-md text-white px-2 py-1 text-xs text-center font-mono font-semibold tabular-nums focus:outline-none focus:border-[#71717a]"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Product Photo Upload & URL */}
                    <div className="pt-4 border-t border-[#2a2a2f] space-y-2.5">
                      <label className="text-xs font-medium text-[#e4e4e7] flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5 text-[#a1a1aa]" />
                        <span>Product photo</span>
                      </label>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#141416] border border-[#2c2c31] shrink-0 flex items-center justify-center">
                          {editImage ? (
                            <img
                              src={editImage}
                              alt={editingProduct.title}
                              className="w-full h-full object-cover object-top"
                            />
                          ) : (
                            <Package className="w-5 h-5 text-[#52525b]" />
                          )}
                        </div>
                        <div className="flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <label className={`${secondaryBtnClass} cursor-pointer`}>
                              <Upload className="w-3.5 h-3.5" />
                              <span>{isUploadingEditImage ? 'Uploading...' : 'Upload photo'}</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif"
                                disabled={isUploadingEditImage}
                                onChange={(e) => {
                                  const f = e.target.files?.[0] || null;
                                  e.target.value = '';
                                  void handleProductImageFileSelect(f, 'edit');
                                }}
                                className="sr-only"
                              />
                            </label>
                            <span className="text-[11px] text-[#71717a]">JPEG, PNG, WebP, or GIF (max 4 MB)</span>
                          </div>
                          <input
                            type="text"
                            value={editImage}
                            onChange={(e) => setEditImage(e.target.value)}
                            placeholder="Or paste an https:// image URL"
                            className={`${inputClass} font-mono`}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Color Variants */}
                    <div className="pt-4 border-t border-[#2a2a2f] space-y-3">
                      <label className="text-xs font-medium text-[#e4e4e7] flex items-center gap-1.5">
                        <Palette className="w-3.5 h-3.5 text-[#a1a1aa]" />
                        <span>Color variants (up to 6)</span>
                      </label>

                      <div className="flex flex-wrap gap-2">
                        {editColors.map((col, idx) => (
                          <div
                            key={`${col.name}-${idx}`}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#18181b] border border-[#2e2e33]"
                          >
                            <span
                              className="w-3 h-3 rounded-full border border-white/30"
                              style={{ backgroundColor: col.hex }}
                            />
                            <span className="text-white font-medium">{col.name}</span>
                            <span className="text-[11px] font-mono text-[#71717a]">{col.hex}</span>
                            {editColors.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setEditColors(editColors.filter((_, i) => i !== idx))}
                                className="text-[#9a9aa0] hover:text-rose-400 ml-1 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>

                      {editColors.length < 6 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="color"
                            value={editColorHex}
                            onChange={(e) => setEditColorHex(e.target.value)}
                            className="w-9 h-8 bg-[#18181b] border border-[#303036] rounded-lg cursor-pointer p-0.5"
                            title="Choose colorway hex"
                          />
                          <input
                            type="text"
                            value={editColorName}
                            onChange={(e) => setEditColorName(e.target.value)}
                            placeholder="Color name (e.g. Alpine Frost)"
                            className="flex-1 min-w-[200px] bg-[#141416] border border-[#303036] rounded-lg text-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#71717a]"
                          />
                          <button type="button" onClick={handleAddEditColor} className={secondaryBtnClass}>
                            + Add color
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Floor & Ceiling Thresholds */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 border-t border-[#2a2a2f]">
                      <div className="p-3 rounded-lg bg-[#18181b] border border-[#2c2c31]">
                        <label className="text-[11px] text-amber-300 block mb-1">
                          Stock floor (Low alarm limit)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100000}
                          value={editFloor}
                          onChange={(e) => setEditFloor(Math.max(0, parseInt(e.target.value, 10) || 0))}
                          className="w-full bg-[#121214] border border-[#303036] rounded-md text-white px-3 py-1.5 text-xs font-mono font-semibold tabular-nums"
                        />
                      </div>
                      <div className="p-3 rounded-lg bg-[#18181b] border border-[#2c2c31]">
                        <label className="text-[11px] text-sky-300 block mb-1">
                          Stock ceiling (Overstock limit)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={1000000}
                          value={editCeiling}
                          onChange={(e) =>
                            setEditCeiling(Math.max(1, parseInt(e.target.value, 10) || 1))
                          }
                          className="w-full bg-[#121214] border border-[#303036] rounded-md text-white px-3 py-1.5 text-xs font-mono font-semibold tabular-nums"
                        />
                      </div>
                      <div className="p-3 rounded-lg bg-[#18181b] border border-[#2c2c31] flex flex-col justify-center">
                        <span className="text-[11px] text-[#9a9aa0]">Computed total</span>
                        <span className="text-lg font-semibold text-white font-mono tabular-nums">
                          {getTotalFromStockMap(editSizes, editStockBySize)} units
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-[#2a2a2f]">
                      <button
                        type="button"
                        onClick={() => setEditingProduct(null)}
                        className={secondaryBtnClass}
                      >
                        Cancel
                      </button>
                      <button type="submit" disabled={isSavingEdit} className={primaryBtnClass}>
                        <Check className="w-3.5 h-3.5" />
                        <span>{isSavingEdit ? 'Saving...' : 'Save inventory item'}</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Product Creation Form */}
                {isCreatingProduct && (
                  <div className={`${panelCardClass} p-6`}>
                    <div className="flex items-center justify-between pb-3 mb-5 border-b border-[#2a2a2f]">
                      <div className="flex items-center gap-2">
                        <Plus className="w-4 h-4 text-white" />
                        <h3 className="text-sm font-semibold text-white">Add inventory product</h3>
                      </div>
                      <span className="text-xs font-mono text-[#a1a1aa] tabular-nums">
                        Total stock: <strong className="text-white">{computedNewTotalStock}</strong> units
                      </span>
                    </div>

                    <form onSubmit={handleCreateProductSubmit} className="space-y-4 text-xs">
                      {newFormError && (
                        <div className="p-3 bg-rose-950/50 border border-rose-700/50 rounded-lg text-rose-200 text-xs">
                          {newFormError}
                        </div>
                      )}

                      {/* Category Classification */}
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor="inventory-new-category"
                            className="text-xs font-medium text-[#e4e4e7]"
                          >
                            Product category *
                          </label>
                          <span className="text-xs text-[#9a9aa0]">
                            Category: <span className="text-white">{newCategory || '—'}</span>
                          </span>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <input
                            id="inventory-new-category"
                            type="text"
                            required
                            minLength={2}
                            maxLength={60}
                            value={newCategory}
                            onChange={(e) => handleNewCategoryChange(e.target.value, true)}
                            placeholder="Enter custom category (e.g. Track Spikes) or select below..."
                            className={inputClass}
                          />
                          <span className="text-[11px] text-[#71717a] whitespace-nowrap">
                            Auto-suggests sizing type
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {availableCategories.map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => handleNewCategoryChange(cat, true)}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                                newCategory.trim().toLowerCase() === cat.toLowerCase()
                                  ? 'bg-white text-[#111113] border-white font-semibold'
                                  : 'bg-[#18181b] text-[#d4d4d8] border-[#2e2e33] hover:text-white'
                              }`}
                            >
                              {cat}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[#a1a1aa] font-medium mb-1">
                            Product title *
                          </label>
                          <input
                            type="text"
                            required
                            value={newTitle}
                            onChange={(e) => setNewTitle(e.target.value)}
                            placeholder="e.g. AeroCarbon Velocity Speed Suit"
                            className={inputClass}
                          />
                        </div>

                        <div>
                          <label className="block text-[#a1a1aa] font-medium mb-1">
                            Tagline / subtitle *
                          </label>
                          <input
                            type="text"
                            required
                            value={newTagline}
                            onChange={(e) => setNewTagline(e.target.value)}
                            placeholder="e.g. Sub-120g Aerodynamic Track Suit"
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[#a1a1aa] font-medium mb-1">
                          Garment description *
                        </label>
                        <textarea
                          rows={2}
                          required
                          value={newDescription}
                          onChange={(e) => setNewDescription(e.target.value)}
                          placeholder="Technical overview of fabric, performance features, and advantages..."
                          className={inputClass}
                        />
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                        <div>
                          <label className="block text-[#a1a1aa] font-medium mb-1">
                            Price ($ USD) *
                          </label>
                          <input
                            type="number"
                            required
                            min="1"
                            value={newPrice}
                            onChange={(e) => setNewPrice(Number(e.target.value))}
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>

                        <div>
                          <label className="block text-[#a1a1aa] font-medium mb-1">
                            Compare price ($)
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={newComparePrice || ''}
                            onChange={(e) =>
                              setNewComparePrice(e.target.value ? Number(e.target.value) : undefined)
                            }
                            placeholder="Optional"
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>

                        <div>
                          <label className="block text-[#a1a1aa] font-medium mb-1">
                            Weight (GSM) *
                          </label>
                          <input
                            type="number"
                            required
                            min="30"
                            value={newGsm}
                            onChange={(e) => setNewGsm(Number(e.target.value))}
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>

                        <div>
                          <label className="block text-amber-300 font-medium mb-1">
                            Stock floor (Min)
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={newStockFloor}
                            onChange={(e) => setNewStockFloor(Math.max(0, Number(e.target.value)))}
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>

                        <div>
                          <label className="block text-sky-300 font-medium mb-1">
                            Stock ceiling (Max)
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={newStockCeiling}
                            onChange={(e) => setNewStockCeiling(Math.max(1, Number(e.target.value)))}
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[#a1a1aa] font-medium mb-1">
                          Discipline target *
                        </label>
                        <select
                          value={newDiscipline}
                          onChange={(e) => setNewDiscipline(e.target.value as Product['discipline'])}
                          className="w-full sm:w-64 bg-[#141416] border border-[#303036] rounded-lg text-white px-3 py-2 text-xs focus:outline-none focus:border-[#71717a]"
                        >
                          <option value="Track & Field">Track &amp; Field</option>
                          <option value="Pitch & Field">Pitch &amp; Field</option>
                          <option value="Endurance">Endurance</option>
                          <option value="Recovery">Recovery</option>
                          <option value="All">All Disciplines</option>
                        </select>
                      </div>

                      {/* Sizing Type Preset */}
                      <div className="pt-4 border-t border-[#2a2a2f] space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <label className="text-[#e4e4e7] font-medium block">
                              Sizing type &amp; preset sizes ({newSizes.length}/16 selected)
                            </label>
                            <span className="text-[11px] text-[#9a9aa0]">
                              {getSizingTypePreset(newSizingType).description}
                            </span>
                          </div>
                          <span className="text-xs font-mono text-white tabular-nums">
                            {computedNewTotalStock} total units
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {SIZING_TYPE_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => applyNewSizingPreset(preset.id, true)}
                              className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                                newSizingType === preset.id
                                  ? 'bg-[#2a2a30] border-white/60 text-white'
                                  : 'bg-[#18181b] border-[#2c2c31] text-[#a1a1aa] hover:border-[#3f3f46]'
                              }`}
                            >
                              <div className="text-xs font-semibold text-white">
                                {preset.shortLabel}
                              </div>
                              <div className="text-[11px] text-[#9a9aa0] truncate">
                                {preset.defaultSelectedSizes.length > 0
                                  ? preset.defaultSelectedSizes.join(', ')
                                  : 'Define custom labels'}
                              </div>
                            </button>
                          ))}
                        </div>

                        <div className="flex flex-wrap gap-2 pt-1">
                          {Array.from(
                            new Set([
                              ...getSizingTypePreset(newSizingType).availableSizes,
                              ...newSizes,
                            ])
                          ).map((sz) => {
                            const isChecked = newSizes.includes(sz);
                            return (
                              <button
                                type="button"
                                key={sz}
                                onClick={() => toggleNewSize(sz)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                                  isChecked
                                    ? 'bg-white text-[#111113] border-white font-semibold'
                                    : 'bg-[#18181b] text-[#a1a1aa] border-[#2e2e33] hover:text-white'
                                }`}
                              >
                                {sz}
                              </button>
                            );
                          })}
                        </div>

                        {newSizes.length < 16 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={newCustomSizeInput}
                              onChange={(e) => setNewCustomSizeInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddNewCustomSize();
                                }
                              }}
                              maxLength={20}
                              placeholder="Add custom size label (e.g. US 10.5, 42 EU)"
                              className="flex-1 min-w-[200px] bg-[#141416] border border-[#303036] rounded-lg text-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#71717a]"
                            />
                            <button
                              type="button"
                              onClick={handleAddNewCustomSize}
                              className={secondaryBtnClass}
                            >
                              + Add size
                            </button>
                          </div>
                        )}

                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                          {newSizes.map((sz) => (
                            <div
                              key={sz}
                              className="p-2 rounded-lg bg-[#18181b] border border-[#2c2c31]"
                            >
                              <span className="text-[11px] text-[#a1a1aa] block mb-1 truncate">
                                {sz} units
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={100000}
                                value={newStockBySize[sz] ?? 0}
                                onChange={(e) =>
                                  setNewStockBySize((prev) => ({
                                    ...prev,
                                    [sz]: Math.max(0, parseInt(e.target.value, 10) || 0),
                                  }))
                                }
                                className="w-full bg-[#121214] border border-[#303036] rounded-md text-white px-2 py-1 text-xs text-center font-mono font-semibold tabular-nums focus:outline-none focus:border-[#71717a]"
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Color Variants */}
                      <div className="pt-4 border-t border-[#2a2a2f] space-y-3">
                        <label className="text-[#e4e4e7] font-medium block">
                          Color variants (up to 6 swatches)
                        </label>
                        <div className="flex flex-wrap gap-2">
                          {newColors.map((c, idx) => (
                            <div
                              key={`${c.name}-${idx}`}
                              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#18181b] border border-[#2e2e33]"
                            >
                              <span
                                className="w-3 h-3 rounded-full border border-white/25"
                                style={{ backgroundColor: c.hex }}
                              />
                              <span className="text-white">{c.name}</span>
                              {newColors.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setNewColors(newColors.filter((_, i) => i !== idx))}
                                  className="text-[#9a9aa0] hover:text-rose-400 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                        {newColors.length < 6 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="color"
                              value={newColorInputHex}
                              onChange={(e) => setNewColorInputHex(e.target.value)}
                              className="w-9 h-8 bg-[#18181b] border border-[#303036] rounded-lg cursor-pointer p-0.5"
                            />
                            <input
                              type="text"
                              value={newColorInputName}
                              onChange={(e) => setNewColorInputName(e.target.value)}
                              placeholder="Color name (e.g. Electric Volt)"
                              className="flex-1 min-w-[180px] bg-[#141416] border border-[#303036] rounded-lg text-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#71717a]"
                            />
                            <button type="button" onClick={handleAddNewColor} className={secondaryBtnClass}>
                              + Add variant
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Image Selection & File Upload */}
                      <div className="space-y-2.5">
                        <label className="block text-[#a1a1aa] font-medium">
                          Product imagery
                        </label>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-lg bg-[#141416] border border-[#2c2c31]">
                          <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#18181b] border border-[#303036] shrink-0 flex items-center justify-center">
                            {newImage ? (
                              <img
                                src={newImage}
                                alt="Selected product preview"
                                className="w-full h-full object-cover object-top"
                              />
                            ) : (
                              <Package className="w-5 h-5 text-[#52525b]" />
                            )}
                          </div>
                          <div className="flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <label className={`${secondaryBtnClass} cursor-pointer`}>
                                <Upload className="w-3.5 h-3.5" />
                                <span>{isUploadingNewImage ? 'Uploading...' : 'Upload product photo'}</span>
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp,image/gif"
                                  disabled={isUploadingNewImage}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0] || null;
                                    e.target.value = '';
                                    void handleProductImageFileSelect(f, 'new');
                                  }}
                                  className="sr-only"
                                />
                              </label>
                              <span className="text-[11px] text-[#71717a]">JPEG, PNG, WebP, or GIF (max 4 MB)</span>
                            </div>
                            <input
                              type="text"
                              value={newImage}
                              onChange={(e) => setNewImage(e.target.value)}
                              placeholder="Or paste a custom image path / https:// URL"
                              className={`${inputClass} font-mono`}
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            {
                              label: 'MU Duo Campaign',
                              path: '/assets/aistudio/WhatsApp_Image_2026-12-19_at_15.51.51__1__47f1d07e.jpeg',
                            },
                            {
                              label: 'MU Brown Hoodie',
                              path: '/assets/aistudio/WhatsApp_Image_2026-12-19_at_15.51.54__1__2c929d72.jpeg',
                            },
                            {
                              label: 'MU Cream Tee',
                              path: '/assets/aistudio/WhatsApp_Image_2026-12-19_at_15.51.55__1__63357e8d.jpeg',
                            },
                          ].map((preset) => (
                            <div
                              key={preset.path}
                              onClick={() => setNewImage(preset.path)}
                              className={`p-2 rounded-lg border cursor-pointer flex items-center gap-2 transition-colors ${
                                newImage === preset.path
                                  ? 'border-white/70 bg-[#2a2a30]'
                                  : 'border-[#2c2c31] bg-[#18181b] hover:border-[#3f3f46]'
                              }`}
                            >
                              <img
                                src={preset.path}
                                alt={preset.label}
                                className="w-8 h-8 rounded object-cover object-top shrink-0"
                              />
                              <span className="text-xs text-white truncate">{preset.label}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Specs */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[#a1a1aa] font-medium mb-1">
                            Composition
                          </label>
                          <input
                            type="text"
                            value={newComposition}
                            onChange={(e) => setNewComposition(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-[#a1a1aa] font-medium mb-1">
                            Seam technology
                          </label>
                          <input
                            type="text"
                            value={newSeamType}
                            onChange={(e) => setNewSeamType(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-[#a1a1aa] font-medium mb-1">
                            Breathability rating
                          </label>
                          <input
                            type="text"
                            value={newBreathability}
                            onChange={(e) => setNewBreathability(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-[#2a2a2f]">
                        <button
                          type="button"
                          onClick={() => {
                            setIsCreatingProduct(false);
                            setProductsSubView('inventory');
                          }}
                          className={secondaryBtnClass}
                        >
                          Cancel
                        </button>
                        <button type="submit" className={primaryBtnClass}>
                          <Check className="w-3.5 h-3.5" />
                          <span>Add to inventory</span>
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* Search & Category Filter */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[220px] max-w-sm">
                    <Search className="w-3.5 h-3.5 text-[#71717a] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={inventorySearch}
                      onChange={(e) => setInventorySearch(e.target.value)}
                      placeholder="Filter inventory by product, category, color..."
                      className="w-full bg-[#141416] border border-[#2c2c31] rounded-lg text-white pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-[#71717a]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1 p-1 bg-[#141416] border border-[#2a2a2f] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setInventoryCategoryFilter('all')}
                      className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                        inventoryCategoryFilter === 'all'
                          ? 'bg-[#2a2a2f] text-white'
                          : 'text-[#a1a1aa] hover:text-white'
                      }`}
                    >
                      All ({products.length})
                    </button>
                    {inUseCategories.map((cat) => {
                      const count = products.filter(
                        (p) => p.category.toLowerCase() === cat.toLowerCase()
                      ).length;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setInventoryCategoryFilter(cat)}
                          className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                            inventoryCategoryFilter.toLowerCase() === cat.toLowerCase()
                              ? 'bg-[#2a2a2f] text-white'
                              : 'text-[#a1a1aa] hover:text-white'
                          }`}
                        >
                          {cat} ({count})
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* All Products Clean List Table */}
                <div className={`${panelCardClass} overflow-hidden divide-y divide-[#2a2a2f]`}>
                  <div className="hidden lg:grid lg:grid-cols-12 gap-4 px-4 py-2.5 bg-[#1a1a1e] text-xs font-medium text-[#9a9aa0]">
                    <div className="col-span-4">Product</div>
                    <div className="col-span-2">Category</div>
                    <div className="col-span-3">Sizes &amp; stock</div>
                    <div className="col-span-2">Colors &amp; health</div>
                    <div className="col-span-1 text-right">Actions</div>
                  </div>

                  {filteredInventoryList.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#9a9aa0]">
                      No inventory products match your current filter.
                    </div>
                  ) : (
                    filteredInventoryList.map((p) => {
                      const health = evaluateProductStockHealth(p);
                      const sizeMap = getEffectiveStockMap(p);
                      const sizingPreset = getSizingTypePreset(inferSizingTypeFromProduct(p));
                      return (
                        <div
                          key={p.id}
                          className="px-4 py-3.5 hover:bg-[#242429] transition-colors grid grid-cols-1 lg:grid-cols-12 gap-4 items-center"
                        >
                          <div className="lg:col-span-4 flex items-center gap-3 min-w-0">
                            <img
                              src={p.image}
                              alt={p.title}
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-lg object-cover bg-[#141416] border border-[#2e2e33] shrink-0"
                            />
                            <div className="min-w-0">
                              <h4 className="text-white font-medium text-xs truncate">{p.title}</h4>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs text-[#9a9aa0]">
                                <span className="font-mono tabular-nums text-[#e4e4e7]">
                                  ${p.price}
                                </span>
                                <span>·</span>
                                <span>{p.discipline}</span>
                                <span>·</span>
                                <span className="font-mono text-[11px]">{p.skuCode}</span>
                              </div>
                            </div>
                          </div>

                          <div className="lg:col-span-2 flex flex-col items-start gap-0.5 text-xs">
                            <span className="font-medium text-[#e4e4e7]">{p.category}</span>
                            <span className="text-[11px] text-[#9a9aa0]">
                              {sizingPreset.shortLabel}
                            </span>
                          </div>

                          <div className="lg:col-span-3 flex flex-wrap gap-x-2.5 gap-y-1 font-mono text-[11px] tabular-nums text-[#a1a1aa]">
                            {p.sizes.map((sz) => (
                              <span key={sz}>
                                {sz} <strong className="text-white">{sizeMap[sz] ?? 0}</strong>
                              </span>
                            ))}
                          </div>

                          <div className="lg:col-span-2 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#a1a1aa]">
                              {p.colors.map((c) => (
                                <span key={c.name} title={c.name} className="inline-flex items-center gap-1">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full border border-white/25"
                                    style={{ backgroundColor: c.hex }}
                                  />
                                  <span className="truncate max-w-[68px]">{c.name}</span>
                                </span>
                              ))}
                            </div>
                            <div className="text-xs font-mono tabular-nums text-[#9a9aa0]">
                              <span
                                className={
                                  health.state === 'OUT_OF_STOCK'
                                    ? 'text-rose-400 font-semibold'
                                    : health.state === 'BELOW_FLOOR'
                                    ? 'text-amber-300 font-semibold'
                                    : health.state === 'ABOVE_CEILING'
                                    ? 'text-sky-300 font-semibold'
                                    : 'text-emerald-400 font-semibold'
                                }
                              >
                                {health.totalStock} units
                              </span>
                              <span className="text-[#71717a] text-[11px]">
                                {' '}
                                · F:{health.floor} / C:{health.ceiling}
                              </span>
                            </div>
                          </div>

                          <div className="lg:col-span-1 flex items-center lg:justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openProductVariantEditor(p)}
                              className="px-2.5 py-1.5 bg-[#27272c] hover:bg-[#323238] text-white border border-[#38383f] rounded-lg text-xs font-medium cursor-pointer flex items-center gap-1"
                              title="Edit product"
                            >
                              <Edit className="w-3 h-3" />
                              <span>Edit</span>
                            </button>

                            {confirmDeleteId === p.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteProduct(p.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-2 py-1 bg-rose-700 hover:bg-rose-600 text-white rounded-md text-[11px] cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-1.5 py-1 bg-[#27272c] text-[#d4d4d8] rounded-md text-[11px] cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(p.id)}
                                className="p-1.5 text-[#71717a] hover:text-rose-400 transition-colors cursor-pointer"
                                title="Delete SKU"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="text-xs text-[#71717a] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Showing {filteredInventoryList.length} of {products.length} products
                  </span>
                  <span>Categories: {inUseCategories.join(' · ') || 'None'}</span>
                </div>
              </div>
            )}

            {/* ================= TAB: ORDER DISPATCH ================= */}
            {activeTab === 'dispatch' && canViewDispatch && (
              <div className="space-y-5 max-w-6xl">
                <div>
                  <h2 className="text-xl font-semibold text-white tracking-tight">Orders</h2>
                  <p className="text-xs text-[#a1a1aa] mt-0.5">
                    Review customer manifests, assign carriers, and update shipment statuses.
                  </p>
                </div>

                {!canExecuteDispatch && (
                  <div className="p-3 bg-[#1f1f23] border border-amber-600/40 rounded-xl text-amber-200 text-xs flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      Read-only order view: Your rights profile ({sessionAccount?.rightsProfileName}) permits inspecting manifests without dispatching shipments.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Total orders</span>
                    <span className="text-2xl font-semibold font-mono text-white tabular-nums">
                      {orders.length}
                    </span>
                  </div>

                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Awaiting dispatch</span>
                    <span className="text-2xl font-semibold font-mono text-amber-300 tabular-nums">
                      {pendingOrdersCount}
                    </span>
                  </div>

                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Dispatched</span>
                    <span className="text-2xl font-semibold font-mono text-sky-300 tabular-nums">
                      {dispatchedOrdersCount}
                    </span>
                  </div>

                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Delivered</span>
                    <span className="text-2xl font-semibold font-mono text-emerald-400 tabular-nums">
                      {deliveredOrdersCount}
                    </span>
                  </div>
                </div>

                {/* Filter & Search Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#71717a]" />
                    <input
                      type="text"
                      value={dispatchSearch}
                      onChange={(e) => setDispatchSearch(e.target.value)}
                      placeholder="Search order # (OF-...) or product..."
                      className="w-full bg-[#141416] border border-[#2c2c31] rounded-lg text-white pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-[#71717a]"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1 p-1 bg-[#141416] border border-[#2a2a2f] rounded-lg">
                    {(['All', 'Confirmed', 'Preparing Shipment', 'Dispatched', 'Delivered'] as const).map(
                      (st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setDispatchFilter(st)}
                          className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            dispatchFilter === st
                              ? 'bg-[#2a2a2f] text-white'
                              : 'text-[#a1a1aa] hover:text-white'
                          }`}
                        >
                          {st}
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Orders List */}
                {filteredDispatchOrders.length === 0 ? (
                  <div className={`${panelCardClass} p-10 text-center space-y-2`}>
                    <Truck className="w-7 h-7 text-[#71717a] mx-auto" />
                    <p className="text-sm font-semibold text-white">
                      {orders.length === 0 ? 'No customer orders yet' : 'No matching orders'}
                    </p>
                    <p className="text-xs text-[#9a9aa0]">
                      Orders placed at checkout stream here live for dispatch fulfillment.
                    </p>
                  </div>
                ) : (
                  <div className={`${panelCardClass} overflow-hidden divide-y divide-[#2a2a2f]`}>
                    {filteredDispatchOrders.map((order) => {
                      const isExpanded = expandedOrderNum === order.orderNumber;
                      const shippingInfo = shippingByOrder[order.orderNumber];
                      const draft = getDispatchDraft(order);
                      const isDispatching = dispatchingOrderNum === order.orderNumber;

                      return (
                        <div key={order.orderNumber}>
                          <div
                            onClick={() =>
                              setExpandedOrderNum(isExpanded ? null : order.orderNumber)
                            }
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:bg-[#242429] transition-colors"
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-mono font-semibold text-sm text-white">
                                  #{order.orderNumber}
                                </span>
                                <span className="text-[#52525b]">·</span>
                                <span
                                  className={`font-medium ${
                                    order.status === 'Delivered'
                                      ? 'text-emerald-400'
                                      : order.status === 'Dispatched'
                                      ? 'text-sky-300'
                                      : order.status === 'Preparing Shipment'
                                      ? 'text-amber-300'
                                      : 'text-[#e4e4e7]'
                                  }`}
                                >
                                  {order.status}
                                </span>
                                <span className="text-[#52525b]">·</span>
                                <span className="text-[#9a9aa0] font-mono tabular-nums">
                                  {order.date}
                                </span>
                                {order.stockDeducted && (
                                  <>
                                    <span className="text-[#52525b]">·</span>
                                    <span className="text-[#9a9aa0]">Stock deducted</span>
                                  </>
                                )}
                              </div>

                              <p className="text-xs text-[#a1a1aa]">
                                {order.items
                                  .map((it) => `${it.quantity}× ${it.title} (${it.size})`)
                                  .join(' · ')}
                              </p>
                            </div>

                            <div className="flex items-center gap-4 shrink-0">
                              <div className="text-right font-mono tabular-nums">
                                <span className="text-sm font-semibold text-white block">
                                  ${order.total} USD
                                </span>
                                <span className="text-[11px] text-[#71717a]">
                                  {order.shippingMethod === 'express' ? 'Express Air' : 'Standard'}
                                </span>
                              </div>

                              <button type="button" className={secondaryBtnClass}>
                                {isExpanded ? 'Hide' : 'Manage'}
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="p-5 border-t border-[#2a2a2f] bg-[#18181b] space-y-4 text-xs">
                              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                                <div className="md:col-span-5 space-y-3">
                                  <div className="p-3.5 rounded-xl bg-[#1f1f23] border border-[#2c2c31]">
                                    <span className="text-xs font-medium text-[#a1a1aa] flex items-center gap-1.5 mb-2">
                                      <MapPin className="w-3.5 h-3.5 text-white" />
                                      <span>Shipping destination</span>
                                    </span>
                                    {shippingInfo ? (
                                      <div className="text-xs text-[#d4d4d8] space-y-0.5">
                                        <p className="text-white font-semibold">
                                          {shippingInfo.firstName} {shippingInfo.lastName}
                                        </p>
                                        <p className="font-mono text-[11px] text-[#9a9aa0]">
                                          {shippingInfo.email} · {shippingInfo.phone}
                                        </p>
                                        <p>
                                          {shippingInfo.address}
                                          {shippingInfo.apartment ? `, ${shippingInfo.apartment}` : ''}
                                        </p>
                                        <p>
                                          {shippingInfo.city} · {shippingInfo.country}
                                        </p>
                                      </div>
                                    ) : (
                                      <p className="text-xs text-[#9a9aa0]">
                                        Loading recipient address...
                                      </p>
                                    )}
                                  </div>

                                  <div className="p-3.5 rounded-xl bg-[#1f1f23] border border-[#2c2c31] space-y-2">
                                    <span className="text-xs font-medium text-[#a1a1aa] block">
                                      Picking manifest
                                    </span>
                                    {order.items.map((it, idx) => (
                                      <div
                                        key={idx}
                                        className="flex justify-between text-xs text-[#e4e4e7] border-b border-[#2a2a2f] pb-1.5 last:border-b-0 last:pb-0"
                                      >
                                        <span>
                                          {it.title} ({it.size}
                                          {it.color ? ` · ${it.color}` : ''})
                                        </span>
                                        <span className="font-mono tabular-nums font-semibold text-white">
                                          ×{it.quantity}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>

                                <div className="md:col-span-7 p-4 rounded-xl bg-[#1f1f23] border border-[#2c2c31] space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <span className="text-xs font-semibold text-white block">
                                        {canExecuteDispatch
                                          ? 'Dispatch fulfillment'
                                          : 'Dispatch status (Read-only)'}
                                      </span>
                                      <span className="text-[11px] font-mono text-[#71717a]">
                                        Invoice #{order.invoiceNumber || `INV-${order.orderNumber.replace(/^OF-/i, '')}`}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={downloadingInvoiceFor === order.orderNumber}
                                      onClick={() => handleDownloadOrderInvoice(order)}
                                      className={secondaryBtnClass}
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span>
                                        {downloadingInvoiceFor === order.orderNumber
                                          ? 'Generating...'
                                          : 'Download invoice'}
                                      </span>
                                    </button>
                                  </div>

                                  {!canExecuteDispatch ? (
                                    <div className="p-3 rounded-lg bg-[#18181b] border border-amber-600/30 text-xs text-amber-200 space-y-1.5">
                                      <p className="flex items-center gap-1.5">
                                        <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                        <span>
                                          Your rights profile ({sessionAccount?.rightsProfileName}) does not include dispatch execution.
                                        </span>
                                      </p>
                                      <p className="text-[#a1a1aa] font-mono text-[11px]">
                                        Courier: {draft.courier} · Tracking: {draft.trackingNumber}
                                      </p>
                                    </div>
                                  ) : (
                                    <>
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                          <label className="block text-xs text-[#a1a1aa] mb-1">
                                            Courier / fleet
                                          </label>
                                          <input
                                            type="text"
                                            value={draft.courier}
                                            onChange={(e) =>
                                              updateDispatchDraft(order, { courier: e.target.value })
                                            }
                                            className={inputClass}
                                          />
                                        </div>

                                        <div>
                                          <label className="block text-xs text-[#a1a1aa] mb-1">
                                            Tracking / airbill #
                                          </label>
                                          <input
                                            type="text"
                                            value={draft.trackingNumber}
                                            onChange={(e) =>
                                              updateDispatchDraft(order, {
                                                trackingNumber: e.target.value,
                                              })
                                            }
                                            className={`${inputClass} font-mono`}
                                          />
                                        </div>
                                      </div>

                                      <div>
                                        <label className="block text-xs text-[#a1a1aa] mb-1">
                                          Dispatch note
                                        </label>
                                        <input
                                          type="text"
                                          value={draft.notes}
                                          onChange={(e) =>
                                            updateDispatchDraft(order, { notes: e.target.value })
                                          }
                                          placeholder="e.g. Dispatched from Harare Dispatch Hub via Express Courier"
                                          className={inputClass}
                                        />
                                      </div>

                                      {!order.stockDeducted && (
                                        <label className="flex items-center gap-2 text-xs text-[#d4d4d8] cursor-pointer pt-1">
                                          <input
                                            type="checkbox"
                                            checked={draft.deductStock}
                                            onChange={(e) =>
                                              updateDispatchDraft(order, {
                                                deductStock: e.target.checked,
                                              })
                                            }
                                            className="accent-white rounded"
                                          />
                                          <span>
                                            Deduct purchased size quantities from stock upon dispatch
                                          </span>
                                        </label>
                                      )}

                                      <div className="pt-2 flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={isDispatching}
                                          onClick={() =>
                                            handleDispatchAction(order, 'Preparing Shipment')
                                          }
                                          className={secondaryBtnClass}
                                        >
                                          Prepare shipment
                                        </button>

                                        <button
                                          type="button"
                                          disabled={isDispatching}
                                          onClick={() => handleDispatchAction(order, 'Dispatched')}
                                          className={primaryBtnClass}
                                        >
                                          <Send className="w-3.5 h-3.5" />
                                          <span>
                                            {isDispatching ? 'Dispatching...' : 'Mark dispatched'}
                                          </span>
                                        </button>

                                        <button
                                          type="button"
                                          disabled={isDispatching}
                                          onClick={() => handleDispatchAction(order, 'Delivered')}
                                          className="px-3.5 py-2 bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-700/40 rounded-lg font-medium text-xs cursor-pointer disabled:opacity-50"
                                        >
                                          Mark delivered
                                        </button>
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ================= TAB: DISCOUNTS & FLASH PROMOTIONS ================= */}
            {activeTab === 'discounts' && canManageIntegrations && (
              <div className="space-y-5 max-w-5xl">
                <div>
                  <h2 className="text-xl font-semibold text-white tracking-tight">Discounts</h2>
                  <p className="text-xs text-[#a1a1aa] mt-0.5">
                    Apply instant 5% markdowns or allocate 1-unit warehouse reserves against active SKUs.
                  </p>
                </div>

                <div className={`${panelCardClass} p-5 space-y-4`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-white">Target SKU action</h3>
                      <p className="text-xs text-[#9a9aa0]">
                        Select a product below to adjust retail price or allocate inventory.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <select
                      value={targetSkuForPromo || products[0]?.id || ''}
                      onChange={(e) => setTargetSkuForPromo(e.target.value)}
                      className="flex-1 bg-[#141416] border border-[#303036] rounded-lg text-white px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#71717a]"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} ({p.skuCode} · ${p.price} · Stock: {p.inventoryQuantity})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="p-4 rounded-xl bg-[#18181b] border border-[#2c2c31] flex flex-col justify-between gap-3">
                      <div>
                        <span className="text-xs font-semibold text-white block mb-1">
                          Flash 5% promotional markdown
                        </span>
                        <p className="text-xs text-[#9a9aa0]">
                          Reduces current price by 5% and moves original price to compare-at strikethrough.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onApplyInternalPromo('flash_discount', targetSkuForPromo || products[0]?.id)
                        }
                        className={primaryBtnClass}
                      >
                        <BadgePercent className="w-3.5 h-3.5" />
                        <span>Apply 5% flash discount</span>
                      </button>
                    </div>

                    <div className="p-4 rounded-xl bg-[#18181b] border border-[#2c2c31] flex flex-col justify-between gap-3">
                      <div>
                        <span className="text-xs font-semibold text-white block mb-1">
                          Single-unit stock allocation (-1 unit)
                        </span>
                        <p className="text-xs text-[#9a9aa0]">
                          Reserves 1 unit from the first available size in inventory and logs the event.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onApplyInternalPromo('stock_adjust', targetSkuForPromo || products[0]?.id)
                        }
                        className={secondaryBtnClass}
                      >
                        Allocate 1 unit from stock
                      </button>
                    </div>
                  </div>
                </div>

                {/* Currently Discounted SKUs Table */}
                <div className={`${panelCardClass} overflow-hidden`}>
                  <div className="px-5 py-3.5 border-b border-[#2a2a2f]">
                    <h3 className="text-sm font-semibold text-white">Active catalog markdowns</h3>
                  </div>
                  <div className="divide-y divide-[#2a2a2f]">
                    {products.filter((p) => p.compareAtPrice && p.compareAtPrice > p.price).length ===
                    0 ? (
                      <div className="p-8 text-center text-xs text-[#9a9aa0]">
                        No active compare-at price markdowns in the catalog.
                      </div>
                    ) : (
                      products
                        .filter((p) => p.compareAtPrice && p.compareAtPrice > p.price)
                        .map((p) => {
                          const pct = Math.round(
                            (((p.compareAtPrice || p.price) - p.price) /
                              (p.compareAtPrice || p.price)) *
                              100
                          );
                          return (
                            <div
                              key={p.id}
                              className="px-5 py-3 flex items-center justify-between gap-4 text-xs"
                            >
                              <div>
                                <span className="text-white font-medium">{p.title}</span>
                                <span className="text-[#71717a] ml-2 font-mono">{p.skuCode}</span>
                              </div>
                              <div className="flex items-center gap-3 font-mono tabular-nums">
                                <span className="text-[#71717a] line-through">
                                  ${p.compareAtPrice}
                                </span>
                                <span className="text-white font-semibold">${p.price}</span>
                                <span className="text-emerald-400">-{pct}%</span>
                              </div>
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ================= TAB: INTERNAL COMMERCE CORE ================= */}
            {activeTab === 'integrations' && canManageIntegrations && (
              <div className="space-y-5 max-w-5xl">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-semibold text-white tracking-tight">
                      Commerce Core
                    </h2>
                    <p className="text-xs text-[#a1a1aa] mt-0.5">
                      Internal pricing engine, tax rates, shipping thresholds, and catalog audit ledger.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleRunAuditClick}
                    disabled={isAuditing}
                    className={primaryBtnClass}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isAuditing ? 'animate-spin' : ''}`} />
                    <span>{isAuditing ? 'Auditing...' : 'Run catalog & stock audit'}</span>
                  </button>
                </div>

                {/* Mobile Sub-View Switcher */}
                <div className="flex sm:hidden items-center gap-1.5 overflow-x-auto pb-1">
                  {(
                    [
                      ['all', 'Overview'],
                      ['pricing', 'Pricing'],
                      ['woocommerce', 'WooCommerce'],
                      ['logs', 'Logs'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCommerceSubView(key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                        commerceSubView === key
                          ? 'bg-white text-[#111113]'
                          : 'bg-[#232328] text-[#a1a1aa]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Engine Summary */}
                {(commerceSubView === 'all' || commerceSubView === 'pricing') && (
                  <div className={`${panelCardClass} p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1 text-sm">
                        <CheckCircle className="w-4 h-4 text-emerald-400" />
                        <span className="font-semibold text-white">
                          Internal Commerce Engine active
                        </span>
                        <span className="text-[#52525b]">·</span>
                        <span className="text-xs font-mono text-[#a1a1aa]">
                          {commerceConfig.currency} · {commerceConfig.taxRatePercent}% tax
                        </span>
                      </div>
                      <p className="text-xs text-[#9a9aa0]">
                        {commerceConfig.storeName} · {products.length} active SKUs · Free standard
                        shipping over{' '}
                        <span className="font-mono tabular-nums text-white">
                          ${commerceConfig.freeShippingThreshold}
                        </span>
                      </p>
                      <p className="text-[11px] text-[#71717a] mt-1 font-mono">
                        Last audit:{' '}
                        {commerceConfig.lastAuditAt
                          ? new Date(commerceConfig.lastAuditAt).toLocaleString()
                          : 'Pending'}
                        {' · '}Auto-deduct stock:{' '}
                        {commerceConfig.autoDeductStock ? 'Enabled' : 'Manual'}
                      </p>
                    </div>
                  </div>
                )}

                {auditNotice && (
                  <div className="p-3 bg-[#1d281f] border border-emerald-700/40 rounded-xl text-emerald-200 text-xs flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{auditNotice}</span>
                  </div>
                )}

                {/* Pricing, Shipping & Auto-Stock Rules */}
                {(commerceSubView === 'all' || commerceSubView === 'pricing') && (
                  <form
                    onSubmit={handleSaveCommerceSettings}
                    className={`${panelCardClass} p-5 space-y-4 text-xs`}
                  >
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        Checkout pricing &amp; courier rules
                      </h3>
                      <p className="text-xs text-[#9a9aa0] mt-0.5">
                        Updates apply immediately to cart totals and express checkout calculations.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-[#a1a1aa] font-medium mb-1">
                          Storefront name
                        </label>
                        <input
                          type="text"
                          required
                          value={storeNameDraft}
                          onChange={(e) => setStoreNameDraft(e.target.value)}
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="block text-[#a1a1aa] font-medium mb-1">
                          Base currency
                        </label>
                        <select
                          value={currencyDraft}
                          onChange={(e) => setCurrencyDraft(e.target.value as 'USD' | 'EUR' | 'GBP')}
                          className={inputClass}
                        >
                          <option value="USD">USD ($)</option>
                          <option value="EUR">EUR (€)</option>
                          <option value="GBP">GBP (£)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[#a1a1aa] font-medium mb-1">
                          Sales tax rate (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          step="0.5"
                          value={taxRateDraft}
                          onChange={(e) => setTaxRateDraft(Number(e.target.value))}
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>

                      <div>
                        <label className="block text-[#a1a1aa] font-medium mb-1">
                          Express courier fee ($)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={expressFeeDraft}
                          onChange={(e) => setExpressFeeDraft(Number(e.target.value))}
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>

                      <div>
                        <label className="block text-[#a1a1aa] font-medium mb-1">
                          Standard courier fee ($)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={standardFeeDraft}
                          onChange={(e) => setStandardFeeDraft(Number(e.target.value))}
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>

                      <div>
                        <label className="block text-[#a1a1aa] font-medium mb-1">
                          Free shipping threshold ($)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={5000}
                          value={freeThresholdDraft}
                          onChange={(e) => setFreeThresholdDraft(Number(e.target.value))}
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#2a2a2f]">
                      <label className="flex items-center gap-2 text-[#d4d4d8] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={autoDeductDraft}
                          onChange={(e) => setAutoDeductDraft(e.target.checked)}
                          className="accent-white w-4 h-4 rounded"
                        />
                        <span>Automatically deduct per-size stock when orders confirm</span>
                      </label>

                      <button type="submit" className={primaryBtnClass}>
                        <Check className="w-3.5 h-3.5" />
                        <span>{commerceSavedNotice ? 'Saved' : 'Save settings'}</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* WooCommerce REST API v3 & Webhook Sync */}
                {(commerceSubView === 'all' || commerceSubView === 'woocommerce') && (
                  <div className={`${panelCardClass} p-5 space-y-4 text-xs`}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-white">
                            WooCommerce integration
                          </h3>
                          <span className="text-[#52525b]">·</span>
                          <span
                            className={`text-xs font-medium ${
                              wooStatus?.configured
                                ? 'text-emerald-400'
                                : wooStatus?.publicSyncActive
                                ? 'text-sky-300'
                                : 'text-amber-300'
                            }`}
                          >
                            {isLoadingWoo
                              ? 'Checking connection...'
                              : wooStatus?.configured
                              ? `Connected (${wooStatus.storeHost})`
                              : wooStatus?.publicSyncActive
                              ? `Public Store API active (${wooStatus.storeHost})`
                              : 'Credentials not configured'}
                          </span>
                        </div>
                        <p className="text-xs text-[#9a9aa0] mt-0.5">
                          Two-way product catalog, stock, and order synchronization via WooCommerce REST API v3 and Store API.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowWooCredsForm((v) => !v)}
                          className={secondaryBtnClass}
                        >
                          <Key className="w-3.5 h-3.5" />
                          <span>{showWooCredsForm ? 'Hide REST API' : 'REST API settings'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const token = await resolveOpsToken();
                            if (!token) return;
                            setWooBusyAction('test');
                            setWooNotice(null);
                            setWooError(null);
                            try {
                              const res = await testWooCommerceConnectionApi(token);
                              setWooTestResult(res);
                              setWooNotice(res.message);
                              await loadWooStatus();
                            } catch (err) {
                              setWooError(
                                err instanceof Error ? err.message : 'WooCommerce connection test failed.'
                              );
                            } finally {
                              setWooBusyAction(null);
                            }
                          }}
                          disabled={
                            wooBusyAction !== null ||
                            (!wooStatus?.configured && !wooStatus?.publicSyncActive)
                          }
                          className={`${secondaryBtnClass} disabled:opacity-50 disabled:cursor-not-allowed`}
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>{wooBusyAction === 'test' ? 'Testing...' : 'Test connection'}</span>
                        </button>
                      </div>
                    </div>

                    {(showWooCredsForm || (wooStatus && !wooStatus.configured)) && (
                      <div className="p-4 bg-[#141416] border border-[#2c2c31] rounded-lg text-[#d4d4d8] space-y-4">
                        <div className="space-y-1">
                          <p className="font-medium text-white">
                            Live WooCommerce REST API Connection (v3 — Environment or Saved Server Config)
                          </p>
                          <p className="text-[#9a9aa0] leading-relaxed">
                            Connect via the WooCommerce REST API (<span className="font-mono text-[#d4d4d8]">/wp-json/wc/v3</span>). In WordPress Admin go to{' '}
                            <span className="text-white">WooCommerce → Settings → Advanced → REST API → Add Key</span>, choose <span className="text-white">Read/Write</span> permissions, and paste the generated keys below. Secrets stay strictly server-side and are never exposed to storefront browsers.
                          </p>
                          {!wooStatus?.configured && (
                            <p className="text-amber-300 leading-relaxed pt-1">
                              Products can load via the Public Store API without keys, but fetching Orders and syncing stock requires your WooCommerce REST API Consumer Key (ck_...) and Consumer Secret (cs_...) with Read/Write permissions.
                            </p>
                          )}
                        </div>

                        <div className="p-2.5 rounded-lg bg-[#1a1a1f] border border-[#2b2b32] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#a1a1aa]">REST API Base Endpoint</span>
                          <span className="font-mono text-emerald-300 break-all">
                            {`${(wooStoreUrlDraft.trim() || 'https://store.offsideapparell.com').replace(/\/+$/, '')}/wp-json/wc/v3/`}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] text-[#a1a1aa] mb-1">
                              WooCommerce Store URL
                            </label>
                            <input
                              type="url"
                              value={wooStoreUrlDraft}
                              onChange={(e) => setWooStoreUrlDraft(e.target.value)}
                              placeholder="https://store.offsideapparell.com"
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#a1a1aa] mb-1">
                              REST API Webhook Secret (Optional)
                            </label>
                            <input
                              type="password"
                              value={wooWebhookSecretDraft}
                              onChange={(e) => setWooWebhookSecretDraft(e.target.value)}
                              placeholder="Leave blank to keep existing"
                              className={`${inputClass} font-mono`}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#a1a1aa] mb-1">
                              REST API Consumer Key (ck_...)
                            </label>
                            <input
                              type="password"
                              value={wooConsumerKeyDraft}
                              onChange={(e) => setWooConsumerKeyDraft(e.target.value)}
                              placeholder={wooStatus?.configured ? 'Saved (enter new key to replace)' : 'ck_...'}
                              className={`${inputClass} font-mono`}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#a1a1aa] mb-1">
                              REST API Consumer Secret (cs_...)
                            </label>
                            <input
                              type="password"
                              value={wooConsumerSecretDraft}
                              onChange={(e) => setWooConsumerSecretDraft(e.target.value)}
                              placeholder={wooStatus?.configured ? 'Saved (enter new secret to replace)' : 'cs_...'}
                              className={`${inputClass} font-mono`}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-[#71717a]">
                            Source:{' '}
                            {wooStatus?.credentialSource === 'env'
                              ? 'REST API environment secrets'
                              : wooStatus?.credentialSource === 'saved'
                              ? 'Saved REST API server configuration'
                              : 'Public Store API fallback (REST API keys missing)'}
                          </span>
                          <button
                            type="button"
                            disabled={wooBusyAction !== null || !wooStoreUrlDraft.trim()}
                            onClick={async () => {
                              const token = await resolveOpsToken();
                              if (!token) return;
                              setWooBusyAction('credentials');
                              setWooError(null);
                              setWooNotice(null);
                              try {
                                const payload: {
                                  storeUrl?: string;
                                  consumerKey?: string;
                                  consumerSecret?: string;
                                  webhookSecret?: string;
                                } = {
                                  storeUrl: wooStoreUrlDraft.trim(),
                                };
                                if (wooConsumerKeyDraft.trim()) {
                                  payload.consumerKey = wooConsumerKeyDraft.trim();
                                }
                                if (wooConsumerSecretDraft.trim()) {
                                  payload.consumerSecret = wooConsumerSecretDraft.trim();
                                }
                                if (wooWebhookSecretDraft.trim()) {
                                  payload.webhookSecret = wooWebhookSecretDraft.trim();
                                }
                                const res = await saveWooCommerceCredentialsApi(token, payload);
                                setWooStatus(res.status);
                                let backedUp = false;
                                if (isFirebaseAdmin) {
                                  try {
                                    backedUp = await saveWooSecretsInFirestore(payload);
                                  } catch {
                                    // Non-fatal if Firestore backup fails
                                  }
                                }
                                setWooConsumerKeyDraft('');
                                setWooConsumerSecretDraft('');
                                setWooWebhookSecretDraft('');
                                setWooNotice(
                                  `WooCommerce REST API settings saved for ${res.status.storeHost || wooStoreUrlDraft.trim()}${
                                    backedUp ? ' and backed up to your owner-only Cloud Firestore record.' : '.'
                                  }`
                                );
                              } catch (err) {
                                setWooError(
                                  err instanceof Error ? err.message : 'Failed to save WooCommerce REST API credentials.'
                                );
                              } finally {
                                setWooBusyAction(null);
                              }
                            }}
                            className={`${primaryBtnClass} disabled:opacity-50 disabled:cursor-not-allowed`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {wooBusyAction === 'credentials' ? 'Saving...' : 'Save REST API Settings'}
                            </span>
                          </button>
                        </div>

                        <div className="pt-3 border-t border-[#26262b] space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-white">
                              Paynow Zimbabwe API Credentials
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                paynowConfiguredStatus?.configured ? 'text-emerald-400' : 'text-amber-300'
                              }`}
                            >
                              {paynowConfiguredStatus?.configured
                                ? `Active (${paynowConfiguredStatus.source === 'saved' ? 'Saved' : 'Env'})`
                                : 'Not configured'}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                            <div>
                              <label className="block text-[11px] text-[#a1a1aa] mb-1">
                                Integration ID
                              </label>
                              <input
                                type="text"
                                value={paynowIdDraft}
                                onChange={(e) => setPaynowIdDraft(e.target.value)}
                                placeholder="e.g. 28323"
                                className={`${inputClass} font-mono`}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#a1a1aa] mb-1">
                                Integration Key
                              </label>
                              <input
                                type="password"
                                value={paynowKeyDraft}
                                onChange={(e) => setPaynowKeyDraft(e.target.value)}
                                placeholder="Integration UUID Key"
                                className={`${inputClass} font-mono`}
                              />
                            </div>
                            <button
                              type="button"
                              disabled={
                                wooBusyAction !== null ||
                                !paynowIdDraft.trim() ||
                                !paynowKeyDraft.trim()
                              }
                              onClick={async () => {
                                const token = await resolveOpsToken();
                                if (!token) return;
                                setWooBusyAction('paynow');
                                setWooError(null);
                                setWooNotice(null);
                                try {
                                  const res = await savePaynowCredentialsApi(token, {
                                    integrationId: paynowIdDraft.trim(),
                                    integrationKey: paynowKeyDraft.trim(),
                                  });
                                  let backedUp = false;
                                  if (isFirebaseAdmin) {
                                    try {
                                      backedUp = await savePaynowSecretsInFirestore({
                                        integrationId: paynowIdDraft.trim(),
                                        integrationKey: paynowKeyDraft.trim(),
                                      });
                                    } catch {
                                      // Non-fatal if Firestore backup fails
                                    }
                                  }
                                  setPaynowConfiguredStatus({
                                    configured: res.status.configured,
                                    source: res.status.credentialSource,
                                  });
                                  setPaynowIdDraft('');
                                  setPaynowKeyDraft('');
                                  setWooNotice(
                                    backedUp
                                      ? 'Paynow Zimbabwe credentials saved to server and backed up to your owner-only Cloud Firestore record.'
                                      : 'Paynow Zimbabwe credentials saved to server.'
                                  );
                                } catch (err) {
                                  setWooError(
                                    err instanceof Error ? err.message : 'Failed to save Paynow credentials.'
                                  );
                                } finally {
                                  setWooBusyAction(null);
                                }
                              }}
                              className={`${secondaryBtnClass} justify-center disabled:opacity-50 disabled:cursor-not-allowed`}
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>
                                {wooBusyAction === 'paynow' ? 'Saving...' : 'Save Paynow Keys'}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {wooError && (
                      <div className="p-3 bg-rose-950/50 border border-rose-700/50 rounded-lg text-rose-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <span>{wooError}</span>
                      </div>
                    )}

                    {wooNotice && (
                      <div className="p-3 bg-[#1d281f] border border-emerald-700/40 rounded-lg text-emerald-200 flex items-start gap-2">
                        <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{wooNotice}</span>
                      </div>
                    )}

                    {/* Sync Metrics Row */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                      <div className="p-3 bg-[#141416] border border-[#28282d] rounded-lg">
                        <span className="text-[11px] text-[#9a9aa0] block">Linked SKUs</span>
                        <span className="text-lg font-semibold font-mono text-white tabular-nums">
                          {wooStatus?.linkedProductsCount ?? 0}
                        </span>
                      </div>
                      <div className="p-3 bg-[#141416] border border-[#28282d] rounded-lg">
                        <span className="text-[11px] text-[#9a9aa0] block">Linked orders</span>
                        <span className="text-lg font-semibold font-mono text-white tabular-nums">
                          {wooStatus?.linkedOrdersCount ?? 0}
                        </span>
                      </div>
                      <div className="p-3 bg-[#141416] border border-[#28282d] rounded-lg">
                        <span className="text-[11px] text-[#9a9aa0] block">Webhook secret</span>
                        <span
                          className={`text-sm font-medium mt-0.5 block ${
                            wooStatus?.webhookSecretConfigured ? 'text-emerald-400' : 'text-[#a1a1aa]'
                          }`}
                        >
                          {wooStatus?.webhookSecretConfigured ? 'Verified' : 'Not set'}
                        </span>
                      </div>
                      <div className="p-3 bg-[#141416] border border-[#28282d] rounded-lg">
                        <span className="text-[11px] text-[#9a9aa0] block">Last sync</span>
                        <span className="text-xs font-mono text-[#e4e4e7] tabular-nums mt-0.5 block truncate">
                          {wooStatus?.lastSyncAt
                            ? new Date(wooStatus.lastSyncAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : wooTestResult?.latencyMs
                            ? `${wooTestResult.latencyMs}ms OK`
                            : 'Pending'}
                        </span>
                      </div>
                    </div>

                    {/* Sync Actions */}
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          const token = await resolveOpsToken();
                          if (!token) return;
                          setWooBusyAction('pull_products');
                          setWooNotice(null);
                          setWooError(null);
                          try {
                            const res = await pullWooProductsApi(token);
                            setWooStatus(res.status);
                            let notice = res.message;
                            if (isFirebaseAdmin && res.overlay?.createdProducts?.length) {
                              try {
                                const synced = await syncServerCatalogToFirestoreAsAdmin(
                                  res.overlay.createdProducts
                                );
                                if (synced > 0) {
                                  notice += ` Synced ${synced} new SKUs to Cloud Firestore.`;
                                }
                              } catch {
                                // Non-fatal if Firestore sync fails during Woo import
                              }
                            }
                            setWooNotice(notice);
                            await onStoreOverlayUpdated?.(res.overlay);
                          } catch (err) {
                            setWooError(
                              err instanceof Error ? err.message : 'Failed to import WooCommerce products.'
                            );
                          } finally {
                            setWooBusyAction(null);
                          }
                        }}
                        disabled={
                          wooBusyAction !== null ||
                          (!wooStatus?.configured && !wooStatus?.publicSyncActive)
                        }
                        className={`${primaryBtnClass} disabled:opacity-50 disabled:cursor-not-allowed`}
                      >
                        <ArrowDownToLine className="w-3.5 h-3.5" />
                        <span>
                          {wooBusyAction === 'pull_products'
                            ? 'Importing products...'
                            : 'Import products from Woo'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const token = await resolveOpsToken();
                          if (!token) return;
                          setWooBusyAction('push_products');
                          setWooNotice(null);
                          setWooError(null);
                          try {
                            const res = await pushWooProductsApi(token, products);
                            setWooStatus(res.status);
                            setWooNotice(res.message);
                            await onStoreOverlayUpdated?.(res.overlay);
                          } catch (err) {
                            setWooError(
                              err instanceof Error ? err.message : 'Failed to push catalog to WooCommerce.'
                            );
                          } finally {
                            setWooBusyAction(null);
                          }
                        }}
                        disabled={wooBusyAction !== null || !wooStatus?.configured}
                        className={`${secondaryBtnClass} disabled:opacity-50 disabled:cursor-not-allowed`}
                      >
                        <ArrowUpFromLine className="w-3.5 h-3.5" />
                        <span>
                          {wooBusyAction === 'push_products'
                            ? 'Pushing catalog...'
                            : 'Push catalog to Woo'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const token = await resolveOpsToken();
                          if (!token) return;
                          setWooBusyAction('pull_orders');
                          setWooNotice(null);
                          setWooError(null);
                          try {
                            const res = await pullWooOrdersApi(token);
                            setWooStatus(res.status);
                            setWooNotice(res.message);
                            await onStoreOverlayUpdated?.();
                          } catch (err) {
                            setWooError(
                              err instanceof Error ? err.message : 'Failed to import WooCommerce orders.'
                            );
                          } finally {
                            setWooBusyAction(null);
                          }
                        }}
                        disabled={wooBusyAction !== null || !wooStatus?.configured}
                        className={`${secondaryBtnClass} disabled:opacity-50 disabled:cursor-not-allowed`}
                      >
                        <Inbox className="w-3.5 h-3.5" />
                        <span>
                          {wooBusyAction === 'pull_orders'
                            ? 'Syncing orders...'
                            : 'Pull Woo orders'}
                        </span>
                      </button>
                    </div>

                    {/* Auto Order Sync & Incoming Webhook Endpoint */}
                    <div className="pt-3 border-t border-[#2a2a2f] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-[#d4d4d8] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(wooStatus?.autoSyncOrders)}
                          disabled={wooBusyAction !== null || !wooStatus}
                          onChange={async (e) => {
                            const token = await resolveOpsToken();
                            if (!token) return;
                            const nextVal = e.target.checked;
                            setWooBusyAction('settings');
                            setWooError(null);
                            try {
                              const res = await updateWooCommerceSettingsApi(token, nextVal);
                              setWooStatus(res.status);
                              setWooNotice(
                                nextVal
                                  ? 'Automatic order forwarding to WooCommerce enabled.'
                                  : 'Automatic order forwarding paused.'
                              );
                            } catch (err) {
                              setWooError(
                                err instanceof Error ? err.message : 'Could not update WooCommerce setting.'
                              );
                            } finally {
                              setWooBusyAction(null);
                            }
                          }}
                          className="accent-white w-4 h-4 rounded"
                        />
                        <span>Automatically forward new &amp; dispatched storefront orders to WooCommerce</span>
                      </label>

                      {wooStatus?.webhookUrl && (
                        <div className="flex items-center gap-2 bg-[#141416] border border-[#2c2c31] rounded-lg px-2.5 py-1.5 max-w-full">
                          <span className="text-[11px] text-[#71717a] shrink-0">Webhook:</span>
                          <span className="font-mono text-[11px] text-[#d4d4d8] truncate max-w-[260px]">
                            {wooStatus.webhookUrl}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(wooStatus.webhookUrl);
                              setCopiedWebhook(true);
                              setTimeout(() => setCopiedWebhook(false), 1800);
                            }}
                            className="p-1 text-[#a1a1aa] hover:text-white cursor-pointer shrink-0"
                            aria-label="Copy WooCommerce webhook URL"
                          >
                            {copiedWebhook ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Audit Logs */}
                {(commerceSubView === 'all' || commerceSubView === 'logs') && (
                  <div className={`${panelCardClass} overflow-hidden`}>
                    <div className="px-5 py-3.5 border-b border-[#2a2a2f] flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-white">
                        Storefront &amp; inventory audit log
                      </h3>
                      <span className="text-xs font-mono text-[#9a9aa0] tabular-nums">
                        {syncLogs.length} entries
                      </span>
                    </div>
                    <div className="divide-y divide-[#2a2a2f] max-h-72 overflow-y-auto text-xs">
                      {syncLogs.map((log) => (
                        <div
                          key={log.id}
                          className="px-5 py-3 flex items-start justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-[#71717a] font-mono text-[11px] tabular-nums">
                                {log.timestamp}
                              </span>
                              <span className="font-mono font-medium text-white">{log.event}</span>
                            </div>
                            <p className="text-[#9a9aa0] text-xs mt-0.5">{log.details}</p>
                          </div>
                          <span
                            className={`text-xs font-medium shrink-0 ${
                              log.status === 'success'
                                ? 'text-emerald-400'
                                : log.status === 'warning'
                                ? 'text-amber-300'
                                : 'text-sky-300'
                            }`}
                          >
                            {log.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ================= TAB: ANALYTICS ================= */}
            {activeTab === 'analytics' && (
              <div className="space-y-5 max-w-6xl">
                <div>
                  <h2 className="text-xl font-semibold text-white tracking-tight">Analytics</h2>
                  <p className="text-xs text-[#a1a1aa] mt-0.5">
                    Real-time inventory valuation, category breakdown, and order fulfillment metrics.
                  </p>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Catalog valuation</span>
                    <span className="text-2xl font-semibold font-mono text-white tabular-nums">
                      ${totalValuation.toLocaleString()}
                    </span>
                  </div>
                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Total SKU count</span>
                    <span className="text-2xl font-semibold font-mono text-white tabular-nums">
                      {products.length}
                    </span>
                  </div>
                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Average SKU price</span>
                    <span className="text-2xl font-semibold font-mono text-white tabular-nums">
                      $
                      {products.length > 0
                        ? Math.round(
                            products.reduce((acc, p) => acc + p.price, 0) / products.length
                          )
                        : 0}
                    </span>
                  </div>
                  <div className={`${panelCardClass} p-4`}>
                    <span className="text-xs text-[#a1a1aa] block mb-1">Healthy SKUs</span>
                    <span className="text-2xl font-semibold font-mono text-emerald-400 tabular-nums">
                      {products.length - breachedProducts.length}/{products.length}
                    </span>
                  </div>
                </div>

                {/* Valuation by Category */}
                <div className={`${panelCardClass} p-5 space-y-4`}>
                  <h3 className="text-sm font-semibold text-white">
                    Inventory valuation by category
                  </h3>
                  <div className="space-y-3">
                    {categorySummary.length === 0 ? (
                      <p className="text-xs text-[#9a9aa0]">No categories available.</p>
                    ) : (
                      categorySummary.map((cat) => {
                        const pct =
                          totalValuation > 0 ? Math.round((cat.value / totalValuation) * 100) : 0;
                        return (
                          <div key={cat.name} className="space-y-1.5 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-white">
                                {cat.name}{' '}
                                <span className="text-[#9a9aa0] font-normal">
                                  · {cat.count} SKUs · {cat.units} units
                                </span>
                              </span>
                              <span className="font-mono tabular-nums text-[#e4e4e7]">
                                ${cat.value.toLocaleString()} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-[#141416] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-white/85"
                                style={{ width: `${Math.max(2, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ================= TAB: SIGNED-UP USERS, STAFF ACCOUNTS & USER RIGHTS PROFILES ================= */}
            {activeTab === 'staff' && allowedTabs.includes('staff') && (
              <div className="space-y-5 max-w-6xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold text-white tracking-tight">
                      {isSuperuser ? 'Users & Staff' : 'Signed-up Users'}
                    </h2>
                    <p className="text-xs text-[#a1a1aa] mt-0.5">
                      {isSuperuser
                        ? 'View every signed-up customer and team account, provision staff, and manage rights profiles.'
                        : 'Browse all customer and team accounts registered on the storefront.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void loadRegisteredUsers()}
                      disabled={isLoadingUsers}
                      className={secondaryBtnClass}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isLoadingUsers ? 'animate-spin' : ''}`} />
                      <span>Refresh users</span>
                    </button>
                    {isSuperuser && (
                      <button
                        type="button"
                        onClick={() => {
                          setStaffSubView('profiles');
                          setShowNewProfileBuilder(!showNewProfileBuilder);
                        }}
                        className={primaryBtnClass}
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>{showNewProfileBuilder ? 'Close profile builder' : 'New rights profile'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Signed-up Users Directory (Visible to ALL staff & admins) */}
                {(staffSubView === 'users' || !isSuperuser) && (() => {
                  const q = usersSearch.trim().toLowerCase();
                  const filteredUsers = registeredUsers.filter((u) => {
                    if (usersRoleFilter !== 'all' && u.role !== usersRoleFilter) return false;
                    if (!q) return true;
                    return (
                      u.fullName.toLowerCase().includes(q) ||
                      u.username.toLowerCase().includes(q) ||
                      u.email.toLowerCase().includes(q)
                    );
                  });
                  const customerCount = registeredUsers.filter((u) => u.role === 'customer').length;
                  const staffCount = registeredUsers.filter((u) => u.role === 'staff').length;
                  const superCount = registeredUsers.filter((u) => u.role === 'superuser').length;

                  return (
                    <div className={`${panelCardClass} overflow-hidden`}>
                      <div className="p-4 sm:px-5 border-b border-[#2a2a2f] flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold text-white">
                            Signed-up accounts ({registeredUsers.length})
                          </h3>
                          <p className="text-[11px] text-[#9a9aa0] mt-0.5">
                            {customerCount} customers · {staffCount} staff · {superCount} superuser
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-[#71717a] absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={usersSearch}
                              onChange={(e) => setUsersSearch(e.target.value)}
                              placeholder="Search name, @user, email..."
                              className="bg-[#141416] border border-[#2c2c31] rounded-lg text-white pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[#71717a] w-56"
                            />
                          </div>
                          <div className="flex items-center gap-1 p-0.5 bg-[#141416] border border-[#2a2a2f] rounded-lg">
                            {(['all', 'customer', 'staff', 'superuser'] as const).map((r) => (
                              <button
                                key={r}
                                type="button"
                                onClick={() => setUsersRoleFilter(r)}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize cursor-pointer transition-colors ${
                                  usersRoleFilter === r
                                    ? 'bg-white text-[#111113] font-semibold'
                                    : 'text-[#a1a1aa] hover:text-white'
                                }`}
                              >
                                {r}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {usersError && (
                        <div className="m-4 p-3 bg-rose-950/50 border border-rose-700/50 rounded-xl text-rose-200 text-xs flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                          <span>{usersError}</span>
                        </div>
                      )}

                      {isLoadingUsers ? (
                        <div className="p-8 text-center text-xs text-[#9a9aa0]">
                          Loading signed-up users...
                        </div>
                      ) : filteredUsers.length === 0 ? (
                        <div className="p-8 text-center text-xs text-[#9a9aa0]">
                          {registeredUsers.length === 0
                            ? 'No users have signed up yet.'
                            : 'No accounts match your search or role filter.'}
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-[#18181b] text-[#9a9aa0] border-b border-[#2a2a2f]">
                              <tr>
                                <th className="px-4 py-2.5 font-medium">User</th>
                                <th className="px-4 py-2.5 font-medium">Email</th>
                                <th className="px-4 py-2.5 font-medium">Role</th>
                                <th className="px-4 py-2.5 font-medium">Status</th>
                                <th className="px-4 py-2.5 font-medium text-right">Orders</th>
                                <th className="px-4 py-2.5 font-medium text-right">Joined</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#2a2a2f]">
                              {filteredUsers.map((u) => (
                                <tr key={`${u.role}-${u.id}`} className="hover:bg-[#1f1f24] transition-colors">
                                  <td className="px-4 py-3">
                                    <div className="font-semibold text-white">{u.fullName}</div>
                                    <div className="font-mono text-[11px] text-[#8e8e93]">@{u.username}</div>
                                  </td>
                                  <td className="px-4 py-3 font-mono text-[#d4d4d8]">{u.email}</td>
                                  <td className="px-4 py-3">
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium capitalize ${
                                        u.role === 'superuser'
                                          ? 'bg-amber-950/60 text-amber-200 border border-amber-700/40'
                                          : u.role === 'staff'
                                          ? 'bg-sky-950/60 text-sky-200 border border-sky-700/40'
                                          : 'bg-[#27272c] text-[#e4e4e7] border border-[#38383f]'
                                      }`}
                                    >
                                      {u.role === 'staff' && u.rightsProfileName
                                        ? `Staff · ${u.rightsProfileName}`
                                        : u.role}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3">
                                    <span
                                      className={
                                        u.active ? 'text-emerald-400 font-medium' : 'text-rose-400 font-medium'
                                      }
                                    >
                                      {u.active ? 'Active' : 'Suspended'}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-right font-mono tabular-nums text-white">
                                    {u.orderCount}
                                  </td>
                                  <td className="px-4 py-3 text-right font-mono text-[11px] text-[#9a9aa0]">
                                    {new Date(u.createdAt).toLocaleDateString()}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {isSuperuser && staffError && (
                  <div className="p-3 bg-rose-950/50 border border-rose-700/50 rounded-xl text-rose-200 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{staffError}</span>
                  </div>
                )}

                {isSuperuser && staffNotice && (
                  <div className="p-3 bg-[#1d281f] border border-emerald-700/40 rounded-xl text-emerald-200 text-xs flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{staffNotice}</span>
                  </div>
                )}

                {/* Reusable Rights Profiles */}
                {isSuperuser && (staffSubView === 'profiles' || staffSubView === 'directory') && (
                  <div className={`${panelCardClass} p-5 space-y-4`}>
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-white">
                        Rights assignment profiles ({rightsProfiles.length})
                      </h3>
                      <span className="text-xs text-[#9a9aa0]">
                        Reusable templates when assigning team permissions
                      </span>
                    </div>

                    {showNewProfileBuilder && (
                      <form
                        onSubmit={handleCreateCustomProfile}
                        className="p-4 rounded-xl bg-[#18181b] border border-[#303036] space-y-3 text-xs"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[#a1a1aa] font-medium mb-1">
                              Profile name *
                            </label>
                            <input
                              type="text"
                              required
                              value={customProfileName}
                              onChange={(e) => setCustomProfileName(e.target.value)}
                              placeholder="e.g. Warehouse Picker"
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-[#a1a1aa] font-medium mb-1">
                              Description
                            </label>
                            <input
                              type="text"
                              value={customProfileDesc}
                              onChange={(e) => setCustomProfileDesc(e.target.value)}
                              placeholder="Short summary of operational scope..."
                              className={inputClass}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {STAFF_PERMISSION_CATALOG.map((meta) => {
                            const checked = customProfilePerms.includes(meta.key);
                            return (
                              <label
                                key={meta.key}
                                className={`p-2.5 rounded-lg border cursor-pointer flex items-start gap-2 ${
                                  checked
                                    ? 'bg-[#2a2a30] border-white/50 text-white'
                                    : 'bg-[#141416] border-[#2c2c31] text-[#a1a1aa]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setCustomProfilePerms((prev) =>
                                      prev.includes(meta.key)
                                        ? prev.filter((p) => p !== meta.key)
                                        : [...prev, meta.key]
                                    )
                                  }
                                  className="accent-white mt-0.5"
                                />
                                <div>
                                  <span className="text-[11px] text-[#9a9aa0] block">
                                    {meta.module}
                                  </span>
                                  <span className="font-medium block text-xs text-white">
                                    {meta.label}
                                  </span>
                                </div>
                              </label>
                            );
                          })}
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setShowNewProfileBuilder(false)}
                            className={secondaryBtnClass}
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={isSavingProfile}
                            className={primaryBtnClass}
                          >
                            {isSavingProfile ? 'Saving...' : 'Save rights profile'}
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {rightsProfiles.map((prof) => (
                        <div
                          key={prof.id}
                          className="p-3.5 rounded-xl bg-[#18181b] border border-[#2c2c31] flex flex-col justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-semibold text-white">{prof.name}</span>
                              {prof.builtIn ? (
                                <span className="text-[11px] text-[#71717a]">Built-in</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCustomProfile(prof)}
                                  className="text-[#71717a] hover:text-rose-400 cursor-pointer"
                                  title="Delete custom profile"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <p className="text-xs text-[#9a9aa0] mt-1 leading-snug">
                              {prof.description}
                            </p>
                          </div>

                          <p className="text-[11px] text-[#a1a1aa] pt-1">
                            {prof.permissions.map(permissionLabel).join(' · ')}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Provision New Staff Form */}
                {isSuperuser && (staffSubView === 'create' || staffSubView === 'directory') && (
                  <form
                    onSubmit={handleCreateStaffSubmit}
                    className={`${panelCardClass} p-5 space-y-4 text-xs`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <UserPlus className="w-4 h-4 text-white" />
                        <h3 className="text-sm font-semibold text-white">Add staff account</h3>
                      </div>
                      <span className="text-xs text-[#a1a1aa]">
                        Selected: {newStaffProfileName} ({newStaffPermissions.length} rights)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[#a1a1aa] font-medium mb-1">
                          Full name *
                        </label>
                        <input
                          type="text"
                          required
                          value={newStaffFullName}
                          onChange={(e) => setNewStaffFullName(e.target.value)}
                          placeholder="Alex Mercer"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="block text-[#a1a1aa] font-medium mb-1">
                          Username *
                        </label>
                        <input
                          type="text"
                          required
                          value={newStaffUsername}
                          onChange={(e) => setNewStaffUsername(e.target.value)}
                          placeholder="amercer_ops"
                          className={`${inputClass} font-mono`}
                        />
                      </div>

                      <div>
                        <label className="block text-[#a1a1aa] font-medium mb-1">
                          Work email *
                        </label>
                        <input
                          type="email"
                          required
                          value={newStaffEmail}
                          onChange={(e) => setNewStaffEmail(e.target.value)}
                          placeholder="alex@offside.com"
                          className={`${inputClass} font-mono`}
                        />
                      </div>

                      <div>
                        <label className="block text-[#a1a1aa] font-medium mb-1">
                          Temporary password *
                        </label>
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={newStaffPassword}
                          onChange={(e) => setNewStaffPassword(e.target.value)}
                          placeholder="Min 8 characters"
                          className={`${inputClass} font-mono`}
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#2a2a2f] space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <label className="text-xs font-medium text-[#e4e4e7]">
                          Assign rights profile
                        </label>
                        <select
                          value={newStaffSelectedProfileId}
                          onChange={(e) => handleSelectProfileForNewStaff(e.target.value)}
                          aria-label="Select initial user rights profile"
                          className="bg-[#141416] border border-[#303036] rounded-lg text-white px-3 py-1.5 text-xs focus:outline-none focus:border-[#71717a]"
                        >
                          {rightsProfiles.map((prof) => (
                            <option key={prof.id} value={prof.id}>
                              {prof.name} ({prof.permissions.length} rights)
                            </option>
                          ))}
                          {newStaffSelectedProfileId === 'custom' && (
                            <option value="custom">
                              Custom Selection ({newStaffPermissions.length} rights)
                            </option>
                          )}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {STAFF_PERMISSION_CATALOG.map((meta) => {
                          const checked = newStaffPermissions.includes(meta.key);
                          return (
                            <label
                              key={meta.key}
                              className={`p-2.5 rounded-lg border cursor-pointer flex items-start gap-2 transition-colors ${
                                checked
                                  ? 'bg-[#2a2a30] border-white/50 text-white'
                                  : 'bg-[#18181b] border-[#2c2c31] text-[#a1a1aa]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleNewStaffPermission(meta.key)}
                                className="accent-white mt-0.5"
                              />
                              <div className="min-w-0">
                                <span className="text-[11px] text-[#9a9aa0] block">
                                  {meta.module}
                                </span>
                                <span className="font-medium text-xs block text-white">
                                  {meta.label}
                                </span>
                                <span className="text-[11px] text-[#71717a] block leading-tight mt-0.5">
                                  {meta.description}
                                </span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button type="submit" disabled={isCreatingStaff} className={primaryBtnClass}>
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{isCreatingStaff ? 'Creating...' : 'Create staff account'}</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Staff List */}
                {isSuperuser && staffSubView !== 'users' && (
                  <div className={`${panelCardClass} overflow-hidden`}>
                  <div className="px-5 py-3.5 border-b border-[#2a2a2f]">
                    <h3 className="text-sm font-semibold text-white">
                      Authorized staff accounts ({staffList.length})
                    </h3>
                  </div>

                  {isLoadingStaff ? (
                    <div className="p-8 text-center text-xs text-[#9a9aa0]">
                      Loading staff directory...
                    </div>
                  ) : staffList.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#9a9aa0]">
                      No staff accounts added yet. Use the form above to provision your team.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#2a2a2f]">
                      {staffList.map((member) => {
                        const isEditingRights = editingRightsStaffId === member.id;
                        const memberPerms = member.permissions || [];
                        return (
                          <div key={member.id} className="p-4 space-y-3 text-xs">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-white text-sm">
                                    {member.fullName}
                                  </span>
                                  <span className="font-mono text-[#a1a1aa]">
                                    @{member.username}
                                  </span>
                                  <span className="text-[#52525b]">·</span>
                                  <span
                                    className={
                                      member.active
                                        ? 'text-emerald-400 font-medium'
                                        : 'text-rose-400 font-medium'
                                    }
                                  >
                                    {member.active ? 'Active' : 'Suspended'}
                                  </span>
                                  <span className="text-[#52525b]">·</span>
                                  <span className="text-sky-300">
                                    {member.rightsProfileName || 'Custom'}
                                  </span>
                                </div>

                                <p className="text-xs text-[#9a9aa0] font-mono">
                                  {member.email} · Added{' '}
                                  {new Date(member.createdAt).toLocaleDateString()}
                                  {member.createdBy ? ` by @${member.createdBy}` : ''}
                                </p>

                                <p className="text-[11px] text-[#71717a]">
                                  {memberPerms.length === 0
                                    ? 'No operational rights assigned'
                                    : memberPerms.map(permissionLabel).join(' · ')}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openStaffRightsEditor(member)}
                                  className={isEditingRights ? primaryBtnClass : secondaryBtnClass}
                                >
                                  <Key className="w-3.5 h-3.5" />
                                  <span>{isEditingRights ? 'Close rights' : 'Edit rights'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleStaffActive(member)}
                                  className={secondaryBtnClass}
                                >
                                  {member.active ? 'Suspend' : 'Activate'}
                                </button>

                                {confirmDeleteStaffId === member.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteStaffMember(member.id)}
                                      className="px-2.5 py-1.5 bg-rose-700 hover:bg-rose-600 text-white rounded-lg text-xs cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteStaffId(null)}
                                      className={secondaryBtnClass}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteStaffId(member.id)}
                                    className="p-1.5 text-[#71717a] hover:text-rose-400 cursor-pointer"
                                    title="Remove Staff Account"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {isEditingRights && (
                              <div className="p-4 rounded-xl bg-[#18181b] border border-[#303036] space-y-4">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#2a2a2f]">
                                  <div>
                                    <span className="text-xs font-semibold text-white block">
                                      Rights assignment — @{member.username}
                                    </span>
                                    <span className="text-xs text-[#9a9aa0]">
                                      Apply a role template or toggle individual module rights.
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditStaffPermissions([...ALL_STAFF_PERMISSIONS]);
                                        setEditStaffProfileName('Full Operations Staff');
                                      }}
                                      className={secondaryBtnClass}
                                    >
                                      Grant all
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditStaffPermissions([]);
                                        setEditStaffProfileName('Unassigned (No Access)');
                                      }}
                                      className={secondaryBtnClass}
                                    >
                                      Revoke all
                                    </button>
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-xs text-[#a1a1aa] mb-1">
                                      Apply profile template
                                    </label>
                                    <select
                                      value=""
                                      onChange={(e) => {
                                        if (e.target.value) applyProfileToEditingStaff(e.target.value);
                                      }}
                                      className={inputClass}
                                    >
                                      <option value="">Choose a profile template...</option>
                                      {rightsProfiles.map((prof) => (
                                        <option key={prof.id} value={prof.id}>
                                          {prof.name} ({prof.permissions.length} rights)
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  <div>
                                    <label className="block text-xs text-[#a1a1aa] mb-1">
                                      Assigned profile title
                                    </label>
                                    <input
                                      type="text"
                                      value={editStaffProfileName}
                                      onChange={(e) => setEditStaffProfileName(e.target.value)}
                                      placeholder="e.g. Dispatch Coordinator"
                                      className={inputClass}
                                    />
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  {PERMISSION_MODULES.map((moduleName) => {
                                    const modulePerms = STAFF_PERMISSION_CATALOG.filter(
                                      (p) => p.module === moduleName
                                    );
                                    return (
                                      <div
                                        key={moduleName}
                                        className="p-3 rounded-lg bg-[#141416] border border-[#2c2c31] space-y-2"
                                      >
                                        <span className="text-xs font-medium text-white block">
                                          {moduleName}
                                        </span>
                                        {modulePerms.map((meta) => {
                                          const checked = editStaffPermissions.includes(meta.key);
                                          return (
                                            <label
                                              key={meta.key}
                                              className={`p-2 rounded-lg border cursor-pointer flex items-start gap-2 transition-colors ${
                                                checked
                                                  ? 'bg-[#2a2a30] border-white/50 text-white'
                                                  : 'bg-[#18181b] border-[#2c2c31] text-[#a1a1aa]'
                                              }`}
                                            >
                                              <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() =>
                                                  toggleEditingStaffPermission(meta.key)
                                                }
                                                className="accent-white mt-0.5"
                                              />
                                              <div>
                                                <span className="font-medium text-xs block text-white">
                                                  {meta.label}
                                                </span>
                                                <span className="text-[11px] text-[#71717a] block leading-tight">
                                                  {meta.description}
                                                </span>
                                              </div>
                                            </label>
                                          );
                                        })}
                                      </div>
                                    );
                                  })}
                                </div>

                                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2a2a2f]">
                                  <button
                                    type="button"
                                    onClick={() => setEditingRightsStaffId(null)}
                                    className={secondaryBtnClass}
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSavingStaffRights}
                                    onClick={() => handleSaveStaffRights(member)}
                                    className={primaryBtnClass}
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>
                                      {isSavingStaffRights ? 'Saving...' : 'Save rights assignment'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
