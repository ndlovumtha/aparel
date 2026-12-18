import React from 'react';
import { STOREFRONT_CATEGORIES, StorefrontCategory } from '../types/store';

interface FooterProps {
  onOpenLogin: () => void;
  onOpenOrderTracker?: () => void;
  onOpenOrderHistory?: () => void;
  onOpenAbout: () => void;
  onSelectCategory: (category: 'All' | StorefrontCategory) => void;
}

export const Footer: React.FC<FooterProps> = ({
  onOpenLogin,
  onOpenOrderTracker,
  onOpenOrderHistory,
  onOpenAbout,
  onSelectCategory,
}) => {
  return (
    <footer className="bg-[#0B1B3B] border-t-4 border-[#D62328] text-slate-300 text-xs py-14 px-6">
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 mb-12">
          {/* Brand Col */}
          <div className="md:col-span-1 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-white p-1.5 flex items-center justify-center shrink-0 shadow-sm">
                <img
                  src="/assets/aistudio/Logo_c65ddf9c.png"
                  alt="Offside Apparell Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
                  OFFSIDE APPARELL
                </h3>
                <span className="text-[11px] font-medium text-[#FF6B6E] block mt-0.5">
                  More Than Just A Kit
                </span>
              </div>
            </div>
            <p className="text-slate-300 leading-relaxed text-xs">
              Delivering customised sportswear, industrial workwear, campus lifestyle apparel,
              and corporate uniform solutions with direct dispatch.
            </p>
            <div className="pt-2 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={onOpenAbout}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#FF6B6E] hover:text-white cursor-pointer text-left"
              >
                <span>→</span>
                <span>About Our 4 Brands</span>
              </button>
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-200 hover:text-[#FF6B6E] cursor-pointer text-left"
              >
                <span>→</span>
                <span>Customer Login / Sign Up</span>
              </button>
              {onOpenOrderHistory && (
                <button
                  type="button"
                  onClick={onOpenOrderHistory}
                  className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-200 hover:text-[#FF6B6E] cursor-pointer text-left"
                >
                  <span>→</span>
                  <span>Customer Order History</span>
                </button>
              )}
              {onOpenOrderTracker && (
                <button
                  type="button"
                  onClick={onOpenOrderTracker}
                  className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-200 hover:text-[#FF6B6E] cursor-pointer text-left"
                >
                  <span>→</span>
                  <span>Shipment Order Tracker</span>
                </button>
              )}
            </div>
          </div>

          {/* 4 Storefront Categories */}
          <div>
            <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-3">
              Brand Categories
            </h4>
            <ul className="space-y-2 text-slate-300">
              {STOREFRONT_CATEGORIES.map((category) => (
                <li key={category}>
                  <button
                    type="button"
                    onClick={() => onSelectCategory(category)}
                    className="hover:text-white transition-colors cursor-pointer text-left"
                  >
                    {category}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Value Pillars */}
          <div>
            <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-3">
              Commercial Propositions
            </h4>
            <ul className="space-y-2 text-slate-300">
              <li>Sportswear &amp; Club Replicas</li>
              <li>Industrial Workwear &amp; PPE</li>
              <li>Institutional Campus Merchandise</li>
              <li>Custom Corporate Uniforms</li>
            </ul>
          </div>

          {/* Logistics & Dispatch */}
          <div>
            <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-3">
              Logistics &amp; Dispatch
            </h4>
            <div className="space-y-2 font-mono text-[11px] text-slate-300">
              <p>Dispatch Hub: <span className="text-white">Harare, Zimbabwe</span></p>
              <p>Courier: <span className="text-white">Express Priority Delivery</span></p>
              <p>Fulfillment: <span className="text-white">Direct Warehouse Dispatch</span></p>
              <p>Security: <span className="text-emerald-300">256-Bit Encrypted Checkout</span></p>
            </div>
          </div>
        </div>

        {/* Bottom Line */}
        <div className="pt-8 border-t border-[#18305E] flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-slate-300">
          <p>© {new Date().getFullYear()} Offside Apparell. More Than Just A Kit.</p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onOpenAbout}
              className="hover:text-white transition-colors cursor-pointer"
            >
              About Us
            </button>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>Privacy Protocol</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>Terms of Supply</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
