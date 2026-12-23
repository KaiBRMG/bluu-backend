import type { Facet } from '@/components/filters/FacetMenu';
import type { CampaignEntry } from '@/lib/campaignTracking';

const DAY_MS = 86_400_000;

/** Whole days since it was requested. */
export function ageInDays(entry: CampaignEntry, now: number): number {
  const made = Date.parse(entry.createdTime);
  return Number.isNaN(made) ? 0 : Math.max(0, Math.floor((now - made) / DAY_MS));
}

/** How long open requests have been open, in the four bands the page reports. */
export function ageBands(entries: CampaignEntry[], now: number) {
  const bands = { day: 0, week: 0, month: 0, older: 0 };
  for (const entry of entries) {
    const days = ageInDays(entry, now);
    bands[days < 1 ? 'day' : days < 7 ? 'week' : days < 30 ? 'month' : 'older'] += 1;
  }
  return bands;
}

export function creatorFacets(entries: CampaignEntry[], nameOf: (creatorId: string) => string): Facet[] {
  return [...Map.groupBy(entries, e => e.creatorID)]
    .map(([value, own]) => ({ value, label: nameOf(value), count: own.length }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** No choice means everyone. */
export const inCreators = (entries: CampaignEntry[], creators: string[]) =>
  (creators.length ? entries.filter(e => creators.includes(e.creatorID)) : entries);
