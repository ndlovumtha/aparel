import React, { useEffect, useMemo, useState } from 'react';
import { Product } from '../types/store';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Info,
  Plus,
  Shirt,
  Users,
  Handshake,
  TrendingUp,
  BadgeDollarSign,
} from 'lucide-react';

interface HeroProps {
  onExploreClick: () => void;
  onOpenAbout: () => void;
  products?: Product[];
  onSelectProduct?: (product: Product) => void;
  onQuickAdd?: (product: Product) => void;
}

interface ContentSlide {
  id: string;
  label: string;
  kicker: string;
  headlineTop: string;
  headlineNavy: string;
  headlineRedPrefix: string;
  headlineRedMain: string;
  description: string;
  primaryCta: string;
  secondaryCta: string;
  image: string;
  imageAlt: string;
  isFullArtworkBanner?: boolean;
  product?: Product;
}

const CLUB_PILLARS = [
  { icon: Shirt, label: 'Official Replicas' },
  { icon: Users, label: 'Fan Engagement' },
  { icon: Handshake, label: 'Sponsorship Activation' },
  { icon: TrendingUp, label: 'Commercial Growth' },
  { icon: BadgeDollarSign, label: 'Sustainable Revenue' },
];

export const Hero: React.FC<HeroProps> = ({
  onExploreClick,
  onOpenAbout,
  products = [],
  onSelectProduct,
  onQuickAdd,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const slides = useMemo<ContentSlide[]>(() => {
    const curatedPool = [
      ...products.filter((p) => p.id.startsWith('offside-woo-')),
      ...products.filter((p) => !p.id.startsWith('offside-woo-')),
    ].sort((a, b) => (b.inStock ? 1 : 0) - (a.inStock ? 1 : 0));

    const featuredProducts: Product[] = [];
    const seenCategories = new Set<string>();
    for (const item of curatedPool) {
      if (!seenCategories.has(item.category)) {
        seenCategories.add(item.category);
        featuredProducts.push(item);
      }
      if (featuredProducts.length >= 3) break;
    }
    if (featuredProducts.length < 3) {
      for (const item of curatedPool) {
        if (!featuredProducts.some((f) => f.id === item.id)) {
          featuredProducts.push(item);
        }
        if (featuredProducts.length >= 3) break;
      }
    }

    const primaryBanner: ContentSlide = {
      id: 'club-revenue',
      label: 'Multi-Brand Showcase',
      kicker: 'Offside Apparell · 4 Distinct Divisions',
      headlineTop: 'WE HELP',
      headlineNavy: 'FOOTBALL CLUBS',
      headlineRedPrefix: 'GENERATE MORE',
      headlineRedMain: 'REVENUE',
      description:
        'Offside Apparell partners with clubs, institutions, and organisations across sportswear, industrial workwear, university lifestyle merchandise, and corporate uniforms.',
      primaryCta: 'Explore Storefront Catalog',
      secondaryCta: 'About Our Brands',
      image: '/assets/aistudio/slider_12_0f5e8077.jpeg',
      imageAlt:
        'Offside Apparell helps football clubs generate more revenue with official match replicas, hoodies, caps, scarves, and supporter merchandise',
      isFullArtworkBanner: true,
    };

    if (featuredProducts.length === 0) {
      return [
        primaryBanner,
        {
          id: 'matchday-replicas',
          label: 'Offside Sportswear',
          kicker: 'Sportswear · Teamwear · Club Merchandise',
          headlineTop: 'BEYOND THE KIT',
          headlineNavy: 'MATCHDAY PRIDE',
          headlineRedPrefix: 'CLUB & TEAMWEAR',
          headlineRedMain: 'COLLECTIONS',
          description:
            'Customised sportswear, teamwear, and supporter merchandise helping clubs, academies, schools, and associations build identity and commercial value.',
          primaryCta: 'Shop Collection',
          secondaryCta: 'About Our Brands',
          image: '/src/assets/images/product_stealth_jersey_1793037645515.jpg',
          imageAlt: 'Offside Apparell matchday jersey built for clubs and supporters',
        },
        {
          id: 'workwear-corporate',
          label: 'Industrial & Corporate',
          kicker: 'Offside Industrial · Sabeth Corporate Wear',
          headlineTop: 'BUILT FOR TEAMS',
          headlineNavy: 'WORKFORCE READY',
          headlineRedPrefix: 'WORKWEAR &',
          headlineRedMain: 'UNIFORMS',
          description:
            'Protective industrial clothing, PPE outerwear, and tailored corporate uniforms designed for demanding environments and strong brand presentation.',
          primaryCta: 'Browse Catalog',
          secondaryCta: 'About Our Brands',
          image: '/src/assets/images/product_technical_jacket_1793037646546.jpg',
          imageAlt: 'Offside Industrial and corporate outerwear designed for protection and presentation',
        },
      ];
    }

    const catalogSlides: ContentSlide[] = featuredProducts.map((prod) => ({
      id: `slide-${prod.id}`,
      label: prod.title,
      kicker: `${prod.category} · Official Collection`,
      headlineTop: prod.category.toUpperCase(),
      headlineNavy: prod.title.toUpperCase(),
      headlineRedPrefix: `$${prod.price} USD`,
      headlineRedMain: prod.inStock ? `${prod.inventoryQuantity} IN STOCK` : 'RESTOCKING',
      description: prod.description || prod.tagline,
      primaryCta: 'View Product & Sizes',
      secondaryCta: prod.inStock ? 'Quick Add to Bag' : 'About Our Brands',
      image: prod.image,
      imageAlt: prod.title,
      product: prod,
    }));

    return [primaryBanner, ...catalogSlides];
  }, [products]);

  const safeIndex = activeIndex % slides.length;
  const activeSlide = slides[safeIndex];

  useEffect(() => {
    if (isPaused || slides.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [isPaused, slides.length]);

  const handlePrev = () => {
    setActiveIndex((prev) => (prev === 0 ? slides.length - 1 : prev - 1));
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  const handlePrimaryAction = () => {
    if (activeSlide.product && onSelectProduct) {
      onSelectProduct(activeSlide.product);
      return;
    }
    onExploreClick();
  };

  const handleSecondaryAction = () => {
    if (activeSlide.product && activeSlide.product.inStock && onQuickAdd) {
      onQuickAdd(activeSlide.product);
      return;
    }
    onOpenAbout();
  };

  return (
    <section
      aria-label="Storefront Featured Content Slider"
      className="relative bg-[#F6F8FC] border-b border-slate-200 overflow-hidden"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-6 md:pt-7 md:pb-8 space-y-4">
        {/* Main Content Slider Frame */}
        <div className="relative bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_12px_40px_rgba(11,27,59,0.08)]">
          {activeSlide.isFullArtworkBanner ? (
            <div className="relative bg-[#F6F8FC]">
              {/* Primary Attached Brand Artwork */}
              <div className="relative w-full aspect-[16/6.2] min-h-[220px] sm:min-h-[300px] lg:min-h-[420px] overflow-hidden bg-gradient-to-r from-[#F6F8FC] via-white to-[#0B1B3B]">
                <img
                  src={activeSlide.image}
                  alt={activeSlide.imageAlt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center transition-transform duration-700"
                />
              </div>

              {/* Clean Interactive CTA & Navigation Strip */}
              <div className="bg-white border-t border-slate-200 px-5 sm:px-8 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span className="font-bold text-[#0B1B3B] uppercase tracking-wider">
                      {activeSlide.kicker}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>
                      {products.length > 0
                        ? `${products.length} Official Storefront Items Ready`
                        : 'Sportswear · Industrial · University · Corporate'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={handlePrimaryAction}
                    className="px-5 py-2.5 bg-[#0B1B3B] hover:bg-[#132954] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>{activeSlide.primaryCta}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleSecondaryAction}
                    className="px-4 py-2.5 bg-[#D62328] hover:bg-[#B31B20] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Info className="w-3.5 h-3.5" />
                    <span>{activeSlide.secondaryCta}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch min-h-[380px] lg:min-h-[470px] bg-[#F7F9FC]">
              {/* Left Editorial Typography Panel */}
              <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 mb-3">
                    <img
                      src="/assets/aistudio/Logo_c65ddf9c.png"
                      alt="Offside Apparell Logo"
                      className="h-7 w-auto object-contain shrink-0"
                    />
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#D62328]">
                      {activeSlide.kicker}
                    </p>
                  </div>

                  <h1
                    className="font-extrabold uppercase tracking-tight mb-4"
                    style={{
                      fontSize: 'clamp(1.75rem, 3.3vw, 2.85rem)',
                      lineHeight: 1.05,
                      textWrap: 'balance',
                    }}
                  >
                    <span className="block text-[#0B1B3B] text-[0.55em] font-bold tracking-wide mb-1">
                      {activeSlide.headlineTop}
                    </span>
                    <span className="block text-[#0B1B3B]">{activeSlide.headlineNavy}</span>
                    <span className="block text-[#D62328] text-[0.68em] font-bold mt-1.5 font-mono tabular-nums">
                      {activeSlide.headlineRedPrefix} · {activeSlide.headlineRedMain}
                    </span>
                  </h1>

                  <p className="text-sm sm:text-base text-slate-700 max-w-xl leading-relaxed mb-5 line-clamp-3">
                    {activeSlide.description}
                  </p>

                  {activeSlide.product && (
                    <div className="mb-5 flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <span className="text-slate-500 uppercase">Sizes:</span>
                      {activeSlide.product.sizes.slice(0, 6).map((sz) => (
                        <span
                          key={sz}
                          className="px-2 py-0.5 bg-white border border-slate-200 rounded text-[#0B1B3B] font-semibold"
                        >
                          {sz}
                        </span>
                      ))}
                      {activeSlide.product.sizes.length > 6 && (
                        <span className="text-slate-500">
                          +{activeSlide.product.sizes.length - 6} more
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3 mb-5">
                    <button
                      type="button"
                      onClick={handlePrimaryAction}
                      className="px-6 py-3 bg-[#0B1B3B] hover:bg-[#132954] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>{activeSlide.primaryCta}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleSecondaryAction}
                      className="px-5 py-3 bg-[#D62328] hover:bg-[#B31B20] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {activeSlide.product && activeSlide.product.inStock ? (
                        <Plus className="w-3.5 h-3.5" />
                      ) : (
                        <Info className="w-3.5 h-3.5" />
                      )}
                      <span>{activeSlide.secondaryCta}</span>
                    </button>
                  </div>
                </div>

                {/* Matching 5-Icon Club Value Strip */}
                <div className="mt-7 pt-5 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {CLUB_PILLARS.map((pillar) => {
                    const Icon = pillar.icon;
                    return (
                      <div key={pillar.label} className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-full bg-[#0B1B3B] text-white flex items-center justify-center shrink-0">
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-[11px] font-bold uppercase leading-tight text-[#0B1B3B]">
                          {pillar.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Deep Navy + Crimson Framed Visual Column */}
              <div className="lg:col-span-5 relative bg-[#0B1B3B] overflow-hidden min-h-[260px] lg:min-h-full">
                <div
                  aria-hidden="true"
                  className="hidden lg:block absolute -left-8 inset-y-0 w-16 bg-[#D62328] -skew-x-6 z-10 pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="hidden lg:block absolute -left-11 inset-y-0 w-10 bg-[#0B1B3B] -skew-x-6 z-20 pointer-events-none"
                />

                <img
                  src={activeSlide.image}
                  alt={activeSlide.imageAlt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center opacity-90 transition-transform duration-700"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1B3B]/90 via-[#0B1B3B]/20 to-transparent pointer-events-none" />

                <div className="absolute bottom-5 left-6 right-5 z-20 flex items-end justify-between text-xs text-white">
                  <div>
                    <span className="font-bold uppercase tracking-wider block text-[11px] text-[#F8FAFC]">
                      {activeSlide.product ? activeSlide.product.category : 'Offside Apparell'}
                    </span>
                    <span className="text-slate-300 text-[11px]">More Than Just A Kit</span>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#FF6B6E] tabular-nums">
                    0{safeIndex + 1} / 0{slides.length}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Left / Right Slider Controls */}
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous slide"
            className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-30 w-9 h-9 rounded-full bg-white/95 hover:bg-white text-[#0B1B3B] border border-slate-200 shadow-md items-center justify-center transition-transform hover:scale-105 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleNext}
            aria-label="Next slide"
            className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-30 w-9 h-9 rounded-full bg-white/95 hover:bg-white text-[#0B1B3B] border border-slate-200 shadow-md items-center justify-center transition-transform hover:scale-105 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {/* Bottom Content Slider Switcher Tabs */}
          <div
            className={`grid bg-[#0B1B3B] border-t border-[#152B56] ${
              slides.length === 4
                ? 'grid-cols-2 lg:grid-cols-4'
                : slides.length === 2
                ? 'grid-cols-2'
                : 'grid-cols-3'
            }`}
          >
            {slides.map((slide, idx) => {
              const isActive = idx === safeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`relative px-3 sm:px-5 py-3 text-left transition-colors cursor-pointer ${
                    isActive ? 'bg-[#132954] text-white' : 'text-slate-300 hover:bg-[#102348] hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold tabular-nums text-[#FF6B6E]">
                      0{idx + 1}
                    </span>
                    <span className="hidden md:inline text-[11px] text-slate-300 truncate">
                      {slide.kicker}
                    </span>
                  </div>
                  <span className="block text-xs sm:text-sm font-semibold truncate mt-0.5">
                    {slide.label}
                  </span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-1 bg-[#D62328]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
