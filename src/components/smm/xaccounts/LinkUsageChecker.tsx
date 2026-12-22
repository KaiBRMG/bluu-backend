'use client';

import { useState } from 'react';
import { SearchIcon } from 'lucide-react';
import { Button, Card, InputGroup, TextField, toast } from '@heroui/react';
import {
  ViralLinkReportCard, ViralLinkReportSkeleton, hasViralReport, viralLinkVerdict,
} from '@/components/smm/shared/ViralLinkReport';
import { useSmmBonus, type EligibilityResult } from '@/hooks/useSmmBonus';

/**
 * Look up a link's usage without scheduling anything — the same check
 * {@link ViralCopyDialog} runs at upload time, offered on its own so an SMM can
 * find out whether a post is worth copying *before* they copy it.
 *
 * It is deliberately the same call (`checkEligibility` →
 * `GET /api/smm/bonus/eligibility`), the same verdict (`viralLinkVerdict`) and
 * the same report ({@link ViralLinkReportCard}) — a second implementation would
 * eventually disagree with the one that gates the schedule, which is the worst
 * possible outcome for a tool whose whole job is to predict that gate.
 *
 * Nothing is written and nothing is decided here: this surface has no "Next",
 * so a pass or a fail is information only.
 */
export function LinkUsageChecker() {
  const { checkEligibility } = useSmmBonus();

  const [link, setLink] = useState('');
  const [checking, setChecking] = useState(false);
  /** The link the shown result belongs to — not the input, which keeps typing. */
  const [checkedLink, setCheckedLink] = useState('');
  const [eligibility, setEligibility] = useState<EligibilityResult | null>(null);

  const runCheck = async () => {
    const trimmed = link.trim();
    if (!trimmed || checking) return;
    setChecking(true);
    try {
      const result = await checkEligibility(trimmed);
      setEligibility(result);
      setCheckedLink(trimmed);
    } catch (err) {
      // Clear the old result rather than leaving it under a new link — a stale
      // verdict read as this link's is exactly the mistake this tool prevents.
      setEligibility(null);
      toast.danger(err instanceof Error ? err.message : 'Failed to check this link');
    } finally {
      setChecking(false);
    }
  };

  const verdict = eligibility ? viralLinkVerdict(eligibility) : null;

  return (
    <Card>
      <Card.Header>
        <Card.Title>Check Link Usage</Card.Title>
        <Card.Description>
          Check the usage of a link from a Viral Account to determine if it is eligible for reposting.
        </Card.Description>
      </Card.Header>
      <Card.Content className="flex flex-col gap-4">
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => { e.preventDefault(); runCheck(); }}
        >
          <TextField aria-label="Post link to check" variant="secondary" className="min-w-0 flex-1" value={link} onChange={setLink}>
            <InputGroup>
              <InputGroup.Prefix><SearchIcon className="size-4 text-muted" aria-hidden /></InputGroup.Prefix>
              <InputGroup.Input placeholder="https://x.com/user/status/1950957999700258876" />
            </InputGroup>
          </TextField>
          <Button type="submit" isPending={checking} isDisabled={!link.trim()} className="sm:w-28">Check</Button>
        </form>

        {checking && <ViralLinkReportSkeleton />}

        {!checking && hasViralReport(eligibility) && verdict && (
          <div className="space-y-3">
            <div className="space-y-0.5">
              <p className={`flex items-center gap-1.5 text-sm font-semibold ${verdict.ink}`}>
                <verdict.Icon className="size-4 shrink-0" aria-hidden />
                {verdict.title}
              </p>
              <p className="text-xs text-muted">
                {!verdict.accountFound
                  ? `${eligibility.handle ? `@${eligibility.handle}` : 'That link'} isn’t in the account database, so nothing can be recorded as copied from it. Ask an admin to add the page if it should be there.`
                  : !verdict.isViralAccount
                    ? 'This account is not listed on Viral Accounts, so its posts may not be copied. If you think this is a mistake, contact your team leader.'
                    : eligibility.eligible
                      ? 'This post can be reposted. Your bonus for a copy of it will be halved.'
                      : 'This post was used within the last two weeks, so it cannot be copied yet — the badge below shows when it frees up.'}
              </p>
            </div>
            <ViralLinkReportCard eligibility={eligibility} link={checkedLink} />
          </div>
        )}
      </Card.Content>
    </Card>
  );
}
