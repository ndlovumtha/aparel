import React from 'react';
import { Product } from '../types/store';
import { evaluateProductStockHealth, getProductSizeStock } from '../utils/inventory';
import { Plus, AlertCircle, CheckCircle2, XCircle } from 'lucide-react';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onSelect,
  onQuickAdd,
}) => {
  const { totalStock, floor } = evaluateProductStockHealth(product);
  const isOut = totalStock <= 0;
  const isLow = totalStock > 0 && totalStock <= floor;

  return (
    <div
      onClick={() => onSelect(product)}
      className="group flex flex-col bg-white border border-slate-200 hover:border-[#0B1B3B]/40 hover:shadow-[0_12px_32px_rgba(11,27,59,0.08)] hover:-translate-y-0.5 rounded-xl transition-all duration-200 cursor-pointer overflow-hidden"
    >
      {/* 65-75% Card Height Image Container */}
      <div className="relative aspect-[4/3] w-full bg-[#F6F8FC] overflow-hidden">
        <img
          src={product.image}
          alt={product.title}
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500 ${
            isOut ? 'opacity-50 grayscale-[40%]' : ''
          }`}
        />

        {/* Single subtle top tag */}
        {product.featured && (
          <div className="absolute top-3 left-3 px-2.5 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider text-white bg-[#0B1B3B]/90">
            Featured Issue
          </div>
        )}

        {/* Quick Add Overlay on desktop hover */}
        <div className="absolute inset-x-3 bottom-3 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <button
            type="button"
            disabled={isOut}
            onClick={(e) => {
              e.stopPropagation();
              if (!isOut) onQuickAdd(product);
            }}
            className={`w-full py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 shadow-md ${
              isOut
                ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                : 'bg-[#0B1B3B] text-white hover:bg-[#D62328] cursor-pointer'
            }`}
          >
            {isOut ? (
              <span>Currently Out of Stock</span>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>Quick Add Available Size</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Card Content & Metadata */}
      <div className="p-4 flex-1 flex flex-col justify-between">
        <div>
          {/* Clean unboxed metadata line */}
          <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-slate-500 mb-1.5 font-medium">
            <div className="flex items-center gap-1.5 truncate">
              <span className="text-[#D62328] font-bold">{product.category}</span>
            </div>
          </div>

          <h3 className="text-base font-bold text-[#0B1B3B] tracking-tight group-hover:text-[#D62328] transition-colors">
            {product.title}
          </h3>

          <p className="text-xs text-slate-600 mt-1 line-clamp-1">
            {product.tagline}
          </p>

          {/* Colorways & Per-Size Availability Matrix */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" title="Available Color Variants">
              {product.colors.map((c) => (
                <span
                  key={c.name}
                  title={c.name}
                  className="w-3 h-3 rounded-full border border-slate-300 inline-block"
                  style={{ backgroundColor: c.hex }}
                />
              ))}
              <span className="text-[10px] font-mono text-slate-500 ml-0.5">
                {product.colors.length} {product.colors.length === 1 ? 'color' : 'colors'}
              </span>
            </div>

            <div className="flex items-center gap-1 font-mono text-[10px]">
              {product.sizes.slice(0, 5).map((sz) => {
                const qty = getProductSizeStock(product, sz);
                return (
                  <span
                    key={sz}
                    title={`${sz}: ${qty} in stock`}
                    className={`px-1.5 py-0.5 rounded border ${
                      qty > 0
                        ? 'border-slate-200 text-[#0B1B3B] bg-[#F6F8FC]'
                        : 'border-slate-100 text-slate-400 line-through bg-slate-50'
                    }`}
                  >
                    {sz}
                  </span>
                );
              })}
              {product.sizes.length > 5 && (
                <span className="text-[10px] text-slate-400 font-mono">+{product.sizes.length - 5}</span>
              )}
            </div>
          </div>
        </div>

        {/* Price & Stock info */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <span className="text-base font-extrabold text-[#0B1B3B] font-mono tabular-nums">
              ${product.price}
            </span>
            {product.compareAtPrice && (
              <span className="text-xs text-slate-400 line-through font-mono tabular-nums">
                ${product.compareAtPrice}
              </span>
            )}
          </div>

          <span
            className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums font-semibold ${
              isOut
                ? 'text-[#D62328]'
                : isLow
                ? 'text-amber-600'
                : 'text-emerald-700'
            }`}
          >
            {isOut ? (
              <>
                <XCircle className="w-3.5 h-3.5" />
                <span>Out of Stock</span>
              </>
            ) : isLow ? (
              <>
                <AlertCircle className="w-3.5 h-3.5" />
                <span>{totalStock} Left</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{totalStock} in stock</span>
              </>
            )}
          </span>
        </div>
      </div>
    </div>
  );
};
