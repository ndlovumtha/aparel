import React, { useState } from 'react';
import { X, Ruler } from 'lucide-react';

interface AthleteFitGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AthleteFitGuideModal: React.FC<AthleteFitGuideModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [heightCm, setHeightCm] = useState<number>(175);
  const [weightKg, setWeightKg] = useState<number>(74);
  const [fitPreference, setFitPreference] = useState<'fitted' | 'regular'>('regular');

  if (!isOpen) return null;

  const calculateSize = (): { size: string; notes: string; profile: string } => {
    let base = 'M';
    if (heightCm < 168 || weightKg < 62) base = 'XS';
    else if (heightCm < 174 || weightKg < 70) base = 'S';
    else if (heightCm < 182 && weightKg < 80) base = 'M';
    else if (heightCm < 189 || weightKg < 90) base = 'L';
    else if (heightCm < 196 || weightKg < 100) base = 'XL';
    else base = 'XXL';

    if (fitPreference === 'regular' && base !== 'XXL') {
      const sizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
      const idx = sizes.indexOf(base);
      base = sizes[Math.min(sizes.length - 1, idx + 1)];
    }

    return {
      size: base,
      notes:
        fitPreference === 'fitted'
          ? 'Closer tailored cut for a clean, streamlined silhouette.'
          : 'Comfortable everyday cut suitable for layering, uniforms, and relaxed wear.',
      profile: fitPreference === 'fitted' ? 'Tailored Fitted' : 'Classic Regular',
    };
  };

  const recommendation = calculateSize();

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0B1B3B]/70 backdrop-blur-md flex items-center justify-center p-4 md:p-6">
      <div
        className="relative bg-white border border-slate-200 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#0B1B3B] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Ruler className="w-4 h-4 text-[#FF6B6E]" />
            <h3 className="text-base font-bold uppercase tracking-tight">
              Offside Apparell Size &amp; Fit Guide
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close fit guide"
            className="p-1 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 md:p-8 space-y-8 overflow-y-auto max-h-[75vh]">
          {/* Interactive Size Estimator */}
          <div className="p-5 bg-[#F6F8FC] border border-slate-200 rounded-xl">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B1B3B] mb-4">
              Size Estimator
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 text-xs">
              <div>
                <label className="block text-slate-600 uppercase font-semibold mb-1 font-mono">
                  Height: {heightCm} cm
                </label>
                <input
                  type="range"
                  min="155"
                  max="205"
                  value={heightCm}
                  onChange={(e) => setHeightCm(Number(e.target.value))}
                  className="w-full accent-[#D62328] cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-slate-600 uppercase font-semibold mb-1 font-mono">
                  Weight: {weightKg} kg
                </label>
                <input
                  type="range"
                  min="50"
                  max="125"
                  value={weightKg}
                  onChange={(e) => setWeightKg(Number(e.target.value))}
                  className="w-full accent-[#D62328] cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-slate-600 uppercase font-semibold mb-1 font-mono">
                  Fit Preference:
                </label>
                <div className="grid grid-cols-2 gap-1 border border-slate-200 rounded-lg p-0.5 bg-white">
                  <button
                    type="button"
                    onClick={() => setFitPreference('fitted')}
                    className={`py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wider cursor-pointer ${
                      fitPreference === 'fitted'
                        ? 'bg-[#0B1B3B] text-white'
                        : 'text-slate-500 hover:text-[#0B1B3B]'
                    }`}
                  >
                    Fitted
                  </button>
                  <button
                    type="button"
                    onClick={() => setFitPreference('regular')}
                    className={`py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wider cursor-pointer ${
                      fitPreference === 'regular'
                        ? 'bg-[#0B1B3B] text-white'
                        : 'text-slate-500 hover:text-[#0B1B3B]'
                    }`}
                  >
                    Regular
                  </button>
                </div>
              </div>
            </div>

            {/* Recommendation Result Callout */}
            <div className="mt-6 pt-5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-[11px] text-slate-500 uppercase font-mono block">
                  Recommended Offside Apparell Size:
                </span>
                <span className="text-3xl font-extrabold font-mono text-[#D62328]">
                  Size {recommendation.size}
                </span>
                <span className="text-xs text-slate-600 block mt-0.5">
                  Fit Profile: <span className="font-mono font-bold text-[#0B1B3B]">{recommendation.profile}</span>
                </span>
              </div>

              <div className="max-w-xs text-xs text-slate-600 bg-white p-3 border border-slate-200 rounded-lg">
                <p>{recommendation.notes}</p>
              </div>
            </div>
          </div>

          {/* Reference Table */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B1B3B] mb-3">
              Standard Apparel Measurement Chart
            </h4>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left font-mono">
                <thead className="bg-[#0B1B3B] text-white uppercase text-[10px]">
                  <tr>
                    <th className="p-2.5">Size</th>
                    <th className="p-2.5">Chest (cm)</th>
                    <th className="p-2.5">Waist (cm)</th>
                    <th className="p-2.5">Hips (cm)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-700">
                  <tr className={recommendation.size === 'XS' ? 'bg-red-50 text-[#D62328] font-bold' : ''}>
                    <td className="p-2.5 font-bold">XS</td>
                    <td className="p-2.5 tabular-nums">84 - 89</td>
                    <td className="p-2.5 tabular-nums">68 - 73</td>
                    <td className="p-2.5 tabular-nums">84 - 88</td>
                  </tr>
                  <tr className={recommendation.size === 'S' ? 'bg-red-50 text-[#D62328] font-bold' : ''}>
                    <td className="p-2.5 font-bold">S</td>
                    <td className="p-2.5 tabular-nums">90 - 95</td>
                    <td className="p-2.5 tabular-nums">74 - 79</td>
                    <td className="p-2.5 tabular-nums">89 - 94</td>
                  </tr>
                  <tr className={recommendation.size === 'M' ? 'bg-red-50 text-[#D62328] font-bold' : ''}>
                    <td className="p-2.5 font-bold">M</td>
                    <td className="p-2.5 tabular-nums">96 - 102</td>
                    <td className="p-2.5 tabular-nums">80 - 85</td>
                    <td className="p-2.5 tabular-nums">95 - 100</td>
                  </tr>
                  <tr className={recommendation.size === 'L' ? 'bg-red-50 text-[#D62328] font-bold' : ''}>
                    <td className="p-2.5 font-bold">L</td>
                    <td className="p-2.5 tabular-nums">103 - 110</td>
                    <td className="p-2.5 tabular-nums">86 - 92</td>
                    <td className="p-2.5 tabular-nums">101 - 107</td>
                  </tr>
                  <tr className={recommendation.size === 'XL' ? 'bg-red-50 text-[#D62328] font-bold' : ''}>
                    <td className="p-2.5 font-bold">XL</td>
                    <td className="p-2.5 tabular-nums">111 - 118</td>
                    <td className="p-2.5 tabular-nums">93 - 99</td>
                    <td className="p-2.5 tabular-nums">108 - 114</td>
                  </tr>
                  <tr className={recommendation.size === 'XXL' ? 'bg-red-50 text-[#D62328] font-bold' : ''}>
                    <td className="p-2.5 font-bold">XXL</td>
                    <td className="p-2.5 tabular-nums">119 - 128</td>
                    <td className="p-2.5 tabular-nums">100 - 108</td>
                    <td className="p-2.5 tabular-nums">115 - 122</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-[#F6F8FC] border-t border-slate-200 flex items-center justify-between">
          <span className="text-xs text-slate-500 font-mono">
            Complimentary size exchanges on unworn items (Footwear US 1–13)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-[#0B1B3B] hover:bg-[#D62328] text-white font-bold uppercase text-xs rounded-lg transition-colors cursor-pointer"
          >
            Apply to Selection
          </button>
        </div>
      </div>
    </div>
  );
};
