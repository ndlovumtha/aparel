import React, { useState, useEffect, useRef, useCallback } from 'react';
import { User, signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  CartItem,
  CheckoutCustomerInfo,
  ConfirmedOrder,
  PaynowInitResult,
  PaynowPaymentMode,
  PaynowStatusResult,
  Product,
  SessionAccount,
  StoreCommerceConfig,
} from '../types/store';
import { calculateOrderTotals, DEFAULT_COMMERCE_CONFIG } from '../services/ecommerce';
import {
  fetchCustomerProfileOnServerApi,
  fetchPaynowConfigApi,
  initiatePaynowPaymentApi,
  pollPaynowStatusApi,
} from '../services/authApi';
import { getCustomerProfileFromFirestore } from '../services/firestore';
import { WORLD_COUNTRIES } from '../data/countries';
import {
  X,
  CheckCircle2,
  Lock,
  Truck,
  CreditCard,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Package,
  Printer,
  Sparkles,
  AlertTriangle,
  Smartphone,
  Globe,
  ExternalLink,
  RefreshCw,
  Download,
} from 'lucide-react';
import {
  buildInvoiceFromConfirmedOrder,
  downloadSalesOrderInvoicePdf,
} from '../utils/invoicePdf';

interface CustomCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  discountPercentage: number;
  discountCode: string;
  currentUser: User | null;
  sessionAccount: SessionAccount | null;
  authToken?: string | null;
  onOpenLoginModal: (mode?: 'login' | 'signup') => void;
  onProcessOrder: (customer: CheckoutCustomerInfo) => Promise<ConfirmedOrder>;
  onOrderSuccess: () => void;
  onTrackOrder?: (orderNumber: string) => void;
  commerceConfig?: StoreCommerceConfig;
  currentProducts?: Product[];
}

export const CustomCheckoutModal: React.FC<CustomCheckoutModalProps> = ({
  isOpen,
  onClose,
  items,
  discountPercentage,
  discountCode,
  currentUser,
  sessionAccount,
  authToken,
  onOpenLoginModal,
  onProcessOrder,
  onOrderSuccess,
  onTrackOrder,
  commerceConfig = DEFAULT_COMMERCE_CONFIG,
  currentProducts,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<ConfirmedOrder | null>(null);
  const [isDownloadingInvoice, setIsDownloadingInvoice] = useState(false);

  // Paynow state
  const [paynowConfigured, setPaynowConfigured] = useState<boolean | null>(null);
  const [paynowMode, setPaynowMode] = useState<PaynowPaymentMode>('web');
  const [paynowPhone, setPaynowPhone] = useState('');
  const [paynowSession, setPaynowSession] = useState<PaynowInitResult | null>(null);
  const [paynowStatus, setPaynowStatus] = useState<PaynowStatusResult | null>(null);
  const [isPollingPaynow, setIsPollingPaynow] = useState(false);
  const finalizingPaynowRef = useRef(false);
  const paynowCardRef = useRef<HTMLDivElement | null>(null);
  const bottomErrorRef = useRef<HTMLDivElement | null>(null);

  // Form State
  const [formData, setFormData] = useState<CheckoutCustomerInfo>({
    email: '',
    firstName: '',
    lastName: '',
    athleteId: '',
    clubOrTeam: '',
    address: '',
    apartment: '',
    city: '',
    postalCode: '00000',
    country: 'Zimbabwe',
    phone: '',
    shippingMethod: 'express',
    paymentMethod: 'card',
    discountCode: discountCode || '',
    discountPercentage,
  });

  const [cardNumber, setCardNumber] = useState('•••• •••• •••• 4242');
  const [cardExpiry, setCardExpiry] = useState('11/28');
  const [cardCvc, setCardCvc] = useState('892');

  useEffect(() => {
    if (isOpen) {
      let cancelled = false;
      setCheckoutError(null);
      fetchPaynowConfigApi()
        .then((cfg) => {
          if (!cancelled) setPaynowConfigured(Boolean(cfg.configured));
        })
        .catch(() => {
          if (!cancelled) setPaynowConfigured(false);
        });
      const emailToUse = currentUser?.email || sessionAccount?.email || '';
      const fullNameToUse = currentUser?.displayName || sessionAccount?.fullName || '';
      if (emailToUse || fullNameToUse) {
        const nameParts = fullNameToUse.trim().split(/\s+/);
        setFormData((prev) => ({
          ...prev,
          email: prev.email || emailToUse,
          firstName: prev.firstName || nameParts[0] || '',
          lastName: prev.lastName || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : ''),
          discountCode: discountCode || prev.discountCode,
          discountPercentage,
        }));
      }

      if (sessionAccount && authToken) {
        fetchCustomerProfileOnServerApi(authToken)
          .then(({ profile }) => {
            if (cancelled || !profile) return;
            setFormData((prev) => ({
              ...prev,
              email: prev.email || profile.email || '',
              firstName: prev.firstName || profile.firstName || '',
              lastName: prev.lastName || profile.lastName || '',
              phone: prev.phone || profile.phone || '',
              clubOrTeam: prev.clubOrTeam || profile.clubOrTeam || '',
              address: prev.address || profile.address || '',
              apartment: prev.apartment || profile.apartment || '',
              city: prev.city || profile.city || '',
              country: profile.country || prev.country || 'Zimbabwe',
            }));
          })
          .catch(() => {});
      } else if (currentUser?.emailVerified) {
        getCustomerProfileFromFirestore(currentUser.uid)
          .then((profile) => {
            if (cancelled || !profile) return;
            setFormData((prev) => ({
              ...prev,
              email: prev.email || profile.email || '',
              firstName: prev.firstName || profile.firstName || '',
              lastName: prev.lastName || profile.lastName || '',
              phone: prev.phone || profile.phone || '',
              clubOrTeam: prev.clubOrTeam || profile.clubOrTeam || '',
              address: prev.address || profile.address || '',
              apartment: prev.apartment || profile.apartment || '',
              city: prev.city || profile.city || '',
              country: profile.country || prev.country || 'Zimbabwe',
            }));
          })
          .catch(() => {});
      }

      return () => {
        cancelled = true;
      };
    } else {
      setPaynowSession(null);
      setPaynowStatus(null);
      finalizingPaynowRef.current = false;
    }
  }, [isOpen, currentUser, sessionAccount, authToken, discountCode, discountPercentage]);

  const resolveCallerToken = useCallback(async (): Promise<string | null> => {
    if (authToken) return authToken;
    const activeFirebaseUser = currentUser || auth.currentUser;
    if (activeFirebaseUser && activeFirebaseUser.emailVerified) {
      return await activeFirebaseUser.getIdToken();
    }
    return null;
  }, [authToken, currentUser]);

  const finalizePaynowOrder = useCallback(
    async (session: PaynowInitResult) => {
      if (finalizingPaynowRef.current) return;
      finalizingPaynowRef.current = true;
      setIsSubmitting(true);
      setCheckoutError(null);
      try {
        const order = await onProcessOrder({
          ...formData,
          postalCode: formData.postalCode || '00000',
          paymentMethod: 'paynow',
          paynowMode: session.mode,
          paynowReference: session.reference,
          discountCode: discountCode || formData.discountCode,
          discountPercentage,
        });
        setConfirmedOrder(order);
        setStep(4);
        onOrderSuccess();
      } catch (err: unknown) {
        finalizingPaynowRef.current = false;
        const msg = err instanceof Error ? err.message : 'Unable to finalize confirmed Paynow order.';
        setCheckoutError(msg);
      } finally {
        setIsSubmitting(false);
      }
    },
    [discountCode, discountPercentage, formData, onOrderSuccess, onProcessOrder]
  );

  const handleCheckPaynowStatus = useCallback(
    async (silent = false) => {
      if (!paynowSession || finalizingPaynowRef.current) return;
      const token = await resolveCallerToken();
      if (!token) return;
      if (!silent) setIsPollingPaynow(true);
      try {
        const res = await pollPaynowStatusApi(token, paynowSession.reference);
        setPaynowStatus(res);
        if (res.paid) {
          await finalizePaynowOrder(paynowSession);
        }
      } catch (err: unknown) {
        if (!silent) {
          const msg = err instanceof Error ? err.message : 'Unable to check Paynow status.';
          setCheckoutError(msg);
        }
      } finally {
        if (!silent) setIsPollingPaynow(false);
      }
    },
    [finalizePaynowOrder, paynowSession, resolveCallerToken]
  );

  useEffect(() => {
    if (
      !isOpen ||
      step !== 3 ||
      formData.paymentMethod !== 'paynow' ||
      !paynowSession ||
      paynowStatus?.paid
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      void handleCheckPaynowStatus(true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [formData.paymentMethod, handleCheckPaynowStatus, isOpen, paynowSession, paynowStatus?.paid, step]);

  useEffect(() => {
    if (paynowSession) {
      paynowCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [paynowSession]);

  useEffect(() => {
    if (checkoutError && step === 3) {
      bottomErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [checkoutError, step]);

  if (!isOpen) return null;

  const totals = calculateOrderTotals({
    items,
    shippingMethod: formData.shippingMethod,
    discountPercentage,
    config: commerceConfig,
  });
  const { subtotal, discountAmount, shippingAmount, taxAmount: estimatedTax, total: grandTotal } = totals;
  const expressFee = Number(commerceConfig.expressShippingFee ?? 24);
  const standardFee = Number(commerceConfig.standardShippingFee ?? 12);
  const freeThreshold = Number(commerceConfig.freeShippingThreshold ?? 150);
  const taxRate = Number(commerceConfig.taxRatePercent ?? 8);

  const handleAutofillDemo = () => {
    setCheckoutError(null);
    setFormData({
      ...formData,
      email: currentUser?.email || 'tendai.moyo@offsideapparell.co.zw',
      firstName: 'Tendai',
      lastName: 'Moyo',
      athleteId: '',
      clubOrTeam: 'Harare Sporting Club',
      address: '14 Samora Machel Avenue',
      apartment: 'Suite 204',
      city: 'Harare',
      postalCode: '00000',
      country: 'Zimbabwe',
      phone: '+263 77 200 0198',
    });
  };

  const handleGoogleSignInForCheckout = async (): Promise<User | null> => {
    setCheckoutError(null);
    setIsSigningIn(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      return result.user;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In was cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setCheckoutError(msg);
      }
      return null;
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);
    if (step === 1) {
      if (!formData.email || !formData.firstName || !formData.lastName || !formData.address || !formData.city || !formData.country) {
        setCheckoutError('Please complete all mandatory delivery fields.');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      setStep(3);
    } else if (step === 3) {
      void handleSubmitPayment();
    }
  };

  const handleSubmitPayment = async () => {
    setCheckoutError(null);
    const activeFirebaseUser = currentUser || auth.currentUser;
    const isAuthenticated = Boolean(
      sessionAccount || (activeFirebaseUser && activeFirebaseUser.emailVerified)
    );
    if (!isAuthenticated) {
      setCheckoutError('Please log in, create an account, or sign in with Google to save and track your order.');
      return;
    }

    if (formData.paymentMethod === 'paynow') {
      if (paynowSession) {
        await handleCheckPaynowStatus(false);
        return;
      }
      const token = await resolveCallerToken();
      if (!token) {
        setCheckoutError('Authentication token missing. Please sign in again to pay with Paynow.');
        return;
      }
      const phoneCandidate = (paynowPhone || formData.phone || '').trim();
      if (paynowMode !== 'web' && !phoneCandidate) {
        setCheckoutError(
          `Enter your ${paynowMode === 'ecocash' ? 'EcoCash (077/078)' : 'OneMoney (071)'} mobile number to send the Paynow prompt.`
        );
        return;
      }
      setIsSubmitting(true);
      try {
        const initiated = await initiatePaynowPaymentApi(token, {
          items,
          shippingMethod: formData.shippingMethod,
          discountCode: discountCode || formData.discountCode,
          discountPercentage,
          email: formData.email,
          mode: paynowMode,
          phone: paynowMode === 'web' ? undefined : phoneCandidate,
          currentProducts,
        });
        setPaynowSession(initiated);
        setPaynowStatus({
          reference: initiated.reference,
          mode: initiated.mode,
          amount: initiated.amount,
          status: initiated.status,
          paid: false,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to start Paynow payment.';
        setCheckoutError(msg);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const order = await onProcessOrder({
        ...formData,
        postalCode: formData.postalCode || '00000',
        discountCode: discountCode || formData.discountCode,
        discountPercentage,
      });
      setConfirmedOrder(order);
      setStep(4);
      onOrderSuccess();
    } catch (err: unknown) {
      console.error(err);
      const msg = err instanceof Error ? err.message : 'Checkout error occurred. Please try again.';
      setCheckoutError(msg.startsWith('{') ? 'Failed to persist order in database. Please verify your details and try again.' : msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0B1B3B]/70 backdrop-blur-md flex items-center justify-center p-4 md:p-6">
      <div
        className="relative bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[94vh] overflow-y-auto shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Checkout Header */}
        <div className="px-6 py-4 bg-[#0B1B3B] text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/Logo_c65ddf9c.png"
                alt="Offside Apparell Logo"
                className="w-full h-full object-contain"
              />
            </div>
            <span className="font-extrabold tracking-tight text-white text-base">OFFSIDE APPARELL</span>
            <span className="text-slate-400">/</span>
            <span className="text-xs uppercase font-mono text-[#FF6B6E] font-bold">Express Checkout</span>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-xs text-slate-300 font-mono">
              <Lock className="w-3.5 h-3.5 text-[#FF6B6E]" />
              <span className="hidden sm:inline">256-Bit Encrypted</span>
            </div>
            {step !== 4 && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close checkout"
                className="p-1 text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Step Indicator (Steps 1-3) */}
        {step < 4 && (
          <div className="bg-[#F6F8FC] border-b border-slate-200 px-6 py-3 flex items-center justify-between text-xs font-mono">
            <div className="flex items-center gap-2 sm:gap-6">
              <span className={`flex items-center gap-1.5 ${step === 1 ? 'text-[#D62328] font-bold' : step > 1 ? 'text-[#0B1B3B] font-semibold' : 'text-slate-400'}`}>
                <span>01.</span>
                <span>Customer &amp; Delivery</span>
              </span>
              <span className="text-slate-300">→</span>
              <span className={`flex items-center gap-1.5 ${step === 2 ? 'text-[#D62328] font-bold' : step > 2 ? 'text-[#0B1B3B] font-semibold' : 'text-slate-400'}`}>
                <span>02.</span>
                <span>Courier Speed</span>
              </span>
              <span className="text-slate-300">→</span>
              <span className={`flex items-center gap-1.5 ${step === 3 ? 'text-[#D62328] font-bold' : 'text-slate-400'}`}>
                <span>03.</span>
                <span>Payment</span>
              </span>
            </div>

            {step === 1 && (
              <button
                type="button"
                onClick={handleAutofillDemo}
                className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#D62328] font-bold hover:underline cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>Fill Sample Zimbabwe Address</span>
              </button>
            )}
          </div>
        )}

        {/* Step Content */}
        <div className="p-6 md:p-8">
          {checkoutError && (
            <div className="mb-5 p-3 bg-red-50 border border-red-200 rounded-xl text-[#D62328] text-xs font-mono flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{checkoutError}</span>
            </div>
          )}

          {step === 1 && (
            <form onSubmit={handleNextStep} className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-extrabold text-[#0B1B3B] uppercase tracking-tight">
                  Customer Details &amp; Delivery Address
                </h3>
                <button
                  type="button"
                  onClick={handleAutofillDemo}
                  className="sm:hidden text-[11px] text-[#D62328] font-mono font-bold underline cursor-pointer"
                >
                  Quick Autofill
                </button>
              </div>

              {/* Contact Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-slate-500 uppercase font-semibold mb-1">
                    Contact Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="customer@offsideapparell.co.zw"
                    className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 focus:outline-none focus:border-[#0B1B3B]"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 uppercase font-semibold mb-1">
                    Phone for Courier SMS *
                  </label>
                  <input
                    type="tel"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+263 77 000 0000"
                    className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 focus:outline-none focus:border-[#0B1B3B]"
                  />
                </div>
              </div>

              {/* Club / Organisation Row */}
              <div className="p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl text-xs">
                <label className="block text-[#0B1B3B] font-bold mb-1">
                  Club, School, or Organisation (Optional)
                </label>
                <input
                  type="text"
                  value={formData.clubOrTeam}
                  onChange={(e) => setFormData({ ...formData, clubOrTeam: e.target.value })}
                  placeholder="e.g. Harare Sporting Club or Organisation Name"
                  className="w-full bg-white border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 focus:outline-none focus:border-[#0B1B3B]"
                />
              </div>

              {/* Delivery Address */}
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-500 uppercase font-semibold mb-1">
                      First Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.firstName}
                      onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                      placeholder="Tendai"
                      className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 focus:outline-none focus:border-[#0B1B3B]"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 uppercase font-semibold mb-1">
                      Last Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.lastName}
                      onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                      placeholder="Moyo"
                      className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 focus:outline-none focus:border-[#0B1B3B]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-500 uppercase font-semibold mb-1">
                    Street Address *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder="14 Samora Machel Avenue"
                    className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 focus:outline-none focus:border-[#0B1B3B]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 uppercase font-semibold mb-1">
                      City / Town *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.city}
                      onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                      placeholder="Harare"
                      className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 focus:outline-none focus:border-[#0B1B3B]"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 uppercase font-semibold mb-1">
                      Country *
                    </label>
                    <select
                      value={formData.country}
                      onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                      className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 focus:outline-none focus:border-[#0B1B3B]"
                    >
                      {WORLD_COUNTRIES.map((countryName) => (
                        <option key={countryName} value={countryName}>
                          {countryName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Action */}
              <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={onClose}
                  className="text-xs uppercase font-semibold text-slate-500 hover:text-[#0B1B3B] cursor-pointer"
                >
                  Return to Bag
                </button>
                <button
                  type="submit"
                  className="px-8 py-3 bg-[#0B1B3B] hover:bg-[#D62328] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-all flex items-center gap-2 cursor-pointer"
                >
                  <span>Continue to Shipping Method</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <h3 className="text-lg font-extrabold text-[#0B1B3B] uppercase tracking-tight">
                Select Courier Speed
              </h3>

              <div className="space-y-3">
                <div
                  onClick={() => setFormData({ ...formData, shippingMethod: 'express' })}
                  className={`p-4 border rounded-xl cursor-pointer transition-all flex items-start justify-between ${
                    formData.shippingMethod === 'express'
                      ? 'border-[#0B1B3B] bg-[#F6F8FC] ring-1 ring-[#0B1B3B]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Truck className="w-5 h-5 text-[#D62328] mt-0.5" />
                    <div>
                      <h4 className="text-sm font-bold text-[#0B1B3B] uppercase">
                        Express Priority Courier (2 Business Days)
                      </h4>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Direct priority dispatch to your organisation, campus, or private delivery address.
                      </p>
                      <span className="text-[11px] font-mono font-semibold text-[#D62328] block mt-1">
                        GPS Tracked · Direct Signature Required
                      </span>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-bold text-[#0B1B3B] tabular-nums">
                    ${expressFee.toFixed(2)} USD
                  </span>
                </div>

                <div
                  onClick={() => setFormData({ ...formData, shippingMethod: 'standard' })}
                  className={`p-4 border rounded-xl cursor-pointer transition-all flex items-start justify-between ${
                    formData.shippingMethod === 'standard'
                      ? 'border-[#0B1B3B] bg-[#F6F8FC] ring-1 ring-[#0B1B3B]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Package className="w-5 h-5 text-[#0B1B3B] mt-0.5" />
                    <div>
                      <h4 className="text-sm font-bold text-[#0B1B3B] uppercase">
                        Carbon-Neutral Standard Courier (4–5 Business Days)
                      </h4>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Zero-emission electric transit fleet delivery.
                      </p>
                      <span className="text-[11px] font-mono text-slate-500 block mt-1">
                        {subtotal >= freeThreshold
                          ? `Complimentary on orders over $${freeThreshold}`
                          : 'Standard Rate'}
                      </span>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-bold text-[#0B1B3B] tabular-nums">
                    {subtotal >= freeThreshold ? 'FREE' : `$${standardFee.toFixed(2)} USD`}
                  </span>
                </div>
              </div>

              {/* Order Summary Snapshot */}
              <div className="p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl text-xs font-mono space-y-1.5">
                <div className="flex justify-between text-slate-600">
                  <span>Cart Items ({items.length})</span>
                  <span>${subtotal}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Selected Courier</span>
                  <span>${shippingAmount}</span>
                </div>
                <div className="flex justify-between font-bold text-[#0B1B3B] pt-2 border-t border-slate-200 text-sm">
                  <span>Estimated Total</span>
                  <span className="text-[#D62328]">${grandTotal} USD</span>
                </div>
              </div>

              {/* Actions */}
              <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs uppercase font-semibold text-slate-500 hover:text-[#0B1B3B] flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Address</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="px-8 py-3 bg-[#0B1B3B] hover:bg-[#D62328] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-all flex items-center gap-2 cursor-pointer"
                >
                  <span>Proceed to Payment</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-extrabold text-[#0B1B3B] uppercase tracking-tight">
                  Select Payment Option &amp; Authorize
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose Credit / Debit Card or Paynow Zimbabwe (Paynow Web, EcoCash, OneMoney).
                </p>
              </div>

              {/* Payment Methods */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setFormData({ ...formData, paymentMethod: 'card' });
                      setPaynowSession(null);
                      setPaynowStatus(null);
                    }}
                    className={`py-3 px-3 rounded-xl border text-xs font-bold uppercase tracking-wider flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                      formData.paymentMethod === 'card'
                        ? 'border-[#0B1B3B] bg-[#0B1B3B] text-white shadow-md'
                        : 'border-slate-200 bg-[#F6F8FC] text-[#0B1B3B] hover:border-[#0B1B3B]'
                    }`}
                  >
                    <CreditCard
                      className={`w-4 h-4 ${
                        formData.paymentMethod === 'card' ? 'text-[#FF6B6E]' : 'text-[#D62328]'
                      }`}
                    />
                    <span>Credit / Debit Card</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFormData({ ...formData, paymentMethod: 'paynow' });
                      if (!paynowPhone && formData.phone) {
                        setPaynowPhone(formData.phone);
                      }
                      setCheckoutError(null);
                    }}
                    className={`py-3 px-3 rounded-xl border text-xs font-bold uppercase tracking-wider flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                      formData.paymentMethod === 'paynow'
                        ? 'border-[#0B1B3B] bg-[#0B1B3B] text-white shadow-md'
                        : 'border-slate-200 bg-[#F6F8FC] text-[#0B1B3B] hover:border-[#0B1B3B]'
                    }`}
                  >
                    <Globe
                      className={`w-4 h-4 ${
                        formData.paymentMethod === 'paynow' ? 'text-[#FF6B6E]' : 'text-[#D62328]'
                      }`}
                    />
                    <span>Paynow · EcoCash · OneMoney</span>
                  </button>
                </div>

                {formData.paymentMethod !== 'paynow' ? (
                  <div className="p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl space-y-3 text-xs">
                    <div>
                      <label className="block text-slate-600 uppercase font-semibold mb-1">
                        Card Number
                      </label>
                      <input
                        type="text"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        placeholder="4242 4242 4242 4242"
                        className="w-full bg-white border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 font-mono text-sm focus:outline-none focus:border-[#0B1B3B]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-600 uppercase font-semibold mb-1">
                          Expiration (MM/YY)
                        </label>
                        <input
                          type="text"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          placeholder="MM/YY"
                          className="w-full bg-white border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 font-mono text-sm focus:outline-none focus:border-[#0B1B3B]"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 uppercase font-semibold mb-1">
                          Security CVC
                        </label>
                        <input
                          type="text"
                          value={cardCvc}
                          onChange={(e) => setCardCvc(e.target.value)}
                          placeholder="CVC"
                          className="w-full bg-white border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 font-mono text-sm focus:outline-none focus:border-[#0B1B3B]"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl space-y-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#0B1B3B]">Paynow Zimbabwe</p>
                        <p className="text-slate-600 mt-0.5">
                          Pay securely via Paynow Web Checkout or Mobile Money (EcoCash / OneMoney).
                        </p>
                      </div>
                      {paynowSession && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaynowSession(null);
                            setPaynowStatus(null);
                            setCheckoutError(null);
                          }}
                          className="text-[11px] font-mono text-[#D62328] hover:underline font-semibold cursor-pointer"
                        >
                          Change Channel
                        </button>
                      )}
                    </div>

                    {paynowConfigured === false && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs font-mono">
                        Paynow credentials are not configured yet on the server. Add{' '}
                        <span className="font-bold">PAYNOW_INTEGRATION_ID</span> and{' '}
                        <span className="font-bold">PAYNOW_INTEGRATION_KEY</span> in environment secrets to enable live Paynow transactions.
                      </div>
                    )}

                    {!paynowSession ? (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <button
                            type="button"
                            onClick={() => setPaynowMode('web')}
                            className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                              paynowMode === 'web'
                                ? 'border-[#0B1B3B] bg-[#0B1B3B] text-white'
                                : 'border-slate-200 bg-white text-[#0B1B3B] hover:border-[#0B1B3B]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 font-bold uppercase text-[11px]">
                              <Globe
                                className={`w-3.5 h-3.5 ${
                                  paynowMode === 'web' ? 'text-[#FF6B6E]' : 'text-[#D62328]'
                                }`}
                              />
                              <span>Paynow Web</span>
                            </div>
                            <span
                              className={`text-[11px] block mt-1 ${
                                paynowMode === 'web' ? 'text-slate-300' : 'text-slate-500'
                              }`}
                            >
                              Visa, Mastercard &amp; ZimSwitch
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPaynowMode('ecocash')}
                            className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                              paynowMode === 'ecocash'
                                ? 'border-[#0B1B3B] bg-[#0B1B3B] text-white'
                                : 'border-slate-200 bg-white text-[#0B1B3B] hover:border-[#0B1B3B]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 font-bold uppercase text-[11px]">
                              <Smartphone
                                className={`w-3.5 h-3.5 ${
                                  paynowMode === 'ecocash' ? 'text-[#FF6B6E]' : 'text-[#D62328]'
                                }`}
                              />
                              <span>EcoCash</span>
                            </div>
                            <span
                              className={`text-[11px] block mt-1 ${
                                paynowMode === 'ecocash' ? 'text-slate-300' : 'text-slate-500'
                              }`}
                            >
                              Econet numbers (077 / 078)
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPaynowMode('onemoney')}
                            className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                              paynowMode === 'onemoney'
                                ? 'border-[#0B1B3B] bg-[#0B1B3B] text-white'
                                : 'border-slate-200 bg-white text-[#0B1B3B] hover:border-[#0B1B3B]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 font-bold uppercase text-[11px]">
                              <Smartphone
                                className={`w-3.5 h-3.5 ${
                                  paynowMode === 'onemoney' ? 'text-[#FF6B6E]' : 'text-[#D62328]'
                                }`}
                              />
                              <span>OneMoney</span>
                            </div>
                            <span
                              className={`text-[11px] block mt-1 ${
                                paynowMode === 'onemoney' ? 'text-slate-300' : 'text-slate-500'
                              }`}
                            >
                              NetOne numbers (071)
                            </span>
                          </button>
                        </div>

                        {paynowMode !== 'web' && (
                          <div>
                            <label className="block text-slate-600 uppercase font-semibold mb-1">
                              {paynowMode === 'ecocash' ? 'EcoCash Mobile Number *' : 'OneMoney Mobile Number *'}
                            </label>
                            <input
                              type="tel"
                              value={paynowPhone}
                              onChange={(e) => setPaynowPhone(e.target.value)}
                              placeholder={paynowMode === 'ecocash' ? '0777000000' : '0712000000'}
                              className="w-full bg-white border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 font-mono text-sm focus:outline-none focus:border-[#0B1B3B]"
                            />
                            <span className="text-[11px] text-slate-500 mt-1 block">
                              You will receive a USSD authorization prompt on this handset.
                            </span>
                          </div>
                        )}
                      </>
                    ) : (
                      <div
                        ref={paynowCardRef}
                        className="p-4 bg-white border-2 border-[#0B1B3B] rounded-xl space-y-3 shadow-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                          <span className="text-slate-600">
                            Ref: <span className="text-[#0B1B3B] font-bold">{paynowSession.reference}</span>
                          </span>
                          <span className="px-2 py-0.5 bg-emerald-600 text-white rounded uppercase text-[10px] font-bold">
                            Transmitted · {paynowStatus?.status || paynowSession.status}
                          </span>
                        </div>

                        {paynowSession.mode === 'web' &&
                          paynowSession.redirectUrl &&
                          paynowSession.redirectUrl.startsWith('https://') && (
                            <div className="space-y-2.5">
                              <p className="text-[#0B1B3B] font-medium">
                                Paynow invoice generated for <span className="font-mono font-bold">${paynowSession.amount.toFixed(2)} {paynowSession.currency}</span>. Open Paynow&apos;s secure checkout page below to authorize your payment:
                              </p>
                              <a
                                href={paynowSession.redirectUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#D62328] hover:bg-[#B31B20] text-white rounded-lg font-bold uppercase tracking-wider text-xs shadow-md transition-colors"
                              >
                                <span>Proceed to Paynow Checkout</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          )}

                        {paynowSession.mode !== 'web' && paynowSession.instructions && (
                          <div className="space-y-1.5">
                            <span className="text-[11px] font-mono uppercase text-[#D62328] font-bold block">
                              Mobile Money Instructions
                            </span>
                            <p className="text-[#0B1B3B] leading-relaxed bg-[#F6F8FC] p-3 border border-slate-200 rounded-lg">
                              {paynowSession.instructions}
                            </p>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-[11px] font-mono text-slate-500">
                          <span>Auto-checking payment confirmation every 4s...</span>
                          <button
                            type="button"
                            onClick={() => void handleCheckPaynowStatus(false)}
                            disabled={isPollingPaynow || isSubmitting}
                            className="inline-flex items-center gap-1.5 text-[#D62328] font-bold hover:underline cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${isPollingPaynow ? 'animate-spin' : ''}`} />
                            <span>Check Now</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Final Total Calculation Table */}
              <div className="p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl text-xs font-mono space-y-1.5">
                <div className="flex justify-between text-slate-600">
                  <span>Recipient:</span>
                  <span className="text-[#0B1B3B] font-semibold">{formData.firstName} {formData.lastName}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Destination:</span>
                  <span className="text-[#0B1B3B] font-semibold">{formData.city}, {formData.country}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal:</span>
                  <span className="text-[#0B1B3B] font-semibold">${subtotal}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Estimated Tax ({taxRate}%):</span>
                  <span className="text-[#0B1B3B] font-semibold">${estimatedTax}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Shipping:</span>
                  <span className="text-[#0B1B3B] font-semibold">${shippingAmount}</span>
                </div>
                <div className="flex justify-between text-base font-extrabold text-[#0B1B3B] pt-2 border-t border-slate-200">
                  <span className="font-sans uppercase">Final Charge:</span>
                  <span className="text-[#D62328]">${grandTotal} USD</span>
                </div>
              </div>

              {/* Customer Account Verification for Order Persistence */}
              <div className="p-4 bg-[#0B1B3B] text-white rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#FF6B6E] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold uppercase tracking-tight">
                      {sessionAccount || (currentUser && currentUser.emailVerified)
                        ? 'Verified Customer Account Linked'
                        : 'Account Login Required to Save & Track Order'}
                    </p>
                    <p className="text-slate-300 font-mono text-[11px] mt-0.5">
                      {sessionAccount
                        ? `Signed in as @${sessionAccount.username} (${sessionAccount.email}) — receipt & shipment tracking synced.`
                        : currentUser && currentUser.emailVerified
                        ? `Signed in as ${currentUser.email} — receipt & shipment tracking synced to database.`
                        : 'Log in, sign up for a customer account, or use Google Sign-In to track your shipment.'}
                    </p>
                  </div>
                </div>
                {!sessionAccount && (!currentUser || !currentUser.emailVerified) && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenLoginModal('login')}
                      className="px-3.5 py-2 bg-[#D62328] hover:bg-[#B31B20] text-white rounded-lg font-mono font-bold uppercase text-[11px] tracking-wider transition-colors cursor-pointer"
                    >
                      Login / Sign Up
                    </button>
                    <button
                      type="button"
                      onClick={handleGoogleSignInForCheckout}
                      disabled={isSigningIn}
                      className="px-3.5 py-2 bg-[#152D5C] hover:bg-[#1D3C7A] border border-[#2B4E93] text-white rounded-lg font-mono font-bold uppercase text-[11px] tracking-wider transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isSigningIn ? 'Connecting...' : 'Google Sign-In'}
                    </button>
                  </div>
                )}
              </div>

              {checkoutError && (
                <div
                  ref={bottomErrorRef}
                  className="p-3 bg-red-50 border border-red-200 rounded-xl text-[#D62328] text-xs font-mono flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{checkoutError}</span>
                </div>
              )}

              {/* Actions */}
              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-xs uppercase font-semibold text-slate-500 hover:text-[#0B1B3B] flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Shipping</span>
                </button>
                <div className="flex flex-wrap items-center gap-2.5">
                  {formData.paymentMethod === 'paynow' &&
                    paynowSession?.mode === 'web' &&
                    paynowSession.redirectUrl &&
                    paynowSession.redirectUrl.startsWith('https://') && (
                      <a
                        href={paynowSession.redirectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-6 py-3.5 bg-[#0B1B3B] hover:bg-[#152D5C] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-all inline-flex items-center gap-2 shadow-md"
                      >
                        <span>Open Paynow Page</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  <button
                    type="button"
                    onClick={handleSubmitPayment}
                    disabled={
                      isSubmitting ||
                      isSigningIn ||
                      isPollingPaynow ||
                      (formData.paymentMethod === 'paynow' && paynowConfigured === false && !paynowSession)
                    }
                    className="px-8 py-3.5 bg-[#D62328] hover:bg-[#B31B20] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-all flex items-center gap-2 active:scale-95 disabled:opacity-50 shadow-lg cursor-pointer"
                  >
                    {isSubmitting || isPollingPaynow ? (
                      <>
                        <span className="animate-spin">◌</span>
                        <span>
                          {formData.paymentMethod === 'paynow'
                            ? paynowSession
                              ? 'Verifying Paynow Payment...'
                              : 'Transmitting to Paynow...'
                            : 'Authorizing & Saving Order...'}
                        </span>
                      </>
                    ) : formData.paymentMethod === 'paynow' ? (
                      paynowSession ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Verify Paynow Payment · ${grandTotal} USD</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>
                            {paynowMode === 'web'
                              ? `Pay via Paynow Web · $${grandTotal} USD`
                              : `Send ${paynowMode === 'ecocash' ? 'EcoCash' : 'OneMoney'} Prompt · $${grandTotal} USD`}
                          </span>
                        </>
                      )
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        <span>{`Authorize Payment · $${grandTotal} USD`}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 4 && confirmedOrder && (
            <div className="space-y-6 text-center py-4">
              <div className="w-16 h-16 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-center mx-auto text-emerald-600">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div>
                <span className="text-xs font-mono uppercase tracking-widest text-[#D62328] font-bold">
                  Payment Authorized · Order Confirmed
                </span>
                <h3 className="text-2xl md:text-3xl font-extrabold text-[#0B1B3B] uppercase tracking-tight mt-1">
                  Order #{confirmedOrder.orderNumber}
                </h3>
                <p className="text-xs text-slate-500 font-mono mt-1">
                  Invoice #{confirmedOrder.invoiceNumber || `INV-${confirmedOrder.orderNumber.replace(/^OF-/i, '')}`} · Order Ref: {confirmedOrder.orderRef}
                </p>
              </div>

              {/* Order Status Timeline */}
              <div className="p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl text-left max-w-xl mx-auto">
                <div className="flex items-center justify-between text-xs font-mono mb-3">
                  <span className="text-slate-600">Estimated Delivery:</span>
                  <span className="text-[#0B1B3B] font-bold">{confirmedOrder.estimatedDelivery}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-[10px] font-mono">
                  <div className="p-2 bg-[#0B1B3B] text-white rounded-lg font-bold">
                    ✓ Verified &amp; Synced
                  </div>
                  <div className="p-2 bg-white text-slate-600 border border-slate-200 rounded-lg">
                    Preparing Cut &amp; Pack
                  </div>
                  <div className="p-2 bg-white text-slate-500 border border-slate-200 rounded-lg">
                    Courier Dispatch Handover
                  </div>
                </div>
              </div>

              {/* Itemized Order Receipt */}
              <div className="p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl text-left max-w-xl mx-auto space-y-2 text-xs font-mono">
                <div className="text-slate-500 uppercase text-[10px] pb-1 border-b border-slate-200">
                  Receipt Summary ({confirmedOrder.items.length} Items)
                </div>
                {confirmedOrder.items.map((it) => (
                  <div key={it.id} className="flex justify-between items-center py-1">
                    <div>
                      <span className="text-[#0B1B3B] font-sans font-bold">{it.title}</span>
                      <span className="text-slate-500 text-[11px] block">
                        Size: {it.size} · Qty: {it.quantity}
                      </span>
                    </div>
                    <span className="text-[#0B1B3B] font-bold tabular-nums">
                      ${it.price * it.quantity}
                    </span>
                  </div>
                ))}
                <div className="pt-2 border-t border-slate-200 space-y-1 text-slate-600">
                  <div className="flex justify-between">
                    <span>Subtotal:</span>
                    <span className="text-[#0B1B3B]">${confirmedOrder.subtotal}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Courier Delivery:</span>
                    <span className="text-[#0B1B3B]">${confirmedOrder.shippingAmount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Tax:</span>
                    <span className="text-[#0B1B3B]">${confirmedOrder.taxAmount}</span>
                  </div>
                  <div className="flex justify-between font-extrabold text-[#0B1B3B] pt-2 border-t border-slate-200 text-sm">
                    <span className="font-sans uppercase">Total Paid:</span>
                    <span className="text-[#D62328]">${confirmedOrder.total} USD</span>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                {onTrackOrder && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onTrackOrder(confirmedOrder.orderNumber);
                    }}
                    className="px-6 py-2.5 bg-[#D62328] hover:bg-[#B31B20] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-colors flex items-center gap-1.5 shadow-md cursor-pointer"
                  >
                    <Truck className="w-4 h-4" />
                    <span>Track Live Shipment</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={isDownloadingInvoice}
                  onClick={async () => {
                    setIsDownloadingInvoice(true);
                    try {
                      await downloadSalesOrderInvoicePdf(
                        buildInvoiceFromConfirmedOrder(confirmedOrder, commerceConfig)
                      );
                    } catch (err) {
                      console.error('Invoice PDF download failed:', err);
                    } finally {
                      setIsDownloadingInvoice(false);
                    }
                  }}
                  className="px-5 py-2.5 bg-[#0B1B3B] hover:bg-[#132954] disabled:opacity-60 text-white rounded-lg text-xs font-mono uppercase tracking-wider flex items-center gap-2 transition-colors shadow-sm cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isDownloadingInvoice ? 'Generating PDF...' : 'Download Invoice (PDF)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-5 py-2.5 border border-slate-200 bg-white hover:border-[#0B1B3B] text-[#0B1B3B] rounded-lg text-xs font-mono uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Receipt</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-6 py-2.5 bg-[#0B1B3B] hover:bg-[#132954] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-colors cursor-pointer"
                >
                  Return to Storefront
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
