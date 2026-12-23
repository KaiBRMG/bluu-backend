'use client';

import { createContext, useContext } from 'react';
import type { CategoryDef } from '@/lib/growth/category';
import type { GrowthPlatform } from '@/lib/growth/platform';
import type { CreateCategoryPayload } from '@/hooks/useGrowthTracking';

/**
 * The category registry for every dot and picker under the Growth Tracking page,
 * provided by `GrowthCategoriesProvider`. It has **no default**: a component
 * rendered outside it would colour every created category grey without a word,
 * so it throws instead.
 */
export interface GrowthCategoriesValue {
  categories: readonly CategoryDef[];
  createCategory: (payload: CreateCategoryPayload) => Promise<CategoryDef>;
  /**
   * Open the "New category" dialog, scoped to `platform`; `onCreated` runs with
   * the new category once it exists. Not from inside another dialog: that one
   * shows `CreateCategoryStep` in place.
   */
  requestCreate: (platform: GrowthPlatform, onCreated: (category: CategoryDef) => void) => void;
}

export const GrowthCategoriesContext = createContext<GrowthCategoriesValue | null>(null);

export function useGrowthCategories(): GrowthCategoriesValue {
  const value = useContext(GrowthCategoriesContext);
  if (!value) throw new Error('useGrowthCategories must be used inside GrowthCategoriesProvider');
  return value;
}
