'use client';

import { useMemo, useState } from 'react';
import { Button, Chip, toast } from '@heroui/react';
import { Check, Globe, Link2, ShieldCheck, Users } from 'lucide-react';
import { copyText } from '@/lib/copyText';
import { promptShareUrl } from '@/lib/promptShareUrl';
import type { PromptDocument } from '@/types/promptLibrary';
import { LlmMarks } from './LlmMark';
import { relativeTime } from '../_lib/format';

interface Group {
  category: string;
  items: PromptDocument[];
  /** Most recent update in the group — what orders the list. */
  latest: number;
}

const time = (p: PromptDocument) => new Date(p.lastUpdatedTime).getTime();

/** Grouped by category, the most recently updated category first, newest prompt first inside it. */
export function groupByCategory(prompts: PromptDocument[]): Group[] {
  const groups = new Map<string, PromptDocument[]>();
  for (const p of prompts) {
    const key = p.category || 'Uncategorised';
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  }
  return Array.from(groups, ([category, items]) => {
    const sorted = [...items].sort((a, b) => time(b) - time(a));
    return { category, items: sorted, latest: time(sorted[0]) };
  }).sort((a, b) => b.latest - a.latest || a.category.localeCompare(b.category));
}

export function PromptList({
  prompts,
  myUid,
  withCopyLink,
  onOpen,
}: {
  prompts: PromptDocument[];
  myUid: string;
  /** On while the Public links filter is: each row can copy its link. */
  withCopyLink: boolean;
  onOpen: (id: string) => void;
}) {
  const groups = useMemo(() => groupByCategory(prompts), [prompts]);

  return (
    <div className="flex flex-col gap-6">
      {groups.map(group => (
        <section key={group.category} aria-label={group.category} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 border-b border-separator px-3 pb-2">
            <h2 className="min-w-0 truncate text-sm font-semibold">{group.category}</h2>
            <span className="text-xs tabular-nums text-muted">{group.items.length}</span>
          </div>
          <ul className="flex flex-col">
            {group.items.map(prompt => (
              <li key={prompt.id} className="flex items-center gap-1">
                <PromptRow prompt={prompt} myUid={myUid} onOpen={onOpen} />
                {/* A sibling of the row's button, never inside it. */}
                {withCopyLink && prompt.shareId && <CopyLink shareId={prompt.shareId} title={prompt.title} />}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** How a prompt reached this person, when they did not write it. */
function provenance(prompt: PromptDocument, myUid: string) {
  if (prompt.viaAdmin) return { short: 'admin access', full: 'Admin access — not shared with you', admin: true };
  if (prompt.createdBy === myUid) return null;
  const short = prompt.myRole === 'edit' ? 'can edit' : 'view only';
  return { short, full: `Shared with you · ${short}`, admin: false };
}

function PromptRow({ prompt, myUid, onOpen }: { prompt: PromptDocument; myUid: string; onOpen: (id: string) => void }) {
  const origin = provenance(prompt, myUid);
  return (
    <Button
      variant="ghost"
      onPress={() => onOpen(prompt.id)}
      className="h-auto min-h-11 min-w-0 flex-1 justify-start gap-3 rounded-xl px-3 py-2 text-left font-normal"
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className="truncate text-sm font-medium">{prompt.title}</span>
        {prompt.isArchived && <Chip size="sm">Archived</Chip>}
      </span>
      <span className="w-28 shrink-0 items-center gap-1.5 text-xs text-muted max-sm:sr-only sm:flex" title={origin?.full}>
        {origin &&
          (origin.admin ? (
            <ShieldCheck className="size-3.5" aria-hidden />
          ) : (
            <Users className="size-3.5" aria-hidden />
          ))}
        {!origin && prompt.shareId && <Globe className="size-3.5" aria-hidden />}
        {origin ? origin.short : prompt.shareId ? 'public' : ''}
      </span>
      <span className="flex w-20 shrink-0 justify-end">
        <LlmMarks llms={prompt.llmTypes} size={18} max={3} />
      </span>
      <span className="w-8 shrink-0 text-xs tabular-nums text-muted">v{prompt.version}</span>
      <span className="w-20 shrink-0 text-right text-xs text-muted">{relativeTime(prompt.lastUpdatedTime)}</span>
    </Button>
  );
}

/** Copies the link that already exists: the token is on the document, so no request is made. */
function CopyLink({ shareId, title }: { shareId: string; title: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (await copyText(promptShareUrl(shareId))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } else {
      toast.danger('Could not copy to the clipboard');
    }
  };

  return (
    <Button variant="ghost" size="sm" aria-label={`Copy the public link for ${title}`} onPress={() => void copy()}>
      {copied ? <Check className="size-4 text-success" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
      {copied ? 'Copied' : 'Copy link'}
    </Button>
  );
}
