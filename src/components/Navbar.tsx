import React from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import { SessionAccount, STOREFRONT_CATEGORIES, StorefrontCategory } from '../types/store';
import { ShoppingBag, User, Search, X, LogIn, UserPlus, LogOut, Shield } from 'lucide-react';

interface NavbarProps {
  cartCount: number;
  activeView: 'store' | 'about';
  selectedCategory: 'All' | StorefrontCategory;
  onSelectCategory: (category: 'All' | StorefrontCategory) => void;
  onSelectAbout: () => void;
  onGoHome: () => void;
  onOpenCart: () => void;
  onOpenLogin: (mode?: 'login' | 'signup') => void;
  onOpenOperations: () => void;
  onLogoutAll: () => void;
  onOpenOrderHistory: () => void;
  canAccessOperations: boolean;
  sessionAccount: SessionAccount | null;
  currentUser: FirebaseUser | null;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onSearchSubmit?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  cartCount,
  activeView,
  selectedCategory,
  onSelectCategory,
  onSelectAbout,
  onGoHome,
  onOpenCart,
  onOpenLogin,
  onOpenOperations,
  onLogoutAll,
  onOpenOrderHistory,
  canAccessOperations,
  sessionAccount,
  currentUser,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
}) => {
  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchSubmit?.();
  };

  const isSignedIn = Boolean(sessionAccount || currentUser);
  const accountLabel = sessionAccount
    ? `@${sessionAccount.username}`
    : currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Customer';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 px-4 sm:px-6 py-3">
        {/* Zone 1: Offside Apparell Logo + Wordmark */}
        <button
          type="button"
          onClick={onGoHome}
          className="flex items-center gap-2.5 text-[#0B1B3B] whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity cursor-pointer text-left"
        >
          <img
            src="/assets/aistudio/Logo_c65ddf9c.png"
            alt="Offside Apparell Logo"
            className="h-9 w-auto object-contain shrink-0"
          />
          <div className="leading-none">
            <span className="text-sm sm:text-base font-extrabold tracking-tight uppercase block">
              OFFSIDE <span className="text-[#D62328]">APPARELL</span>
            </span>
            <span className="hidden sm:block text-[9px] font-semibold uppercase tracking-[0.18em] text-slate-500 mt-0.5">
              More Than Just A Kit
            </span>
          </div>
        </button>

        {/* Zone 2: 4 Category Links + About Link */}
        <nav
          aria-label="Primary Categories"
          className="hidden lg:flex items-center gap-4 xl:gap-5 text-xs xl:text-[13px] font-semibold text-slate-600"
        >
          {STOREFRONT_CATEGORIES.map((category) => {
            const isActive = activeView === 'store' && selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => onSelectCategory(category)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'text-[#D62328] border-[#D62328] font-bold'
                    : 'text-slate-700 border-transparent hover:text-[#0B1B3B]'
                }`}
              >
                {category}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onSelectAbout}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'about'
                ? 'text-[#D62328] border-[#D62328] font-bold'
                : 'text-slate-700 border-transparent hover:text-[#0B1B3B]'
            }`}
          >
            About
          </button>
        </nav>

        {/* Zone 3: Search + Account + Bag CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <form onSubmit={handleFormSubmit} className="hidden xl:block relative w-44">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search catalog..."
              aria-label="Search catalog by title or category"
              className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] placeholder:text-slate-400 pl-8 pr-7 py-2 text-xs focus:outline-none focus:border-[#0B1B3B] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear catalog search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0B1B3B] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          <button
            type="button"
            onClick={onOpenOrderHistory}
            aria-label="Open Customer Order History & Profile"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B1B3B] bg-[#F6F8FC] hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <User className="w-3.5 h-3.5 text-[#D62328]" />
            <span className="hidden sm:inline">{isSignedIn ? 'My Orders' : 'Orders'}</span>
          </button>

          {!isSignedIn ? (
            <>
              <button
                type="button"
                onClick={() => onOpenLogin('login')}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B1B3B] bg-white hover:bg-[#F6F8FC] border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-[#0B1B3B]" />
                <span>Login</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenLogin('signup')}
                className="hidden sm:flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#D62328] bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Sign Up</span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              {canAccessOperations && (
                <button
                  type="button"
                  onClick={onOpenOperations}
                  className="flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-[#0B1B3B] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Open Operations Console"
                >
                  <Shield className="w-3.5 h-3.5 text-[#D62328]" />
                  <span className="hidden 2xl:inline">Operations</span>
                </button>
              )}

              <button
                type="button"
                onClick={onLogoutAll}
                title={`Signed in as ${accountLabel} — Click to Log Out`}
                className="flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-[#F6F8FC] hover:bg-red-50 hover:text-[#D62328] border border-slate-200 hover:border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="hidden sm:inline max-w-[100px] truncate">{accountLabel}</span>
                <LogOut className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenCart}
            aria-label="Open Shopping Bag"
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-white bg-[#0B1B3B] hover:bg-[#D62328] active:scale-95 transition-all rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Bag</span>
            <span className="font-mono tabular-nums bg-white text-[#0B1B3B] px-1.5 py-0.2 rounded text-[11px] font-bold">
              {cartCount}
            </span>
          </button>
        </div>
      </div>

      {/* Tablet & Mobile Category Header Strip + Search */}
      <div className="lg:hidden border-t border-slate-100 px-4 sm:px-6 py-2 flex items-center gap-4 overflow-x-auto bg-[#F6F8FC]">
        {STOREFRONT_CATEGORIES.map((category) => {
          const isActive = activeView === 'store' && selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => onSelectCategory(category)}
              className={`text-xs font-semibold whitespace-nowrap shrink-0 py-1 cursor-pointer ${
                isActive ? 'text-[#D62328] font-bold underline underline-offset-4' : 'text-[#0B1B3B]'
              }`}
            >
              {category}
            </button>
          );
        })}
        <button
          type="button"
          onClick={onSelectAbout}
          className={`text-xs font-semibold whitespace-nowrap shrink-0 py-1 cursor-pointer ${
            activeView === 'about' ? 'text-[#D62328] font-bold underline underline-offset-4' : 'text-[#0B1B3B]'
          }`}
        >
          About
        </button>
      </div>

      {/* Compact Search Bar for <xl */}
      <div className="xl:hidden px-4 sm:px-6 py-2.5 border-t border-slate-100 bg-white">
        <form onSubmit={handleFormSubmit} className="relative w-full">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search across all 4 categories..."
            aria-label="Search catalog by title or category"
            className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] placeholder:text-slate-400 pl-8 pr-8 py-1.5 text-xs focus:outline-none focus:border-[#0B1B3B] transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear catalog search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0B1B3B] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </form>
      </div>
    </header>
  );
};
