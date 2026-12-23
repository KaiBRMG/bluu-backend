'use client';

import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Modal } from '@heroui/react';
import type { CategoryDef } from '@/lib/growth/category';
import type { GrowthPlatform } from '@/lib/growth/platform';
import type { CreateCategoryPayload } from '@/hooks/useGrowthTracking';
import { GrowthCategoriesContext } from './categoryContext';
import { CreateCategoryStep } from './CreateCategoryStep';

/** The registry, and the one "New category" dialog every picker shares. */
export function GrowthCategoriesProvider({ categories, createCategory, children }: {
  categories: readonly CategoryDef[];
  createCategory: (payload: CreateCategoryPayload) => Promise<CategoryDef>;
  children: ReactNode;
}) {
  const [request, setRequest] = useState<{
    platform: GrowthPlatform;
    onCreated: (category: CategoryDef) => void;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const requestCreate = useCallback(
    (platform: GrowthPlatform, onCreated: (category: CategoryDef) => void) => {
      setRequest({ platform, onCreated });
    },
    [],
  );
  const value = useMemo(
    () => ({ categories, createCategory, requestCreate }),
    [categories, createCategory, requestCreate],
  );
  const close = () => setRequest(null);

  return (
    <GrowthCategoriesContext.Provider value={value}>
      {children}
      <Modal.Backdrop
        isOpen={request !== null}
        onOpenChange={(open) => { if (!open && !saving) close(); }}
        isDismissable={!saving}
        isKeyboardDismissDisabled={saving}
      >
        <Modal.Container scroll="inside">
          <Modal.Dialog>
            {request && (
              <CreateCategoryStep
                platform={request.platform}
                cancelLabel="Cancel"
                onCancel={close}
                onSavingChange={setSaving}
                onCreated={(category) => {
                  close();
                  request.onCreated(category);
                }}
              />
            )}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </GrowthCategoriesContext.Provider>
  );
}
