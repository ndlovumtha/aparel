import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import {
  OrderStatus,
  SessionAccount,
  ShipmentStatus,
  ShipmentTrackingRecord,
  TrackingCheckpoint,
} from '../types/store';
import { getOrderTracking, updateOrderTrackingStatus, getStoredOrders } from '../services/ecommerce';
import {
  getOrderTrackingFromFirestore,
  updateOrderTrackingStatusInFirestore,
  getUserOrdersFromFirestore,
} from '../services/firestore';
import {
  dispatchOrderOnServerApi,
  fetchMyServerOrdersApi,
  fetchOrderTrackingOnServerApi,
} from '../services/authApi';
import {
  X,
  Search,
  Package,
  Truck,
  CheckCircle2,
  Clock,
  MapPin,
  ShieldCheck,
  RotateCw,
  Sparkles,
} from 'lucide-react';

interface OrderTrackerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialOrderNumber?: string;
  currentUser: User | null;
  sessionAccount: SessionAccount | null;
  authToken: string | null;
  isAdmin?: boolean;
}

const STATUS_STEPS: { key: ShipmentStatus; label: string; desc: string }[] = [
  { key: 'Ordered', label: 'Ordered', desc: 'Order confirmed & logged in database' },
  { key: 'Processing', label: 'Processing', desc: 'Garment QA pass & ultrasonic inspection' },
  { key: 'Shipped', label: 'Shipped', desc: 'In transit to delivery destination' },
  { key: 'Delivered', label: 'Delivered', desc: 'Signed for at delivery address' },
];

export const OrderTrackerModal: React.FC<OrderTrackerModalProps> = ({
  isOpen,
  onClose,
  initialOrderNumber = 'OF-849102',
  currentUser,
  sessionAccount,
  authToken,
  isAdmin = false,
}) => {
  const [inputOrderNumber, setInputOrderNumber] = useState(initialOrderNumber || 'OF-849102');
  const [trackingRecord, setTrackingRecord] = useState<ShipmentTrackingRecord | null>(null);
  const [recordOrigin, setRecordOrigin] = useState<'firestore' | 'server' | 'demo'>('demo');
  const [isSearching, setIsSearching] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [userOrders, setUserOrders] = useState<
    { orderNumber: string; date: string; total: number; status: string }[]
  >([]);

  const storedOrders = getStoredOrders();

  const handleTrack = async (orderNumToSearch: string) => {
    const clean = orderNumToSearch.trim();
    if (!clean) return;
    setIsSearching(true);
    setStatusMessage(null);

    try {
      const serverRecord = await fetchOrderTrackingOnServerApi(clean);
      if (serverRecord) {
        setTrackingRecord(serverRecord);
        setRecordOrigin('server');
        setIsSearching(false);
        return;
      }
    } catch (err) {
      console.warn('Server tracking lookup fallback:', err);
    }

    try {
      const firestoreRecord = await getOrderTrackingFromFirestore(clean);
      if (firestoreRecord) {
        setTrackingRecord(firestoreRecord);
        setRecordOrigin('firestore');
        setIsSearching(false);
        return;
      }
    } catch (err) {
      console.warn('Firestore tracking lookup fallback:', err);
    }

    const fallbackRecord = getOrderTracking(clean);
    setTrackingRecord(fallbackRecord);
    setRecordOrigin('demo');
    setIsSearching(false);
  };

  useEffect(() => {
    if (!isOpen) return;
    const target = initialOrderNumber || 'OF-849102';
    setInputOrderNumber(target);
    void handleTrack(target);
  }, [isOpen, initialOrderNumber]);

  useEffect(() => {
    if (!isOpen) {
      setUserOrders([]);
      return;
    }

    let cancelled = false;
    const loadCombinedUserOrders = async () => {
      const combined = new Map<
        string,
        { orderNumber: string; date: string; total: number; status: string }
      >();

      if (currentUser && currentUser.emailVerified) {
        try {
          const fsOrders = await getUserOrdersFromFirestore(currentUser.uid);
          for (const o of fsOrders) combined.set(o.orderNumber, o);
        } catch (err) {
          console.warn('Could not load Firestore user orders:', err);
        }
      }

      if (sessionAccount && authToken) {
        try {
          const srvRes = await fetchMyServerOrdersApi(authToken);
          for (const o of srvRes.orders || []) {
            combined.set(o.orderNumber, {
              orderNumber: o.orderNumber,
              date: o.date,
              total: o.total,
              status: o.status,
            });
          }
        } catch (err) {
          console.warn('Could not load server user orders:', err);
        }
      }

      if (!cancelled) {
        setUserOrders(Array.from(combined.values()));
      }
    };

    void loadCombinedUserOrders();
    return () => {
      cancelled = true;
    };
  }, [isOpen, currentUser, sessionAccount, authToken]);

  if (!isOpen) return null;

  const canPersistOperations = Boolean(
    isAdmin ||
      sessionAccount?.role === 'superuser' ||
      (sessionAccount?.role === 'staff' &&
        Array.isArray(sessionAccount.permissions) &&
        sessionAccount.permissions.includes('execute_order_dispatch'))
  );

  const handleStatusChange = async (newStatus: ShipmentStatus) => {
    if (!trackingRecord) return;

    if (recordOrigin === 'server' || recordOrigin === 'firestore') {
      const statusOrder: ShipmentStatus[] = ['Ordered', 'Processing', 'Shipped', 'Delivered'];
      const newIndex = statusOrder.indexOf(newStatus);
      const updatedCheckpoints: TrackingCheckpoint[] = trackingRecord.checkpoints.map((cp) => {
        const cpIndex = statusOrder.indexOf(cp.step);
        const isCompleted = cpIndex <= newIndex;
        const isActive = cpIndex === newIndex;
        return {
          ...cp,
          completed: isCompleted,
          active: isActive,
          timestamp:
            isCompleted &&
            (cp.timestamp.includes('Estimated') ||
              cp.timestamp.includes('Scheduled') ||
              cp.timestamp.includes('Pending'))
              ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : cp.timestamp,
        };
      });

      const updatedLocal: ShipmentTrackingRecord = {
        ...trackingRecord,
        currentStatus: newStatus,
        checkpoints: updatedCheckpoints,
      };
      setTrackingRecord(updatedLocal);

      if (canPersistOperations) {
        try {
          if (recordOrigin === 'server' && authToken) {
            const mappedOrderStatus: OrderStatus =
              newStatus === 'Ordered'
                ? 'Confirmed'
                : newStatus === 'Processing'
                ? 'Preparing Shipment'
                : newStatus === 'Shipped'
                ? 'Dispatched'
                : 'Delivered';
            await dispatchOrderOnServerApi(authToken, {
              orderNumber: trackingRecord.orderNumber,
              nextStatus: mappedOrderStatus,
              courier: trackingRecord.courier,
              trackingNumber: trackingRecord.trackingNumber,
            });
          } else {
            await updateOrderTrackingStatusInFirestore(
              trackingRecord.orderNumber,
              newStatus,
              updatedCheckpoints
            );
          }
          setStatusMessage(`Shipment status saved to database: "${newStatus}".`);
        } catch (err) {
          console.error(err);
          setStatusMessage(`Preview updated to "${newStatus}" (sync retry required).`);
        }
      } else {
        setStatusMessage(
          `Previewing "${newStatus}" step. Sign in as Staff or Superuser to persist shipment updates.`
        );
      }
    } else {
      const updated = updateOrderTrackingStatus(trackingRecord.orderNumber, newStatus);
      setTrackingRecord(updated);
      setStatusMessage(`Sample shipment preview updated to "${newStatus}".`);
    }

    setTimeout(() => setStatusMessage(null), 3500);
  };

  const currentStepIndex = trackingRecord
    ? STATUS_STEPS.findIndex((s) => s.key === trackingRecord.currentStatus)
    : 0;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0B1B3B]/70 backdrop-blur-md flex items-center justify-center p-4 md:p-6">
      <div
        className="relative bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#0B1B3B] text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-[#152D5C] border border-[#2B4E93] rounded-lg flex items-center justify-center text-[#FF6B6E]">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold uppercase tracking-tight flex items-center gap-2">
                <span>Order &amp; Shipment Tracker</span>
                <span className="text-[10px] font-mono bg-[#D62328] text-white px-2 py-0.5 rounded">
                  {recordOrigin !== 'demo' ? 'Live Database' : 'Live Dispatch'}
                </span>
              </h3>
              <p className="text-xs text-slate-300">
                Real-Time Courier &amp; Order Lifecycle Synchronization
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close tracker"
            className="p-1.5 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Input Bar */}
        <div className="p-6 bg-[#F6F8FC] border-b border-slate-200">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleTrack(inputOrderNumber);
            }}
            className="space-y-3"
          >
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="text"
                  value={inputOrderNumber}
                  onChange={(e) => setInputOrderNumber(e.target.value)}
                  placeholder="Enter Order Number (e.g. OF-849102)"
                  className="w-full bg-white border border-slate-200 rounded-lg text-[#0B1B3B] pl-9 pr-3 py-2.5 text-xs uppercase font-mono tracking-wider focus:outline-none focus:border-[#0B1B3B]"
                />
              </div>

              <button
                type="submit"
                disabled={isSearching}
                className="px-6 py-2.5 bg-[#D62328] hover:bg-[#B31B20] active:scale-95 text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-all flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {isSearching ? (
                  <>
                    <RotateCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Searching...</span>
                  </>
                ) : (
                  <>
                    <Search className="w-3.5 h-3.5" />
                    <span>Track Shipment</span>
                  </>
                )}
              </button>
            </div>

            {/* Quick-Select Demo & Saved Database Orders */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 font-mono text-[11px] uppercase">
                Shipments:
              </span>
              <button
                type="button"
                onClick={() => {
                  setInputOrderNumber('OF-849102');
                  void handleTrack('OF-849102');
                }}
                className="text-[11px] font-mono text-[#0B1B3B] hover:border-[#0B1B3B] bg-white border border-slate-200 rounded px-2 py-0.5 cursor-pointer"
              >
                OF-849102 (Shipped)
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputOrderNumber('OF-391820');
                  void handleTrack('OF-391820');
                }}
                className="text-[11px] font-mono text-[#0B1B3B] hover:border-[#0B1B3B] bg-white border border-slate-200 rounded px-2 py-0.5 cursor-pointer"
              >
                OF-391820 (Delivered)
              </button>

              {userOrders.slice(0, 3).map((ord) => (
                <button
                  key={ord.orderNumber}
                  type="button"
                  onClick={() => {
                    setInputOrderNumber(ord.orderNumber);
                    void handleTrack(ord.orderNumber);
                  }}
                  className="text-[11px] font-mono text-white bg-[#0B1B3B] hover:bg-[#D62328] rounded px-2 py-0.5 cursor-pointer"
                >
                  {ord.orderNumber} (${ord.total})
                </button>
              ))}

              {userOrders.length === 0 &&
                storedOrders.length > 0 &&
                storedOrders[0].orderNumber !== 'OF-849102' && (
                  <button
                    type="button"
                    onClick={() => {
                      setInputOrderNumber(storedOrders[0].orderNumber);
                      void handleTrack(storedOrders[0].orderNumber);
                    }}
                    className="text-[11px] font-mono text-white bg-[#0B1B3B] hover:bg-[#D62328] rounded px-2 py-0.5 cursor-pointer"
                  >
                    Your Recent: {storedOrders[0].orderNumber}
                  </button>
                )}
            </div>
          </form>

          {/* Feedback banner */}
          {statusMessage && (
            <div className="mt-3 p-2.5 bg-white border border-[#0B1B3B] rounded-lg text-[#0B1B3B] text-xs font-mono flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[#D62328] shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}
        </div>

        {/* Tracking Details View */}
        {trackingRecord && (
          <div className="p-6 md:p-8 space-y-8">
            {/* Top Shipment Meta Card */}
            <div className="p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs uppercase font-mono text-slate-500">Order</span>
                  <span className="text-base font-bold text-[#0B1B3B] font-mono">
                    {trackingRecord.orderNumber}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="text-xs font-mono text-[#D62328] font-bold">
                    {trackingRecord.currentStatus}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Carrier: <span className="text-[#0B1B3B] font-semibold">{trackingRecord.courier}</span> · Airbill:{' '}
                  <span className="font-mono text-[#0B1B3B]">{trackingRecord.trackingNumber}</span>
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Recipient: <span className="text-[#0B1B3B] font-semibold">{trackingRecord.athleteName}</span>
                </p>
              </div>

              <div className="text-left md:text-right border-t md:border-t-0 pt-2 md:pt-0 border-slate-200">
                <span className="text-[11px] text-slate-500 uppercase font-mono block">
                  Estimated Arrival
                </span>
                <span className="text-lg font-extrabold text-[#0B1B3B] font-mono tabular-nums">
                  {trackingRecord.estimatedDelivery}
                </span>
                <span className="text-[11px] text-slate-500 block font-mono">
                  Destination: {trackingRecord.destination}
                </span>
              </div>
            </div>

            {/* Visual 4-Step Status Progress Bar */}
            <div className="bg-[#F6F8FC] border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between mb-6">
                <span className="text-xs uppercase font-bold text-[#0B1B3B] tracking-wider">
                  Shipment Progression (Status Steps)
                </span>
                <span className="text-[11px] font-mono text-slate-500">
                  Step {currentStepIndex + 1} of 4:{' '}
                  <span className="text-[#D62328] font-bold">{trackingRecord.currentStatus}</span>
                </span>
              </div>

              {/* Progress Line and Nodes */}
              <div className="relative mb-6">
                <div className="absolute top-4 left-6 right-6 h-0.5 bg-slate-200 -z-0" />
                <div
                  className="absolute top-4 left-6 h-0.5 bg-[#D62328] transition-all duration-500 -z-0"
                  style={{ width: `${(currentStepIndex / (STATUS_STEPS.length - 1)) * 90}%` }}
                />

                <div className="grid grid-cols-4 relative z-10">
                  {STATUS_STEPS.map((step, idx) => {
                    const isCompleted = idx <= currentStepIndex;
                    const isCurrent = idx === currentStepIndex;
                    return (
                      <div
                        key={step.key}
                        onClick={() => void handleStatusChange(step.key)}
                        className="flex flex-col items-center text-center group cursor-pointer"
                        title={`Click to set status to ${step.label}`}
                      >
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center font-mono text-xs font-bold transition-all ${
                            isCompleted
                              ? 'bg-[#D62328] text-white shadow-md'
                              : 'bg-white text-slate-400 border border-slate-300 group-hover:border-[#0B1B3B]'
                          } ${isCurrent ? 'ring-4 ring-[#D62328]/20' : ''}`}
                        >
                          {isCompleted ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                        </div>

                        <span
                          className={`text-xs font-bold uppercase mt-2.5 tracking-tight transition-colors ${
                            isCurrent
                              ? 'text-[#D62328]'
                              : isCompleted
                              ? 'text-[#0B1B3B]'
                              : 'text-slate-400 group-hover:text-[#0B1B3B]'
                          }`}
                        >
                          {step.label}
                        </span>

                        <span className="hidden sm:block text-[10px] text-slate-500 mt-0.5 max-w-[120px] leading-tight">
                          {step.desc}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Status Update Simulator Buttons */}
              <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                <span className="text-slate-500 font-mono text-[11px]">
                  Simulate Shipment Progress:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {STATUS_STEPS.map((step) => {
                    const active = trackingRecord.currentStatus === step.key;
                    return (
                      <button
                        key={step.key}
                        type="button"
                        onClick={() => void handleStatusChange(step.key)}
                        className={`px-3 py-1 rounded-md text-xs font-mono uppercase tracking-wider transition-all border cursor-pointer ${
                          active
                            ? 'bg-[#0B1B3B] text-white border-[#0B1B3B] font-bold'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-[#0B1B3B]'
                        }`}
                      >
                        {step.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Checkpoint Timeline & Manifest */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              {/* Checkpoint Timeline */}
              <div className="md:col-span-7 bg-[#F6F8FC] border border-slate-200 rounded-xl p-5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B1B3B] mb-4 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#D62328]" />
                  <span>Transit Checkpoints</span>
                </h4>

                <div className="space-y-4">
                  {trackingRecord.checkpoints.map((cp, idx) => (
                    <div key={idx} className="flex items-start gap-3 relative">
                      {idx < trackingRecord.checkpoints.length - 1 && (
                        <div
                          className={`absolute left-2.5 top-6 bottom-0 w-0.5 ${
                            cp.completed ? 'bg-[#D62328]/40' : 'bg-slate-200'
                          }`}
                        />
                      )}

                      <div
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                          cp.completed
                            ? 'bg-[#D62328] text-white'
                            : 'bg-white text-slate-400 border border-slate-300'
                        }`}
                      >
                        <div className="w-1.5 h-1.5 rounded-full bg-current" />
                      </div>

                      <div className="flex-1 pb-1">
                        <div className="flex items-center justify-between text-xs">
                          <span
                            className={`font-bold uppercase tracking-tight ${
                              cp.active
                                ? 'text-[#D62328]'
                                : cp.completed
                                ? 'text-[#0B1B3B]'
                                : 'text-slate-400'
                            }`}
                          >
                            {cp.step}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {cp.timestamp}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                          {cp.description}
                        </p>
                        <div className="flex items-center gap-1 text-[11px] font-mono text-slate-500 mt-1">
                          <MapPin className="w-3 h-3" />
                          <span>{cp.location}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Package Manifest */}
              <div className="md:col-span-5 bg-[#F6F8FC] border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B1B3B] mb-3 flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-[#D62328]" />
                    <span>Garment Manifest ({trackingRecord.items.length})</span>
                  </h4>

                  <div className="space-y-2 text-xs font-mono">
                    {trackingRecord.items.map((it, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 bg-white border border-slate-200 rounded-lg flex justify-between items-center"
                      >
                        <div>
                          <p className="text-[#0B1B3B] font-sans font-bold text-xs">{it.title}</p>
                          <span className="text-slate-500 text-[11px]">
                            Size: {it.size} · Qty: {it.quantity}
                          </span>
                        </div>
                        <span className="text-emerald-700 text-[11px] font-bold">Verified ✓</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-200 text-[11px] font-mono text-slate-500 space-y-1">
                    <p>Order Reference: {trackingRecord.orderRef}</p>
                    <p>Packaging: 100% Recyclable Club Sleeve</p>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 text-[11px] text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#D62328] shrink-0" />
                  <span>Full Transit Protection Included</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-4 bg-[#F6F8FC] border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 font-mono">
          <span>Courier updates refresh automatically every 15 minutes</span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-[#0B1B3B] hover:bg-[#D62328] text-white rounded-lg font-sans font-bold uppercase text-xs transition-colors cursor-pointer"
          >
            Close Tracker
          </button>
        </div>
      </div>
    </div>
  );
};
