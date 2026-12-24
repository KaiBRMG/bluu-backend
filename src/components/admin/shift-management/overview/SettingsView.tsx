'use client';

import { memo, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Trash2 } from 'lucide-react';
import { Button, Skeleton } from '@heroui/react';
import { PersonPicker } from '@/components/people/PersonPicker';
import { FormSection, FormSkeleton } from '@/components/settings/FormSection';
import { useBasicUsers } from '@/hooks/useBasicUsers';

const OrganizationSettings = dynamic(() => import('../OrganizationSettings'), { loading: () => <FormSkeleton /> });
const AdminLeave = dynamic(() => import('../AdminLeave'), { loading: () => <Skeleton className="h-64 w-full rounded-xl" /> });
const BatchDeleteDialog = dynamic(() => import('../BatchDeleteDialog').then(m => m.BatchDeleteDialog));

/**
 * The policy and the operations that act on everyone at once. Anything about
 * one person lives in their panel instead; this view is for the whole roster.
 */
export default memo(function SettingsView({ onOpenScreenshots }: { onOpenScreenshots: (uid: string) => void }) {
  const [batchOpen, setBatchOpen] = useState(false);
  const { users } = useBasicUsers();

  // Archived people included on purpose: their screenshots are still in storage
  // and must stay viewable and deletable (user-management.md — intentional
  // exceptions). This is the one picker on the page that keeps them.
  const everyone = useMemo(
    () => users
      .map(u => ({
        uid: u.uid,
        displayName: u.displayName || 'User',
        workEmail: u.workEmail,
        photoURL: u.photoURL,
        detail: u.isArchived ? 'Archived' : undefined,
      }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' })),
    [users],
  );

  return (
    <div>
      <OrganizationSettings />
      <AdminLeave />
      <FormSection
        title="Screenshot storage"
        description="Delete screenshots for several people over a date range, or open anyone's screenshots, including people who have been archived."
      >
        <PersonPicker
          selectionMode="single"
          label="Open a person's screenshots"
          people={everyone}
          placeholder="Open a person's screenshots"
          value={null}
          onChange={uid => { if (uid) onOpenScreenshots(uid); }}
        />
        <Button variant="danger-soft" className="self-start" onPress={() => setBatchOpen(true)}>
          <Trash2 className="size-4" /> Delete screenshots in bulk…
        </Button>
      </FormSection>
      <BatchDeleteDialog open={batchOpen} onClose={() => setBatchOpen(false)} />
    </div>
  );
});
