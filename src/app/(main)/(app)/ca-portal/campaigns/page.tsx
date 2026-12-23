'use client';

import { useEffect, useMemo, useState } from 'react';
import { CircleCheck, Plus } from 'lucide-react';
import { Button, Card, Chip, Skeleton } from '@heroui/react';
import { useAuth } from '@/components/AuthProvider';
import { EntriesByCreator } from '@/components/campaign/EntriesByCreator';
import { sumUnpaid, typeLabel, unpaidOf } from '@/components/campaign/entryModel';
import { NewEntryDialog } from '@/components/campaign/NewEntryDialog';
import { useEntryActions } from '@/components/campaign/useEntryActions';
import { PageActions } from '@/components/frame/PageTitleContext';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useMyCampaigns } from '@/hooks/useCampaignEntries';
import { useCreators } from '@/hooks/useCreators';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { CAMPAIGN_TYPES, formatAmount } from '@/lib/campaignTracking';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';
import { formatStamp } from '@/lib/utils/dayFormat';
import { CreatorCampaigns, type CampaignFilters } from './components/CreatorCampaigns';

/**
 * CA Portal → Campaigns, an Index (REDESIGN.md §4.4): what the viewer's own
 * fans still owe, across every creator, then one creator's full list.
 */
export default function CampaignsPage() {
  const { user } = useAuth();
  // useCreators, not useContentCreators: AI creators run campaigns too.
  const creators = useCreators();
  const mine = useMyCampaigns(user?.uid ?? null);
  const { timezone } = useViewerTimezone();
  const { act, dialogs, people, personOf, create } = useEntryActions(creators);
  const [adding, setAdding] = useState(false);
  const [filters, setFilters] = useState<CampaignFilters>(() => {
    const params = readUrlParams();
    return { creator: params.get('creator'), types: params.getAll('type'), q: params.get('q') ?? '', archived: params.get('archived') === '1' };
  });

  useEffect(() => {
    const params = new URLSearchParams();
    if (filters.creator) params.set('creator', filters.creator);
    filters.types.forEach(type => params.append('type', type));
    if (filters.q) params.set('q', filters.q);
    if (filters.archived) params.set('archived', '1');
    writeUrlParams(params);
  }, [filters]);

  // Campaigns of archived creators are left out. An empty creator list means
  // it is still loading, not that nobody is active.
  const unpaid = useMemo(() => {
    if (!mine.rows || (mine.rows.length > 0 && creators.length === 0)) return null;
    const active = new Set(creators.map(c => c.creatorID));
    return mine.rows.filter(e => active.has(e.creatorID) && unpaidOf(e) > 0);
  }, [mine.rows, creators]);

  let body;
  if (mine.failed) body = <LoadError message="Your campaigns could not be read." onRetry={mine.retry} />;
  else if (unpaid === null) body = <Skeleton className="h-48 w-full rounded-3xl" aria-label="Loading your campaigns" />;
  else if (unpaid.length === 0) body = <Card><PageEmptyState icon={CircleCheck} title="Nothing unpaid" description="None of your fans owe anything on a campaign." /></Card>;
  else {
    body = (
      <EntriesByCreator
        entries={unpaid} creators={creators} onOpen={entry => act('open', entry)}
        detailOf={entry => `${typeLabel(entry.type)} · ${formatStamp(entry.createdTime, timezone)}`}
      />
    );
  }

  return (
    <>
      <PageActions>
        <Button size="sm" className="ml-auto" onPress={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden /> New campaign
        </Button>
      </PageActions>

      <div className="flex flex-col gap-8">
        <section aria-labelledby="unpaid" className="flex flex-col gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 id="unpaid" className="text-base font-medium">Your unpaid campaigns</h2>
              {unpaid && unpaid.length > 0 && <Chip size="sm" variant="soft" color="danger" className="tabular-nums">{formatAmount(sumUnpaid(unpaid))}</Chip>}
            </div>
            {unpaid && unpaid.length > 0 && (
              <p className="mt-1 max-w-prose text-sm text-muted">
                Follow up until it is paid. Archive it if the fan cannot go on, or transfer it if you no longer work with the creator.
              </p>
            )}
          </div>
          {body}
        </section>
        <CreatorCampaigns
          creators={creators} filters={filters} onFiltersChange={changes => setFilters(prev => ({ ...prev, ...changes }))}
          people={people} personOf={personOf} onAction={act}
        />
      </div>

      {dialogs}
      {adding && (
        <NewEntryDialog title="New campaign" types={CAMPAIGN_TYPES} creators={creators} creatorId={filters.creator} onCreate={create} onClose={() => setAdding(false)} />
      )}
    </>
  );
}
