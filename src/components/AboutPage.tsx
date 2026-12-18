import React from 'react';
import { StorefrontCategory } from '../types/store';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  GraduationCap,
  HardHat,
  MessageCircle,
  Trophy,
  Users,
} from 'lucide-react';

interface AboutPageProps {
  onSelectCategory: (category: StorefrontCategory) => void;
  onBackToStore: () => void;
  onOpenWhatsAppChat: (topic: string) => void;
}

interface BrandDivision {
  number: string;
  name: string;
  category: StorefrontCategory;
  disciplinesLine: string;
  headline: string;
  paragraphs: string[];
  customers: string;
  icon: React.ComponentType<{ className?: string }>;
  accentBg: string;
}

const BRAND_DIVISIONS: BrandDivision[] = [
  {
    number: '1',
    name: 'OFFSIDE SPORTSWEAR',
    category: 'Offside Sportswear',
    disciplinesLine: 'SPORTSWEAR | TEAMWEAR | CLUB MERCHANDISE',
    headline: 'Beyond the kit. Building football identity and commercial value.',
    paragraphs: [
      'We provide customised sportswear, teamwear and supporter merchandise to clubs, schools, academies and sporting communities.',
      'Our focus extends beyond supplying kits. We help sporting organisations explore merchandise programmes, supporter engagement and new commercial opportunities.',
    ],
    customers:
      'Football clubs, academies, schools, sporting associations, teams, athletes and supporters.',
    icon: Trophy,
    accentBg: 'bg-[#0B1B3B]',
  },
  {
    number: '2',
    name: 'OFFSIDE INDUSTRIAL',
    category: 'Offside Industrial',
    disciplinesLine: 'WORKWEAR | UNIFORMS | PPE',
    headline: 'Protection, functionality and professional presentation.',
    paragraphs: [
      'We provide industrial workwear and protective clothing solutions designed for demanding workplace environments.',
      'Our offering supports organisations seeking reliable, functional and appropriately branded workforce apparel.',
    ],
    customers:
      'Mining, manufacturing, construction, agriculture, logistics, security and industrial service providers.',
    icon: HardHat,
    accentBg: 'bg-[#D62328]',
  },
  {
    number: '3',
    name: 'MAKOKOBA UNIVERSITY MERCHANDISE',
    category: 'Makokoba University',
    disciplinesLine: 'INSTITUTIONAL | CAMPUS | LIFESTYLE',
    headline: 'Wear your identity. Celebrate your belonging.',
    paragraphs: [
      'We transform institutional identity into lifestyle merchandise that connects students, alumni, staff and supporters.',
      'Our collections celebrate institutional pride through contemporary apparel and branded accessories.',
    ],
    customers:
      'Students, alumni, academic staff, student organisations, campus communities and institutional merchandise buyers.',
    icon: GraduationCap,
    accentBg: 'bg-[#0B1B3B]',
  },
  {
    number: '4',
    name: 'SABETH CORPORATE WEAR',
    category: 'Sabeth Corporate Wear',
    disciplinesLine: 'CORPORATE CLOTHING | UNIFORMS | BRANDING',
    headline: 'Professional appearance. Stronger brand identity.',
    paragraphs: [
      'We deliver corporate clothing and customised uniform solutions that help organisations maintain a consistent and professional brand image.',
    ],
    customers:
      'SMEs, corporates, financial institutions, hospitality, retail, NGOs, schools and promotional agencies.',
    icon: Briefcase,
    accentBg: 'bg-[#D62328]',
  },
];

export const AboutPage: React.FC<AboutPageProps> = ({
  onSelectCategory,
  onBackToStore,
  onOpenWhatsAppChat,
}) => {
  return (
    <div className="bg-white">
      {/* Hero / Multi-Brand Proposition Intro */}
      <section className="bg-[#0B1B3B] text-white py-14 md:py-20 px-6 border-b-4 border-[#D62328]">
        <div className="max-w-7xl mx-auto">
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-300 hover:text-white mb-6 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Storefront</span>
          </button>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-8 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-white p-1.5 flex items-center justify-center shrink-0">
                  <img
                    src="/assets/aistudio/Logo_c65ddf9c.png"
                    alt="Offside Apparell Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#FF6B6E] font-bold">
                  About Our Brand Portfolio
                </span>
              </div>

              <h1
                className="font-extrabold uppercase tracking-tight text-white"
                style={{
                  fontSize: 'clamp(2rem, 3.8vw, 3.25rem)',
                  lineHeight: 1.08,
                  textWrap: 'balance',
                }}
              >
                Four Distinct Apparel Divisions. One Quality Standard.
              </h1>

              <p className="text-base sm:text-lg text-slate-200 max-w-2xl leading-relaxed">
                Each brand will have its own identity, audience and commercial proposition.
              </p>
            </div>

            <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col items-start lg:items-end gap-3">
              <button
                type="button"
                onClick={() => onOpenWhatsAppChat('Offside Apparell Inquiry')}
                className="px-5 py-3 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer shadow-lg"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp Live Chat</span>
              </button>
              <span className="text-[11px] font-mono text-slate-300">
                Direct bespoke, club, uniform &amp; bulk order support
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Four Brand Identity Sections */}
      <section className="py-14 md:py-20 px-6 bg-[#F6F8FC] border-b border-slate-200">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
            {BRAND_DIVISIONS.map((brand) => {
              const Icon = brand.icon;
              return (
                <article
                  key={brand.name}
                  className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between shadow-[0_8px_28px_rgba(11,27,59,0.05)]"
                >
                  <div>
                    {/* Brand Number & Header */}
                    <div className="flex items-start justify-between gap-4 mb-5">
                      <div>
                        <span className="text-xs font-mono font-bold text-[#D62328] uppercase tracking-wider block mb-1">
                          {brand.disciplinesLine}
                        </span>
                        <h2 className="text-xl sm:text-2xl font-extrabold text-[#0B1B3B] uppercase tracking-tight">
                          {brand.number}. {brand.name}
                        </h2>
                      </div>
                      <div
                        className={`w-11 h-11 rounded-xl ${brand.accentBg} text-white flex items-center justify-center shrink-0`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                    </div>

                    {/* Commercial Proposition */}
                    <p className="text-base font-bold text-[#0B1B3B] mb-4 leading-snug">
                      {brand.headline}
                    </p>

                    {/* Body Copy */}
                    <div className="space-y-3 text-sm text-slate-600 leading-relaxed mb-6">
                      {brand.paragraphs.map((paragraph, idx) => (
                        <p key={idx}>{paragraph}</p>
                      ))}
                    </div>

                    {/* Target Customers */}
                    <div className="p-4 bg-[#F6F8FC] border border-slate-200 rounded-xl mb-6">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0B1B3B] mb-1.5">
                        <Users className="w-3.5 h-3.5 text-[#D62328]" />
                        <span>Customers</span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        {brand.customers}
                      </p>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectCategory(brand.category)}
                      className="px-4 py-2.5 bg-[#0B1B3B] hover:bg-[#D62328] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
                    >
                      <span>Shop {brand.category}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenWhatsAppChat(brand.category)}
                      className="px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Inquire on WhatsApp</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
