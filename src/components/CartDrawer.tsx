import React from 'react';
import { CartItem } from '../types/store';
import { PaymentOptionsStrip } from './PaymentOptionsStrip';
import { X, Trash2, ArrowRight, ShieldCheck, ShoppingBag } from 'lucide-react';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onUpdateQuantity: (id: string, delta: number) => void;
  onRemoveItem: (id: string) => void;
  onCheckout: () => void;
  freeShippingThreshold?: number;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onUpdateQuantity,
  onRemoveItem,
  onCheckout,
  freeShippingThreshold = 150,
}) => {
  if (!isOpen) return null;

  const subtotal = items.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const threshold = Math.max(1, freeShippingThreshold || 150);
  const amountToFreeShipping = Math.max(0, threshold - subtotal);
  const progressPercent = Math.min(100, (subtotal / threshold) * 100);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#0B1B3B]/60 backdrop-blur-sm flex justify-end">
      <div
        className="w-full max-w-md bg-white border-l border-slate-200 h-full flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="p-5 bg-[#0B1B3B] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#FF6B6E]" />
            <h3 className="text-base font-bold uppercase tracking-tight">
              Shopping Bag ({items.reduce((acc, i) => acc + i.quantity, 0)})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bag"
            className="p-1 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free Priority Shipping Bar */}
        <div className="px-5 py-3 bg-[#F6F8FC] border-b border-slate-200">
          <div className="flex items-center justify-between text-xs mb-1.5 font-mono">
            <span className="text-slate-700">
              {amountToFreeShipping > 0
                ? `Add $${amountToFreeShipping} for Free Express Delivery`
                : 'Unlocked: Free Express Priority Delivery'}
            </span>
            <span className="text-[#D62328] font-bold tabular-nums">
              {progressPercent.toFixed(0)}%
            </span>
          </div>
          <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-[#D62328] h-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Itemized List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {items.length === 0 ? (
            <div className="py-24 text-center">
              <ShoppingBag className="w-10 h-10 text-slate-400 mx-auto mb-3" />
              <p className="text-[#0B1B3B] text-sm font-bold mb-1">Your bag is currently empty.</p>
              <p className="text-slate-500 text-xs mb-6">
                Explore Offside Sportswear, Offside Industrial, Makokoba University, and Sabeth Corporate Wear collections.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 bg-[#0B1B3B] hover:bg-[#D62328] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
              >
                Shop Collection
              </button>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="p-3 bg-[#F6F8FC] border border-slate-200 rounded-xl flex gap-3.5 items-center"
              >
                <div className="w-16 h-16 bg-white overflow-hidden shrink-0 border border-slate-200 rounded-lg">
                  <img
                    src={item.image}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <h4 className="text-xs font-bold text-[#0B1B3B] uppercase truncate">
                    {item.title}
                  </h4>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 font-mono">
                    <span>Size: {item.size}</span>
                    <span>·</span>
                    <span>{item.color}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <div className="flex items-center border border-slate-200 bg-white rounded-md">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.id, -1)}
                        className="px-2 py-0.5 text-xs text-slate-600 hover:text-[#0B1B3B] font-mono cursor-pointer"
                      >
                        -
                      </button>
                      <span className="px-2 text-xs font-mono text-[#0B1B3B] tabular-nums font-bold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(item.id, 1)}
                        className="px-2 py-0.5 text-xs text-slate-600 hover:text-[#0B1B3B] font-mono cursor-pointer"
                      >
                        +
                      </button>
                    </div>

                    <span className="text-xs font-mono font-bold text-[#0B1B3B] tabular-nums">
                      ${item.price * item.quantity}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveItem(item.id)}
                  aria-label="Remove item"
                  className="p-1.5 text-slate-400 hover:text-[#D62328] transition-colors shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Footer & Checkout Area */}
        {items.length > 0 && (
          <div className="p-5 bg-[#F6F8FC] border-t border-slate-200 space-y-4">
            {/* Calculations Breakdown */}
            <div className="space-y-1.5 text-xs font-mono">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="text-[#0B1B3B] font-semibold tabular-nums">${subtotal}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Shipping</span>
                <span>{subtotal >= threshold ? 'FREE' : 'Calculated at Checkout'}</span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-[#0B1B3B] pt-2 border-t border-slate-200">
                <span className="font-sans uppercase">Total (Est.)</span>
                <span className="text-[#D62328] tabular-nums">${subtotal} USD</span>
              </div>
            </div>

            <PaymentOptionsStrip variant="compact" title="Checkout Options" />

            {/* Proceed Button */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onCheckout();
              }}
              className="w-full py-3.5 px-6 bg-[#D62328] hover:bg-[#B31B20] active:scale-[0.99] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-all flex items-center justify-center gap-2 shadow-md cursor-pointer"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="flex items-center justify-center gap-2 text-[10px] text-slate-500 font-mono">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0B1B3B]" />
              <span>Offside Apparell Encrypted Checkout · 30-Day Fit Guarantee</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
