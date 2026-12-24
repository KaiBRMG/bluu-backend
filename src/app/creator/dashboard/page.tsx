"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { doc, getDoc } from "firebase/firestore";
import { ChevronRight, Info, PartyPopper } from "lucide-react";
import { Button, Popover, buttonVariants, toast } from "@heroui/react";
import { db } from "@/firebase-config";
import { useCreatorAuth } from "@/components/CreatorAuthProvider";
import { PageEmptyState } from "@/components/states/PageEmptyState";
import { PlainTable } from "@/components/tables/PlainTable";
import { formatAmount } from "@/lib/campaignTracking";
import { cn } from "@/lib/utils";
import { PORTAL_H1, PortalPage } from "../components/PortalPage";
import { PortalDialog } from "../components/WorkDialog";
import { WorkSpine } from "../components/WorkSpine";
import { buildVerdict, customsByType, sumAmounts, type AgendaItem } from "../lib/agenda";
import { useCreatorWork } from "../lib/useCreatorWork";
import { TAP, TYPE_META, URGENCY } from "../theme";

function greeting(hour: number): string {
  if (hour < 5) return "Late one";
  if (hour < 12) return "Morning";
  if (hour < 18) return "Afternoon";
  return "Evening";
}

/**
 * The creator's "Today": customs and content merged into one stream, in the
 * order it comes due. The verdict first, in a sentence; then the axis; then what
 * the outstanding customs are worth.
 */
export default function CreatorTodayPage() {
  const { creatorUser } = useCreatorAuth();
  const crId = useSearchParams().get("crId");
  const work = useCreatorWork();
  const { visibleAgenda: agenda, loading, anyError } = work;

  const [linked, setLinked] = useState<AgendaItem | null>(null);
  const [linkedError, setLinkedError] = useState<string | null>(null);
  const linkedResolved = useRef(false);

  const verdict = useMemo(() => buildVerdict(agenda), [agenda]);
  const customs = useMemo(() => agenda.all.filter((i) => i.kind === "custom"), [agenda]);
  const ledger = useMemo(() => customsByType(customs), [customs]);

  // Once per mount: the greeting should not change under someone's eyes at midnight.
  const [hour] = useState(() => new Date().getHours());
  const name = creatorUser?.stageName || creatorUser?.displayName || "there";

  // ── Deep-linked custom request (?crId=) ───────────────────────────────────
  useEffect(() => {
    if (!crId || !creatorUser || loading || linkedResolved.current) return;

    const found = agenda.all.find((i) => i.kind === "custom" && i.id === crId);
    if (found) {
      linkedResolved.current = true;
      // Deferred rather than called synchronously in the effect body — same
      // reasoning as CreatorPortalShell's bootstrap: avoids a cascading render
      // from this render pass.
      queueMicrotask(() => setLinked(found));
      return;
    }

    // Not in the live set. Give the listener a moment before deciding why, then
    // say which of the three reasons it is — "nothing happened" is the one
    // outcome a creator following a link cannot act on.
    const timer = window.setTimeout(async () => {
      if (linkedResolved.current) return;
      linkedResolved.current = true;
      try {
        const snap = await getDoc(doc(db, "campaign-tracking", crId));
        if (!snap.exists()) {
          toast.danger("That custom request no longer exists.");
        } else if ((snap.data() as Record<string, unknown>).creatorID !== creatorUser.creatorID) {
          setLinkedError("This request belongs to a different account.");
        } else {
          toast.info("That request isn't active right now.", {
            description: "It may already be with your manager for review.",
          });
        }
      } catch {
        toast.danger("That request couldn't be loaded.");
      }
    }, 2000);

    return () => window.clearTimeout(timer);
  }, [crId, agenda, creatorUser, loading]);

  // A failed load leaves the agenda empty, and the verdict on an empty agenda is
  // "all caught up", so the failure is checked first.
  const headline = loading ? "Checking your schedule…" : anyError ? "Your schedule isn't showing." : verdict.headline;
  const intro = loading ? undefined
    : anyError ? "Something may still be due, so try again before you close the app."
    : verdict.sub;

  return (
    <PortalPage
      heading={
        <>
          <p className="mb-1.5 text-sm text-muted">{greeting(hour)}, {name}</p>
          <h1 className={cn(PORTAL_H1, !loading && !anyError && verdict.tone === "late" && URGENCY.late.text)}>{headline}</h1>
        </>
      }
      intro={intro}
    >
      <section aria-labelledby="schedule-heading" className="mb-12">
        <h2 id="schedule-heading" className="sr-only">Your schedule</h2>
        <WorkSpine
          work={work} groups={agenda.groups} failed={anyError} errorMessage="Couldn't load your schedule."
          endLabel="That's everything we've got for you."
          linked={linked} onLinkedClose={() => setLinked(null)}
          empty={
            <PageEmptyState
              icon={PartyPopper} title="Nothing on your plate"
              description="When your manager adds a custom request or something to your content plan, it lands here."
            />
          }
        />
      </section>

      {!loading && !anyError && ledger.length > 0 && (
        <section aria-labelledby="ledger-heading">
          <div className="mb-1 flex items-center">
            <h2 id="ledger-heading" className="text-sm font-semibold">Outstanding value</h2>
            <Popover>
              <Button isIconOnly variant="ghost" aria-label="Why customs matter" className={TAP}><Info aria-hidden /></Button>
              <Popover.Content className="max-w-72">
                <Popover.Dialog aria-label="Why customs matter" className="text-sm leading-relaxed text-muted">
                  These are high-ticket custom requests your fans make. Because they are custom-made they sell far above
                  regular content, and a fan willing to pay for one usually comes back for more, so getting them out
                  quickly matters.
                </Popover.Dialog>
              </Popover.Content>
            </Popover>
            <Link href="/creator/dashboard/all-customs" className={cn(buttonVariants({ variant: "ghost" }), TAP, "ml-auto")}>
              View all <ChevronRight className="size-4" aria-hidden />
            </Link>
          </div>

          <PlainTable aria-label="Outstanding custom requests by type, with total value">
            <thead className="table__header">
              <tr>
                <th scope="col" className="table__column">Type</th>
                <th scope="col" className="table__column text-right">Outstanding</th>
                <th scope="col" className="table__column text-right">Value</th>
              </tr>
            </thead>
            <tbody className="table__body tabular-nums">
              {ledger.map(({ type, items }) => (
                <tr key={type} className="table__row">
                  <th scope="row" className="table__cell text-left font-medium">{TYPE_META[type].plural}</th>
                  <td className="table__cell text-right text-muted">{items.length}</td>
                  <td className="table__cell text-right font-medium">{formatAmount(sumAmounts(items))}</td>
                </tr>
              ))}
              <tr className="table__row">
                <th scope="row" className="table__cell text-left font-semibold">Total</th>
                <td className="table__cell text-right text-muted">{customs.length}</td>
                <td className="table__cell text-right font-semibold">{formatAmount(sumAmounts(customs))}</td>
              </tr>
            </tbody>
          </PlainTable>
          <p className="mt-2 px-1 text-xs text-muted">Internal tracking figures for coordination.</p>
        </section>
      )}

      <PortalDialog open={linkedError !== null} onClose={() => setLinkedError(null)} title="Can't open this request">
        {linkedError}
      </PortalDialog>
    </PortalPage>
  );
}
