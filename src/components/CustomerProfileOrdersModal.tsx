import React, { useState, useEffect } from 'react';
import { User, signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  CustomerOrderRecord,
  OrderPrivateShippingInfo,
  SessionAccount,
} from '../types/store';
import {
  subscribeToCustomerOrders,
  getOrderShippingDetailsFromFirestore,
  getInvoiceByOrderNumberFromFirestore,
} from '../services/firestore';
import {
  fetchMyServerOrdersApi,
  fetchOrderShippingOnServerApi,
  fetchOrderInvoiceOnServerApi,
} from '../services/authApi';
import {
  buildInvoiceFromOrderRecord,
  buildInvoiceFromPersistedInvoice,
  downloadSalesOrderInvoicePdf,
} from '../utils/invoicePdf';
import {
  X,
  User as UserIcon,
  Package,
  Truck,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  Search,
  LogOut,
  ShieldCheck,
  MapPin,
  CreditCard,
  ShoppingBag,
  AlertTriangle,
  LogIn,
  Download,
} from 'lucide-react';

interface CustomerProfileOrdersModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  sessionAccount: SessionAccount | null;
  authToken: string | null;
  onOpenLoginModal: (mode?: 'login' | 'signup') => void;
  onLogoutAll: () => Promise<void> | void;
  onTrackOrder: (orderNumber: string) => void;
  onExploreCollection: () => void;
}

const STATUS_FILTERS = ['All', 'Confirmed', 'Preparing Shipment', 'Dispatched', 'Delivered'] as const;

export const CustomerProfileOrdersModal: React.FC<CustomerProfileOrdersModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  sessionAccount,
  authToken,
  onOpenLoginModal,
  onLogoutAll,
  onTrackOrder,
  onExploreCollection,
}) => {
  const [firestoreOrders, setFirestoreOrders] = useState<CustomerOrderRecord[]>([]);
  const [serverOrders, setServerOrders] = useState<CustomerOrderRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>('All');
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [shippingByOrder, setShippingByOrder] = useState<
    Record<string, OrderPrivateShippingInfo | null>
  >({});
  const [loadingShippingFor, setLoadingShippingFor] = useState<string | null>(null);
  const [downloadingInvoiceFor, setDownloadingInvoiceFor] = useState<string | null>(null);

  const isFirebaseVerified = Boolean(currentUser && currentUser.emailVerified);
  const isAuthenticated = Boolean(sessionAccount || isFirebaseVerified);

  useEffect(() => {
    if (!isOpen || !isFirebaseVerified || !currentUser) {
      setFirestoreOrders([]);
      return;
    }

    setIsLoading(true);
    const unsub = subscribeToCustomerOrders(currentUser.uid, (fetched) => {
      setFirestoreOrders(fetched);
      setIsLoading(false);
    });

    return () => unsub();
  }, [isOpen, isFirebaseVerified, currentUser]);

  useEffect(() => {
    if (!isOpen || (!sessionAccount && !isFirebaseVerified)) {
      setServerOrders([]);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    const loadServerOrders = async () => {
      let token = authToken;
      if (!token && currentUser) {
        token = await currentUser.getIdToken();
      }
      if (!token) return;
      const res = await fetchMyServerOrdersApi(token);
      if (!cancelled) {
        setServerOrders(res.orders || []);
      }
    };

    loadServerOrders()
      .catch((err) => {
        console.warn('Could not load account orders:', err);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, sessionAccount, authToken, isFirebaseVerified, currentUser]);

  const orders: CustomerOrderRecord[] = React.useMemo(() => {
    const map = new Map<string, CustomerOrderRecord>();
    for (const o of firestoreOrders) map.set(o.orderNumber, { ...o, source: 'firestore' });
    for (const o of serverOrders) map.set(o.orderNumber, { ...o, source: 'server' });
    return Array.from(map.values()).sort((a, b) => b.createdAtMillis - a.createdAtMillis);
  }, [firestoreOrders, serverOrders]);

  useEffect(() => {
    if (isOpen && orders.length > 0 && !expandedOrder) {
      setExpandedOrder(orders[0].orderNumber);
    }
  }, [isOpen, orders, expandedOrder]);

  useEffect(() => {
    if (!isOpen || !expandedOrder || !isAuthenticated) return;
    if (expandedOrder in shippingByOrder) return;

    const targetOrder = orders.find((o) => o.orderNumber === expandedOrder);
    let cancelled = false;
    setLoadingShippingFor(expandedOrder);

    const loadShipping = async (): Promise<OrderPrivateShippingInfo | null> => {
      let token = authToken;
      if (!token && currentUser) {
        try {
          token = await currentUser.getIdToken();
        } catch {
          token = null;
        }
      }
      if (targetOrder?.source === 'server' && token) {
        const srv = await fetchOrderShippingOnServerApi(token, expandedOrder);
        return srv.shipping;
      }
      if (isFirebaseVerified) {
        const fsInfo = await getOrderShippingDetailsFromFirestore(expandedOrder);
        if (fsInfo) return fsInfo;
      }
      if (token) {
        const srv = await fetchOrderShippingOnServerApi(token, expandedOrder);
        return srv.shipping;
      }
      return null;
    };

    loadShipping()
      .then((info) => {
        if (!cancelled) {
          setShippingByOrder((prev) => ({ ...prev, [expandedOrder]: info }));
        }
      })
      .catch((err) => {
        console.warn('Could not load private shipping info:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingShippingFor(null);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, expandedOrder, isAuthenticated, isFirebaseVerified, authToken, currentUser, orders, shippingByOrder]);

  if (!isOpen) return null;

  const handleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await onLogoutAll();
      setFirestoreOrders([]);
      setServerOrders([]);
      setShippingByOrder({});
      setExpandedOrder(null);
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  const handleDownloadInvoice = async (order: CustomerOrderRecord) => {
    setDownloadingInvoiceFor(order.orderNumber);
    try {
      let token = authToken;
      if (!token && currentUser) {
        try {
          token = await currentUser.getIdToken();
        } catch {
          token = null;
        }
      }
      if (order.source === 'server' && token) {
        const res = await fetchOrderInvoiceOnServerApi(token, order.orderNumber);
        await downloadSalesOrderInvoicePdf(
          buildInvoiceFromPersistedInvoice(res.invoice, res.shipping)
        );
        return;
      }

      let shipping = shippingByOrder[order.orderNumber] ?? null;
      if (!shipping && isFirebaseVerified) {
        shipping = await getOrderShippingDetailsFromFirestore(order.orderNumber);
      }

      if (isFirebaseVerified) {
        const fsInvoice = await getInvoiceByOrderNumberFromFirestore(order.orderNumber);
        if (fsInvoice) {
          await downloadSalesOrderInvoicePdf(
            buildInvoiceFromPersistedInvoice(fsInvoice, shipping)
          );
          return;
        }
      }

      if (token) {
        try {
          const res = await fetchOrderInvoiceOnServerApi(token, order.orderNumber);
          await downloadSalesOrderInvoicePdf(
            buildInvoiceFromPersistedInvoice(res.invoice, res.shipping || shipping)
          );
          return;
        } catch {
          // Fall back to constructing PDF from order record
        }
      }

      await downloadSalesOrderInvoicePdf(buildInvoiceFromOrderRecord(order, shipping));
    } catch (err) {
      console.error('Invoice PDF download failed:', err);
    } finally {
      setDownloadingInvoiceFor(null);
    }
  };

  const filteredOrders = orders.filter((ord) => {
    const matchesStatus = statusFilter === 'All' || ord.status === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      ord.orderNumber.toLowerCase().includes(q) ||
      ord.items.some((it) => it.title.toLowerCase().includes(q));
    return matchesStatus && matchesSearch;
  });

  const totalSpend = orders.reduce((sum, o) => sum + o.total, 0);
  const activeShipments = orders.filter((o) => o.status !== 'Delivered').length;

  const getStatusBadgeStyle = (status: string) => {
    switch (status) {
      case 'Delivered':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Dispatched':
        return 'bg-[#0B1B3B] text-white border-[#0B1B3B]';
      case 'Preparing Shipment':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      default:
        return 'bg-slate-100 text-[#0B1B3B] border-slate-200';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'Delivered':
        return <CheckCircle2 className="w-3.5 h-3.5" />;
      case 'Dispatched':
        return <Truck className="w-3.5 h-3.5" />;
      case 'Preparing Shipment':
        return <Clock className="w-3.5 h-3.5" />;
      default:
        return <Package className="w-3.5 h-3.5" />;
    }
  };

  const displayName =
    sessionAccount?.fullName || currentUser?.displayName || 'Verified Customer';
  const displayEmail = sessionAccount?.email || currentUser?.email || '';

  const initials = (displayName || displayEmail || 'OA')
    .split(/\s+/)
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0B1B3B]/70 backdrop-blur-md flex items-center justify-center p-4 md:p-6">
      <div
        className="relative bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#0B1B3B] text-white flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-[#152D5C] border border-[#2B4E93] rounded-lg flex items-center justify-center text-[#FF6B6E]">
              <UserIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold uppercase tracking-tight flex items-center gap-2">
                <span>Customer Profile &amp; Order History</span>
                <span className="text-[10px] font-mono bg-[#D62328] text-white px-2 py-0.5 rounded">
                  Account Sync
                </span>
              </h3>
              <p className="text-xs text-slate-300">
                Real-Time Order Summaries, Itemized Receipts &amp; Dispatch Status
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Order History"
            className="p-1.5 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 md:p-8 space-y-6 flex-1">
          {!isAuthenticated ? (
            <div className="p-8 bg-[#F6F8FC] border border-slate-200 rounded-2xl text-center max-w-lg mx-auto space-y-5">
              <div className="w-12 h-12 bg-[#0B1B3B] rounded-xl flex items-center justify-center mx-auto text-[#FF6B6E]">
                <ShieldCheck className="w-6 h-6" />
              </div>

              <div>
                <h4 className="text-lg font-extrabold text-[#0B1B3B] uppercase tracking-tight">
                  Sign In to Access Your Order History
                </h4>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  Log in or sign up for an Offside Apparell account (or use Google Sign-In) to view
                  your saved orders, delivery addresses, and live shipment dispatch updates.
                </p>
              </div>

              {authError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-[#D62328] text-xs font-mono flex items-start gap-2 text-left">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLoginModal('login');
                  }}
                  className="w-full py-3 bg-[#0B1B3B] hover:bg-[#D62328] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Login</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLoginModal('signup');
                  }}
                  className="w-full py-3 bg-white hover:bg-slate-50 text-[#0B1B3B] border border-slate-300 font-bold uppercase tracking-wider text-xs rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserIcon className="w-4 h-4 text-[#D62328]" />
                  <span>Sign Up</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleSignIn}
                disabled={isSigningIn}
                className="w-full py-2.5 bg-white hover:bg-slate-50 text-[#0B1B3B] border border-slate-200 rounded-lg font-mono font-semibold uppercase tracking-wider text-xs transition-all flex items-center justify-center gap-2.5 disabled:opacity-50 cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>{isSigningIn ? 'Authenticating...' : 'Sign in with Google'}</span>
              </button>
            </div>
          ) : (
            <>
              {/* Athlete Account Strip & KPIs */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-6 p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {currentUser?.photoURL && !sessionAccount ? (
                      <img
                        src={currentUser.photoURL}
                        alt={displayName}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-[#0B1B3B] text-white flex items-center justify-center font-mono font-bold text-sm shrink-0">
                        {initials}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0B1B3B] truncate">
                        {displayName}
                        {sessionAccount && (
                          <span className="ml-1.5 text-[11px] font-mono text-[#D62328]">
                            @{sessionAccount.username}
                          </span>
                        )}
                      </p>
                      <p className="text-xs font-mono text-slate-500 truncate">{displayEmail}</p>
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-[#D62328] mt-0.5 uppercase">
                        <ShieldCheck className="w-3 h-3" />
                        <span>
                          {sessionAccount ? `${sessionAccount.role} Account` : 'Verified Google Profile'}
                        </span>
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="px-3 py-1.5 bg-white hover:bg-red-50 text-[#0B1B3B] hover:text-[#D62328] border border-slate-200 hover:border-red-200 rounded-lg text-[11px] font-mono uppercase tracking-wider transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>Sign Out</span>
                  </button>
                </div>

                <div className="md:col-span-2 p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl">
                  <span className="text-[10px] font-mono uppercase text-slate-500 block">
                    Total Orders
                  </span>
                  <span className="text-2xl font-extrabold font-mono text-[#0B1B3B] tabular-nums mt-1 block">
                    {orders.length}
                  </span>
                </div>

                <div className="md:col-span-2 p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl">
                  <span className="text-[10px] font-mono uppercase text-slate-500 block">
                    In Progress
                  </span>
                  <span className="text-2xl font-extrabold font-mono text-[#D62328] tabular-nums mt-1 block">
                    {activeShipments}
                  </span>
                </div>

                <div className="md:col-span-2 p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl">
                  <span className="text-[10px] font-mono uppercase text-slate-500 block">
                    Total Spent
                  </span>
                  <span className="text-2xl font-extrabold font-mono text-[#0B1B3B] tabular-nums mt-1 block">
                    ${totalSpend}
                  </span>
                </div>
              </div>

              {/* Filter & Search Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F6F8FC] border border-slate-200 rounded-xl p-3.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by order # (OF-...) or garment name"
                    className="w-full bg-white border border-slate-200 rounded-lg text-[#0B1B3B] pl-8 pr-3 py-1.5 text-xs font-mono focus:outline-none focus:border-[#0B1B3B]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {STATUS_FILTERS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono uppercase tracking-wider border transition-colors cursor-pointer ${
                        statusFilter === st
                          ? 'bg-[#0B1B3B] text-white border-[#0B1B3B] font-bold'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-[#0B1B3B]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Orders List */}
              {isLoading ? (
                <div className="py-12 text-center text-xs font-mono text-slate-500">
                  Loading order history...
                </div>
              ) : filteredOrders.length === 0 ? (
                <div className="p-10 bg-[#F6F8FC] border border-slate-200 rounded-xl text-center space-y-4">
                  <ShoppingBag className="w-8 h-8 text-slate-400 mx-auto" />
                  <div>
                    <p className="text-sm font-bold text-[#0B1B3B] uppercase">
                      {orders.length === 0 ? 'No Completed Orders Yet' : 'No Matching Orders'}
                    </p>
                    <p className="text-xs text-slate-600 mt-1">
                      {orders.length === 0
                        ? 'Orders you complete at checkout will automatically appear here with live dispatch status.'
                        : 'Try clearing your search filter to view all past orders.'}
                    </p>
                  </div>
                  {orders.length === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onExploreCollection();
                      }}
                      className="px-6 py-2.5 bg-[#D62328] hover:bg-[#B31B20] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-colors cursor-pointer"
                    >
                      Explore Collection
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredOrders.map((order) => {
                    const isExpanded = expandedOrder === order.orderNumber;
                    const shippingInfo = shippingByOrder[order.orderNumber];
                    const itemCount = order.items.reduce((acc, i) => acc + i.quantity, 0);

                    return (
                      <div
                        key={order.orderNumber}
                        className="bg-white border border-slate-200 rounded-xl overflow-hidden transition-colors"
                      >
                        {/* Order Summary Row */}
                        <div
                          onClick={() =>
                            setExpandedOrder(isExpanded ? null : order.orderNumber)
                          }
                          className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer hover:bg-[#F6F8FC] transition-colors"
                        >
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="font-mono font-bold text-sm text-[#0B1B3B]">
                                #{order.orderNumber}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold border ${getStatusBadgeStyle(
                                  order.status
                                )}`}
                              >
                                {getStatusIcon(order.status)}
                                <span>{order.status}</span>
                              </span>
                              <span className="text-xs font-mono text-slate-500">
                                {order.date}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              {itemCount} {itemCount === 1 ? 'garment' : 'garments'} ·{' '}
                              <span>
                                {order.shippingMethod === 'express'
                                  ? 'Express Priority Courier'
                                  : 'Standard Delivery Courier'}
                              </span>{' '}
                              · Est. Delivery:{' '}
                              <span className="font-mono font-semibold text-[#D62328]">
                                {order.estimatedDelivery}
                              </span>
                            </p>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-4">
                            <div className="text-left sm:text-right">
                              <span className="text-[10px] font-mono uppercase text-slate-500 block">
                                Total Paid
                              </span>
                              <span className="text-base font-extrabold font-mono text-[#0B1B3B] tabular-nums">
                                ${order.total} USD
                              </span>
                            </div>

                            <div className="p-1.5 bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B]">
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Expanded Order Summary Details */}
                        {isExpanded && (
                          <div className="px-4 sm:px-5 pb-5 pt-4 border-t border-slate-200 bg-[#F6F8FC] space-y-5">
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                              {/* Itemized Line Items */}
                              <div className="md:col-span-7 space-y-2.5">
                                <h5 className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                                  Order Line Items ({order.items.length})
                                </h5>
                                <div className="space-y-2">
                                  {order.items.map((item, idx) => (
                                    <div
                                      key={`${order.orderNumber}-${idx}`}
                                      className="p-3 bg-white border border-slate-200 rounded-lg flex items-center justify-between text-xs"
                                    >
                                      <div>
                                        <p className="font-bold text-[#0B1B3B]">{item.title}</p>
                                        <span className="text-[11px] font-mono text-slate-500">
                                          Size: {item.size}
                                          {item.color ? ` · ${item.color}` : ''} · Qty:{' '}
                                          {item.quantity}
                                        </span>
                                      </div>
                                      <span className="font-mono font-bold text-[#0B1B3B] tabular-nums">
                                        ${item.price * item.quantity}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>

                              {/* Cost Breakdown & Shipping Summary */}
                              <div className="md:col-span-5 space-y-4">
                                <div className="p-3.5 bg-white border border-slate-200 rounded-lg text-xs font-mono space-y-1.5">
                                  <span className="text-[10px] uppercase text-slate-500 block pb-1 border-b border-slate-200">
                                    Payment Summary
                                  </span>
                                  <div className="flex justify-between text-slate-600">
                                    <span>Subtotal</span>
                                    <span className="text-[#0B1B3B]">${order.subtotal}</span>
                                  </div>
                                  {order.discountAmount > 0 && (
                                    <div className="flex justify-between text-[#D62328]">
                                      <span>
                                        Discount
                                        {order.discountCode ? ` (${order.discountCode})` : ''}
                                      </span>
                                      <span>-${order.discountAmount}</span>
                                    </div>
                                  )}
                                  <div className="flex justify-between text-slate-600">
                                    <span>Courier</span>
                                    <span className="text-[#0B1B3B]">${order.shippingAmount}</span>
                                  </div>
                                  <div className="flex justify-between text-slate-600">
                                    <span>Tax</span>
                                    <span className="text-[#0B1B3B]">${order.taxAmount}</span>
                                  </div>
                                  <div className="flex justify-between font-bold text-[#0B1B3B] pt-1.5 border-t border-slate-200">
                                    <span>Total</span>
                                    <span className="text-[#D62328]">${order.total} USD</span>
                                  </div>
                                  <div className="pt-1 text-[11px] text-slate-500 flex items-center gap-1.5">
                                    <CreditCard className="w-3 h-3 text-[#0B1B3B]" />
                                    <span>
                                      Method:{' '}
                                      {order.paymentMethod === 'paynow'
                                        ? 'Paynow Zimbabwe (Web / EcoCash / OneMoney)'
                                        : 'Credit / Debit Card'}
                                    </span>
                                  </div>
                                </div>

                                <div className="p-3.5 bg-white border border-slate-200 rounded-lg text-xs space-y-1">
                                  <span className="text-[10px] font-mono uppercase text-slate-500 flex items-center gap-1.5 pb-1 border-b border-slate-200">
                                    <MapPin className="w-3 h-3 text-[#D62328]" />
                                    <span>Delivery Destination</span>
                                  </span>
                                  {loadingShippingFor === order.orderNumber && !shippingInfo ? (
                                    <p className="text-[11px] font-mono text-slate-500">
                                      Loading shipping details...
                                    </p>
                                  ) : shippingInfo ? (
                                    <div className="text-[11px] font-mono text-slate-600 space-y-0.5 pt-1">
                                      <p className="text-[#0B1B3B] font-sans font-bold">
                                        {shippingInfo.firstName} {shippingInfo.lastName}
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
                                    <p className="text-[11px] font-mono text-slate-500 pt-1">
                                      Ref: {order.orderRef}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                              <span className="text-[11px] font-mono text-slate-500">
                                Invoice #{order.invoiceNumber || `INV-${order.orderNumber.replace(/^OF-/i, '')}`} · Ref: {order.orderRef}
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={downloadingInvoiceFor === order.orderNumber}
                                  onClick={() => handleDownloadInvoice(order)}
                                  className="px-4 py-2 border border-slate-200 bg-white hover:border-[#0B1B3B] text-[#0B1B3B] disabled:opacity-60 font-bold uppercase tracking-wider text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>
                                    {downloadingInvoiceFor === order.orderNumber
                                      ? 'Generating...'
                                      : 'Download Invoice'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onTrackOrder(order.orderNumber);
                                  }}
                                  className="px-5 py-2 bg-[#D62328] hover:bg-[#B31B20] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Truck className="w-3.5 h-3.5" />
                                  <span>Track Live Shipment</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-[#F6F8FC] border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 font-mono">
          <span>Orders synchronized live with storefront database</span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-[#0B1B3B] hover:bg-[#D62328] text-white rounded-lg font-sans font-bold uppercase text-xs transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
