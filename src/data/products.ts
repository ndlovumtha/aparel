import type { Product } from '../types/store.ts';

// IDs of legacy demo/sample items removed so only live WooCommerce and admin-created products render.
export const LEGACY_SAMPLE_PRODUCT_IDS: readonly string[] = [
  'offside-top-01',
  'offside-outer-01',
  'offside-bottom-01',
  'offside-bottom-02',
  'offside-top-02',
  'offside-bottom-03',
];

export const INITIAL_PRODUCTS: Product[] = [];
