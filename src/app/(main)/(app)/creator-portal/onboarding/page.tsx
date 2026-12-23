'use client';

import { useEffect, useState } from 'react';
import { Chip, Tabs } from '@heroui/react';
import { useInquiries, useOnboardings } from '@/hooks/useCreatorOnboarding';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';
import { AnswersDrawer } from './components/AnswersDrawer';
import { Applicants, STAGE_FILTERS, type StageFilter } from './components/Applicants';
import { INBOX_FILTERS, Inbox, needsALook, type InboxFilter } from './components/Inbox';

type View = 'applicants' | 'inbox';

function readUrl() {
  const p = readUrlParams();
  return {
    view: (p.get('view') === 'inbox' ? 'inbox' : 'applicants') as View,
    stage: STAGE_FILTERS.find(f => f.value === p.get('stage'))?.value ?? 'completed' as StageFilter,
    mail: INBOX_FILTERS.find(f => f.value === p.get('mail'))?.value ?? 'look' as InboxFilter,
    q: p.get('q') ?? '',
  };
}

/**
 * Creator Portal → Onboarding, an Index with two tabs (REDESIGN.md §4.4):
 *   - **Applicants:** everyone emailed an onboarding link, by stage. It opens on
 *     the completed ones, whose action is to message them on Telegram.
 *   - **Inbox:** every email to hello@bluurock.com and what the filter did with it.
 */
export default function CreatorOnboardingPage() {
  const [state, setState] = useState(readUrl);
  const { view, stage, mail, q } = state;
  const set = (next: Partial<typeof state>) => setState(prev => ({ ...prev, ...next }));

  const { onboardings, error, reload, resend } = useOnboardings();
  const inbox = useInquiries(view === 'inbox');
  const [openId, setOpenId] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const waiting = inbox.inquiries?.filter(needsALook).length ?? 0;

  useEffect(() => {
    const params = new URLSearchParams();
    if (view !== 'applicants') params.set('view', view);
    if (stage !== 'completed') params.set('stage', stage);
    if (mail !== 'look') params.set('mail', mail);
    if (q) params.set('q', q);
    writeUrlParams(params);
  }, [view, stage, mail, q]);

  return (
    <>
      <Tabs selectedKey={view} onSelectionChange={key => set({ view: key as View })}>
        <Tabs.ListContainer className="w-fit">
          <Tabs.List aria-label="Onboarding views">
            <Tabs.Tab id="applicants">Applicants<Tabs.Indicator /></Tabs.Tab>
            <Tabs.Tab id="inbox">
              Inbox{waiting > 0 && <Chip size="sm" color="warning" variant="soft" className="ml-1.5 tabular-nums">{waiting}</Chip>}
              <Tabs.Indicator />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id="applicants">
          <Applicants
            onboardings={onboardings} error={error} onRetry={reload} now={now}
            filter={stage} onFilterChange={next => set({ stage: next })}
            query={q} onQueryChange={next => set({ q: next })}
            onOpen={setOpenId} onResend={resend}
          />
        </Tabs.Panel>
        <Tabs.Panel id="inbox">
          <Inbox
            inquiries={inbox.inquiries} error={inbox.error} onRetry={inbox.reload}
            filter={mail} onFilterChange={next => set({ mail: next })}
            onReply={id => void inbox.reply(id)}
          />
        </Tabs.Panel>
      </Tabs>
      <AnswersDrawer id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
