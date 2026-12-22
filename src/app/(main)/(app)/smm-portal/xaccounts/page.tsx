'use client';

import { useState } from 'react';
import { PlusIcon } from 'lucide-react';
import { Button } from '@heroui/react';
import { PageActions } from '@/components/frame/PageTitleContext';
import { LoadError } from '@/components/states/LoadError';
import { ViralAccountsTable } from '@/components/smm/xaccounts/ViralAccountsTable';
import { LinkUsageChecker } from '@/components/smm/xaccounts/LinkUsageChecker';
import { SubmitSuggestionDialog } from '@/components/smm/xaccounts/SubmitSuggestionDialog';
import { useSmmAccounts } from '@/hooks/useSmmAccounts';

/**
 * Viral Accounts (`smm-xaccounts`) — the accounts SMMs may copy viral posts
 * from, grouped by network, plus the page-suggestion entry point. Approving a
 * suggestion happens in Admin → Bonus Management.
 */
export default function SmmViralAccountsPage() {
  const { accounts, loading, error, refresh } = useSmmAccounts('viral');
  const [suggestOpen, setSuggestOpen] = useState(false);

  return (
    <>
      <PageActions>
        <Button size="sm" onPress={() => setSuggestOpen(true)}>
          <PlusIcon className="size-4" />
          Submit Page Suggestion
        </Button>
      </PageActions>

      <div className="flex max-w-7xl flex-col gap-4">
        <p className="text-sm text-muted">
          Accounts you may copy viral posts from. Copied posts earn half the bonus.
        </p>

        <LinkUsageChecker />

        {error
          ? <LoadError message={error} onRetry={refresh} />
          : <ViralAccountsTable accounts={accounts} loading={loading} />}
      </div>

      <SubmitSuggestionDialog
        open={suggestOpen}
        onOpenChange={setSuggestOpen}
        accounts={accounts}
      />
    </>
  );
}
