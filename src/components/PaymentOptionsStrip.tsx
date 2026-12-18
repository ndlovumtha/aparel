import React from 'react';
import { CreditCard, Globe, Smartphone } from 'lucide-react';

export interface PaymentOptionBadge {
  id: string;
  label: string;
  detail: string;
  icon: 'card' | 'paynow' | 'mobile';
}

export const STORE_PAYMENT_OPTIONS: PaymentOptionBadge[] = [
  { id: 'card', label: 'Visa & Mastercard', detail: 'Credit / Debit Card', icon: 'card' },
  { id: 'paynow-web', label: 'Paynow Web', detail: 'ZimSwitch & Cards', icon: 'paynow' },
  { id: 'ecocash', label: 'EcoCash', detail: 'Econet Mobile Money', icon: 'mobile' },
  { id: 'onemoney', label: 'OneMoney', detail: 'NetOne Mobile Money', icon: 'mobile' },
];

interface PaymentOptionsStripProps {
  variant?: 'light' | 'navy' | 'compact';
  title?: string;
}

export const PaymentOptionsStrip: React.FC<PaymentOptionsStripProps> = ({
  variant = 'light',
  title = 'Payment Options',
}) => {
  const renderIcon = (icon: PaymentOptionBadge['icon'], className: string) => {
    if (icon === 'card') return <CreditCard className={className} />;
    if (icon === 'paynow') return <Globe className={className} />;
    return <Smartphone className={className} />;
  };

  if (variant === 'compact') {
    return (
      <div className="space-y-1.5 text-[11px]">
        <span className="font-bold uppercase tracking-wider text-[#0B1B3B] block">{title}:</span>
        <div className="grid grid-cols-2 gap-1.5">
          {STORE_PAYMENT_OPTIONS.map((opt) => (
            <span
              key={opt.id}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-200 rounded-md text-[#0B1B3B] font-medium"
            >
              {renderIcon(opt.icon, 'w-3 h-3 text-[#D62328] shrink-0')}
              <span className="truncate">{opt.label}</span>
            </span>
          ))}
        </div>
      </div>
    );
  }

  const isNavy = variant === 'navy';

  return (
    <div
      className={
        isNavy
          ? 'bg-[#102348] border border-[#1E3A70] rounded-xl p-4'
          : 'bg-[#F6F8FC] border border-slate-200 rounded-xl p-4'
      }
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
        <span
          className={`text-xs font-bold uppercase tracking-wider ${
            isNavy ? 'text-white' : 'text-[#0B1B3B]'
          }`}
        >
          {title}
        </span>
        <span className={`text-[11px] font-mono ${isNavy ? 'text-slate-300' : 'text-slate-500'}`}>
          256-Bit Encrypted Checkout
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {STORE_PAYMENT_OPTIONS.map((opt) => (
          <div
            key={opt.id}
            className={
              isNavy
                ? 'bg-[#0B1B3B] border border-[#1E3A70] rounded-lg px-3 py-2 flex items-center gap-2'
                : 'bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center gap-2'
            }
          >
            <span
              className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
                isNavy ? 'bg-[#152D5C] text-[#FF6B6E]' : 'bg-[#0B1B3B] text-white'
              }`}
            >
              {renderIcon(opt.icon, 'w-3.5 h-3.5')}
            </span>
            <div className="min-w-0">
              <span
                className={`block text-xs font-bold truncate ${
                  isNavy ? 'text-white' : 'text-[#0B1B3B]'
                }`}
              >
                {opt.label}
              </span>
              <span
                className={`block text-[10px] truncate ${
                  isNavy ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {opt.detail}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
