import React, { useState, useEffect } from 'react';
import { Product } from '../types/store';
import {
  evaluateProductStockHealth,
  getProductSizeStock,
  getSizingTypePreset,
  inferSizingTypeFromProduct,
} from '../utils/inventory';
import { X, Check, Ruler, Truck, AlertCircle, CheckCircle2, XCircle } from 'lucide-react';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product, size: string, color: string, quantity: number) => void;
  onOpenFitGuide: () => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  onClose,
  onAddToCart,
  onOpenFitGuide,
}) => {
  const [selectedSize, setSelectedSize] = useState<string>('M');
  const [selectedColor, setSelectedColor] = useState<string>('Pitch Carbon');
  const [quantity, setQuantity] = useState<number>(1);
  const [activeImageTab, setActiveImageTab] = useState<'main' | 'fabric'>('main');
  const [addedNotice, setAddedNotice] = useState(false);

  useEffect(() => {
    if (!product) return;
    const firstAvailableSize =
      product.sizes.find((sz) => getProductSizeStock(product, sz) > 0) ||
      product.sizes[0] ||
      'M';
    setSelectedSize(firstAvailableSize);
    setSelectedColor(product.colors[0]?.name || 'Pitch Carbon');
    setQuantity(1);
    setActiveImageTab('main');
    setAddedNotice(false);
  }, [product?.id]);

  if (!product) return null;

  const { totalStock, floor } = evaluateProductStockHealth(product);
  const selectedSizeStock = getProductSizeStock(product, selectedSize);
  const isSizeOut = selectedSizeStock <= 0;
  const isSizeLow =
    selectedSizeStock > 0 &&
    selectedSizeStock <= Math.max(2, Math.floor(floor / Math.max(1, product.sizes.length)));

  const handleSizeSelect = (sz: string) => {
    setSelectedSize(sz);
    const szStock = getProductSizeStock(product, sz);
    if (szStock > 0 && quantity > szStock) {
      setQuantity(szStock);
    } else if (szStock > 0 && quantity < 1) {
      setQuantity(1);
    }
  };

  const handleAdd = () => {
    if (isSizeOut) return;
    const safeQty = Math.max(1, Math.min(selectedSizeStock, quantity));
    onAddToCart(product, selectedSize, selectedColor, safeQty);
    setAddedNotice(true);
    setTimeout(() => setAddedNotice(false), 2000);
  };

  const currentDisplayImage =
    activeImageTab === 'fabric' && product.detailImage
      ? product.detailImage
      : product.image;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0B1B3B]/65 backdrop-blur-sm flex items-center justify-center p-4 md:p-6">
      <div
        className="relative bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col md:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Product View"
          className="absolute top-4 right-4 z-20 p-2 bg-[#F6F8FC] hover:bg-[#0B1B3B] text-[#0B1B3B] hover:text-white rounded-lg border border-slate-200 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Left Column: Gallery / High-Res View with Fabric Switcher */}
        <div className="md:w-1/2 bg-[#F6F8FC] p-6 flex flex-col justify-between border-b md:border-b-0 md:border-r border-slate-200">
          <div className="relative aspect-square w-full overflow-hidden bg-white border border-slate-200 rounded-xl">
            <img
              src={currentDisplayImage}
              alt={product.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center transition-all duration-300"
            />
            {activeImageTab === 'fabric' && (
              <div className="absolute bottom-2 left-2 bg-[#0B1B3B] text-[10px] uppercase font-mono px-2.5 py-1 rounded text-white font-bold">
                Macro Weave Specimen
              </div>
            )}
          </div>

          {/* Image Switcher if macro fabric image exists */}
          {product.detailImage && (
            <div className="flex gap-2 mt-4">
              <button
                type="button"
                onClick={() => setActiveImageTab('main')}
                className={`flex-1 py-2 px-3 text-xs uppercase font-bold rounded-lg border text-center transition-colors cursor-pointer ${
                  activeImageTab === 'main'
                    ? 'border-[#0B1B3B] text-white bg-[#0B1B3B]'
                    : 'border-slate-200 bg-white text-slate-600 hover:text-[#0B1B3B]'
                }`}
              >
                Silhouette
              </button>
              <button
                type="button"
                onClick={() => setActiveImageTab('fabric')}
                className={`flex-1 py-2 px-3 text-xs uppercase font-bold rounded-lg border text-center transition-colors cursor-pointer ${
                  activeImageTab === 'fabric'
                    ? 'border-[#D62328] text-white bg-[#D62328]'
                    : 'border-slate-200 bg-white text-slate-600 hover:text-[#0B1B3B]'
                }`}
              >
                Macro Fabric Detail
              </button>
            </div>
          )}

          {/* Product Overview Details */}
          <div className="mt-6 pt-4 border-t border-slate-200 space-y-2 text-xs text-slate-600">
            <div className="flex justify-between gap-3">
              <span>Category:</span>
              <span className="text-[#0B1B3B] font-semibold text-right">{product.category}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span>Material:</span>
              <span className="text-[#0B1B3B] font-semibold text-right">{product.fabricSpecs.composition}</span>
            </div>
            <div className="flex justify-between font-mono gap-3">
              <span>SKU:</span>
              <span className="text-[#0B1B3B] font-semibold">{product.skuCode}</span>
            </div>
          </div>
        </div>

        {/* Right Column: Contiguous Purchase Module */}
        <div className="md:w-1/2 p-6 md:p-8 flex flex-col justify-between">
          <div>
            {/* Unboxed category line */}
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-slate-500 font-semibold mb-1.5">
              <span className="text-[#D62328] font-bold">{product.category}</span>
            </div>

            <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight text-[#0B1B3B] uppercase">
              {product.title}
            </h2>

            {/* Price Line & Global Availability */}
            <div className="flex flex-wrap items-center justify-between gap-2 mt-2 mb-4">
              <div className="flex items-baseline gap-3">
                <span className="text-2xl font-extrabold font-mono text-[#0B1B3B] tabular-nums">
                  ${product.price}
                </span>
                {product.compareAtPrice && (
                  <span className="text-sm font-mono text-slate-400 line-through tabular-nums">
                    ${product.compareAtPrice}
                  </span>
                )}
                <span className="text-xs text-slate-500 font-mono">
                  USD
                </span>
              </div>

              {/* Overall Live Stock Status */}
              <div
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-bold uppercase border flex items-center gap-1.5 ${
                  totalStock <= 0
                    ? 'bg-red-50 text-[#D62328] border-red-200'
                    : totalStock <= floor
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {totalStock <= 0 ? (
                  <>
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Out of Stock</span>
                  </>
                ) : totalStock <= floor ? (
                  <>
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Low Stock · {totalStock} Total</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>In Stock · {totalStock} Available</span>
                  </>
                )}
              </div>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed mb-5">
              {product.description}
            </p>

            {/* Colorway Selection */}
            <div className="mb-5">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="text-slate-500 uppercase font-semibold">Color Variant:</span>
                <span className="text-[#0B1B3B] font-bold">{selectedColor}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.colors.map((color) => {
                  const isSelected = selectedColor === color.name;
                  return (
                    <button
                      key={color.name}
                      type="button"
                      onClick={() => setSelectedColor(color.name)}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                        isSelected
                          ? 'border-[#0B1B3B] text-white bg-[#0B1B3B]'
                          : 'border-slate-200 text-slate-700 bg-[#F6F8FC] hover:border-[#0B1B3B]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-slate-300"
                        style={{ backgroundColor: color.hex }}
                      />
                      <span>{color.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Size Selector with Per-Size Availability */}
            <div className="mb-5">
              <div className="flex items-center justify-between text-xs mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 uppercase font-semibold">
                    Size (Live Stock):
                  </span>
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#F6F8FC] border border-slate-200 text-[#0B1B3B] font-semibold">
                    {getSizingTypePreset(inferSizingTypeFromProduct(product)).shortLabel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenFitGuide}
                  className="text-[#D62328] hover:underline flex items-center gap-1 font-semibold cursor-pointer"
                >
                  <Ruler className="w-3 h-3" />
                  <span>Size &amp; Fit Guide</span>
                </button>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {product.sizes.map((size) => {
                  const isSelected = selectedSize === size;
                  const sizeStock = getProductSizeStock(product, size);
                  const sizeOut = sizeStock <= 0;

                  return (
                    <button
                      key={size}
                      type="button"
                      disabled={sizeOut}
                      onClick={() => handleSizeSelect(size)}
                      className={`py-2 px-1 rounded-lg flex flex-col items-center justify-center font-mono transition-all ${
                        sizeOut
                          ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                          : isSelected
                          ? 'bg-[#0B1B3B] text-white border-2 border-[#D62328] cursor-pointer'
                          : 'bg-[#F6F8FC] text-[#0B1B3B] border border-slate-200 hover:border-[#0B1B3B] cursor-pointer'
                      }`}
                    >
                      <span className={`text-xs font-bold uppercase ${sizeOut ? 'line-through' : ''}`}>
                        {size}
                      </span>
                      <span
                        className={`text-[10px] tabular-nums mt-0.5 ${
                          sizeOut
                            ? 'text-red-400'
                            : isSelected
                            ? 'text-[#FF6B6E] font-bold'
                            : sizeStock <= 3
                            ? 'text-amber-600'
                            : 'text-slate-500'
                        }`}
                      >
                        {sizeOut ? 'Out' : `${sizeStock} avail`}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Selected size stock confirmation */}
              <div className="mt-2 text-[11px] font-mono">
                {isSizeOut ? (
                  <span className="text-[#D62328] flex items-center gap-1">
                    <XCircle className="w-3.5 h-3.5" />
                    Size {selectedSize} is currently out of stock. Select another available size.
                  </span>
                ) : isSizeLow ? (
                  <span className="text-amber-700 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Low stock in Size {selectedSize} — only {selectedSizeStock} units remaining.
                  </span>
                ) : (
                  <span className="text-emerald-700 flex items-center gap-1 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Size {selectedSize} in stock ({selectedSizeStock} units ready for dispatch).
                  </span>
                )}
              </div>
            </div>

            {/* Fit Notes */}
            <div className="p-3 bg-[#F6F8FC] border border-slate-200 rounded-xl mb-5 text-xs text-slate-600">
              <span className="font-bold text-[#0B1B3B] block mb-0.5">Fit &amp; Sizing Notes:</span>
              <p>{product.athleteFitNotes}</p>
            </div>
          </div>

          {/* Action Module: Quantity & Add to Cart */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center gap-3">
              {/* Quantity Stepper */}
              <div className="flex items-center border border-slate-200 bg-[#F6F8FC] rounded-lg">
                <button
                  type="button"
                  disabled={isSizeOut || quantity <= 1}
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="px-3 py-2 text-[#0B1B3B] font-mono text-sm disabled:opacity-30 cursor-pointer"
                >
                  -
                </button>
                <span className="px-3 py-2 text-xs font-mono text-[#0B1B3B] font-bold tabular-nums">
                  {isSizeOut ? 0 : quantity}
                </span>
                <button
                  type="button"
                  disabled={isSizeOut || quantity >= selectedSizeStock}
                  onClick={() => setQuantity(Math.min(selectedSizeStock, quantity + 1))}
                  className="px-3 py-2 text-[#0B1B3B] font-mono text-sm disabled:opacity-30 cursor-pointer"
                >
                  +
                </button>
              </div>

              {/* Primary Buy Button */}
              <button
                type="button"
                disabled={isSizeOut}
                onClick={handleAdd}
                className={`flex-1 py-3 px-6 rounded-lg font-bold uppercase tracking-wider text-xs transition-all flex items-center justify-center gap-2 ${
                  isSizeOut
                    ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    : 'bg-[#D62328] hover:bg-[#B31B20] active:scale-[0.99] text-white cursor-pointer'
                }`}
              >
                {isSizeOut ? (
                  <span>Size {selectedSize} Out of Stock</span>
                ) : addedNotice ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Added to Bag</span>
                  </>
                ) : (
                  <span>
                    Add Size {selectedSize} · ${(product.price * quantity).toFixed(0)}
                  </span>
                )}
              </button>
            </div>

            {/* Express dispatch & guarantee footnote */}
            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 font-mono">
              <span className="flex items-center gap-1">
                <Truck className="w-3.5 h-3.5 text-[#0B1B3B]" />
                <span>Express priority dispatch available</span>
              </span>
              <span className="tabular-nums">
                {selectedSize}: {selectedSizeStock} avail · Total: {totalStock}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
