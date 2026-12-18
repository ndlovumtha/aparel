import React, { useState, useMemo } from 'react';
import { Product, STOREFRONT_CATEGORIES, StorefrontCategory } from '../types/store';
import { ProductCard } from './ProductCard';
import { Filter, Search, X } from 'lucide-react';

interface ProductGridProps {
  products: Product[];
  selectedCategory: 'All' | StorefrontCategory;
  onSelectCategory: (category: 'All' | StorefrontCategory) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  searchQuery?: string;
  onClearSearch?: () => void;
}

export const ProductGrid: React.FC<ProductGridProps> = ({
  products,
  selectedCategory,
  onSelectCategory,
  onSelectProduct,
  onQuickAdd,
  searchQuery = '',
  onClearSearch,
}) => {
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc'>('featured');

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: products.length };
    for (const cat of STOREFRONT_CATEGORIES) {
      counts[cat] = products.filter((p) => p.category === cat).length;
    }
    return counts;
  }, [products]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => {
        const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
        const matchesSearch =
          !normalizedQuery ||
          p.title.toLowerCase().includes(normalizedQuery) ||
          p.category.toLowerCase().includes(normalizedQuery);
        return matchesCategory && matchesSearch;
      })
      .sort((a, b) => {
        if (sortBy === 'price-asc') return a.price - b.price;
        if (sortBy === 'price-desc') return b.price - a.price;
        return (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
      });
  }, [products, selectedCategory, sortBy, normalizedQuery]);

  const filterCategories: ('All' | StorefrontCategory)[] = ['All', ...STOREFRONT_CATEGORIES];

  return (
    <section id="collection" className="bg-white py-14 md:py-16 px-6 border-b border-slate-200">
      <div className="max-w-7xl mx-auto">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-widest text-[#D62328] mb-2 font-bold">
              <span>Official Storefront Catalog</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="text-slate-500">
                {selectedCategory === 'All'
                  ? `${products.length} Products Across 4 Brand Divisions`
                  : `${selectedCategory} (${filteredProducts.length} ${
                      filteredProducts.length === 1 ? 'Item' : 'Items'
                    })`}
              </span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0B1B3B] uppercase">
              {selectedCategory === 'All' ? 'All Apparel Collections' : selectedCategory}
            </h2>
          </div>

          <p className="text-sm text-slate-600 max-w-md leading-relaxed">
            Shop across Offside Sportswear, Offside Industrial, Makokoba University, and Sabeth Corporate Wear with live inventory and express checkout.
          </p>
        </div>

        {/* 4-Category Filter & Sorting Bar */}
        <div className="bg-[#F6F8FC] border border-slate-200 rounded-xl p-3 mb-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            <span className="text-xs uppercase text-slate-500 font-semibold px-2 flex items-center gap-1.5 shrink-0">
              <Filter className="w-3.5 h-3.5 text-[#D62328]" />
              <span>Category:</span>
            </span>
            {filterCategories.map((cat) => {
              const active = selectedCategory === cat;
              const count = categoryCounts[cat] ?? 0;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onSelectCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0B1B3B] text-white shadow-sm'
                      : 'text-slate-600 hover:text-[#0B1B3B] hover:bg-white'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>

          {/* Sort controls */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-500 uppercase font-semibold">Sort:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'featured' | 'price-asc' | 'price-desc')}
                className="bg-white border border-slate-200 rounded-lg text-xs text-[#0B1B3B] font-medium px-2.5 py-1.5 focus:outline-none focus:border-[#0B1B3B]"
              >
                <option value="featured">Featured Collection</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
            </div>
          </div>
        </div>

        {/* Active Search Feedback Bar */}
        {normalizedQuery && (
          <div className="mb-6 px-4 py-2.5 bg-[#F6F8FC] border border-slate-200 rounded-xl flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-slate-700">
              <Search className="w-3.5 h-3.5 text-[#D62328]" />
              <span>
                Showing results for{' '}
                <span className="text-[#0B1B3B] font-bold">"{searchQuery.trim()}"</span> (
                {filteredProducts.length} {filteredProducts.length === 1 ? 'item' : 'items'})
              </span>
            </div>
            {onClearSearch && (
              <button
                type="button"
                onClick={onClearSearch}
                className="text-slate-500 hover:text-[#0B1B3B] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        )}

        {/* Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="py-20 text-center border border-dashed border-slate-300 rounded-2xl bg-[#F6F8FC]">
            <p className="text-slate-600 text-sm mb-3">
              {normalizedQuery
                ? `No apparel found matching "${searchQuery.trim()}".`
                : 'No apparel found matching the selected category.'}
            </p>
            <button
              type="button"
              onClick={() => {
                onSelectCategory('All');
                onClearSearch?.();
              }}
              className="px-4 py-2 bg-[#0B1B3B] hover:bg-[#D62328] text-white text-xs font-semibold uppercase tracking-wider rounded-lg cursor-pointer transition-colors"
            >
              Show All Categories
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
            {filteredProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onSelect={onSelectProduct}
                onQuickAdd={onQuickAdd}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
