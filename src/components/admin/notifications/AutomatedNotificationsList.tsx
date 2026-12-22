'use client';

import { SendHorizontal } from 'lucide-react';
import { Accordion, Chip } from '@heroui/react';
import { TypeChip } from './TypeChip';
import {
  AUTOMATED_NOTIFICATIONS,
  AUTOMATED_NOTIFICATION_CATEGORIES,
  AUTOMATED_CREATOR_NOTIFICATIONS,
  type AutomatedNotification,
  type AutomatedCreatorNotification,
} from '@/lib/automatedNotifications';

/**
 * Read-only reference for every notification the system sends automatically.
 * Nothing here is fetched or mutable — the catalogue is derived from the
 * notification factories, so it cannot drift from what users receive.
 */

/** Renders `{token}` placeholders as inline chips so the template shape is legible. */
function TemplateText({ text }: { text: string }) {
  const parts = text.split(/(\{[^}]+\})/g);

  return (
    <>
      {parts.map((part, i) =>
        /^\{[^}]+\}$/.test(part) ? (
          <code
            key={i}
            className="mx-0.5 rounded bg-default px-1 py-0.5 font-mono text-xs text-foreground"
          >
            {part.slice(1, -1)}
          </code>
        ) : (
          part
        ),
      )}
    </>
  );
}

function MetaRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 text-xs text-muted">{label}</dt>
      <dd className="min-w-0 flex-1 text-sm text-foreground">{children}</dd>
    </div>
  );
}

function Row({
  id,
  name,
  recipients,
  telegram,
  chip,
  children,
}: {
  id: string;
  name: string;
  recipients: string;
  telegram?: boolean;
  chip?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Accordion.Item id={id}>
      <Accordion.Heading>
        <Accordion.Trigger className="gap-3">
          <span className="min-w-0 flex-1 truncate text-left text-sm font-medium">{name}</span>
          <span className="hidden min-w-0 shrink truncate text-xs text-muted sm:block">{recipients}</span>
          {telegram && (
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-normal text-muted">
              <SendHorizontal className="size-3" aria-hidden />
              Telegram
            </span>
          )}
          {chip}
          <Accordion.Indicator />
        </Accordion.Trigger>
      </Accordion.Heading>
      <Accordion.Panel>
        <Accordion.Body>{children}</Accordion.Body>
      </Accordion.Panel>
    </Accordion.Item>
  );
}

function Template({ message }: { message: string }) {
  return (
    <div className="rounded-lg bg-default p-3 text-sm break-words whitespace-pre-wrap text-foreground">
      <TemplateText text={message} />
    </div>
  );
}

function SentBy({ sources }: { sources: string[] }) {
  return (
    <MetaRow label="Sent by">
      {sources.map(src => (
        <div key={src} className="font-mono text-xs break-all text-muted">
          {src}
        </div>
      ))}
    </MetaRow>
  );
}

function NotificationRow({ entry }: { entry: AutomatedNotification }) {
  return (
    <Row
      id={entry.id}
      name={entry.content.title}
      recipients={entry.recipients}
      telegram={entry.telegramEnabled}
      chip={<TypeChip type={entry.content.type} />}
    >
      <Template message={entry.content.message} />
      <dl className="mt-3 flex flex-col gap-2">
        <MetaRow label="Fires when">{entry.trigger}</MetaRow>
        <MetaRow label="Recipients">{entry.recipients}</MetaRow>
        <MetaRow label="Links to">
          {entry.content.actionUrl ? (
            <TemplateText text={entry.content.actionUrl} />
          ) : (
            <span className="text-muted">Nothing — informational only</span>
          )}
        </MetaRow>
        <SentBy sources={entry.sources} />
      </dl>
    </Row>
  );
}

/** A creator-facing entry — no `type`/`actionUrl` (no in-app tray), always Telegram. */
function CreatorNotificationRow({ entry }: { entry: AutomatedCreatorNotification }) {
  return (
    <Row id={entry.id} name={entry.event} recipients={entry.recipients} telegram>
      <Template message={entry.message} />
      <dl className="mt-3 flex flex-col gap-2">
        <MetaRow label="Fires when">{entry.trigger}</MetaRow>
        <MetaRow label="Recipients">{entry.recipients}</MetaRow>
        <SentBy sources={entry.sources} />
      </dl>
    </Row>
  );
}

export default function AutomatedNotificationsList() {
  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-[70ch] text-sm text-muted">
        Sent by the system when an event occurs — nobody triggers these by hand, and they
        cannot be edited or unsent. Values shown as{' '}
        <code className="rounded bg-default px-1 py-0.5 font-mono text-xs text-foreground">
          chips
        </code>{' '}
        are filled in per notification.
      </p>

      {AUTOMATED_NOTIFICATION_CATEGORIES.map(category => {
        const entries = AUTOMATED_NOTIFICATIONS.filter(n => n.category === category);
        if (entries.length === 0) return null;

        return (
          <section key={category}>
            <div className="mb-2 flex items-center gap-2">
              <h2 className="text-sm font-semibold">{category}</h2>
              <Chip size="sm" variant="soft" className="tabular-nums">{entries.length}</Chip>
            </div>

            <Accordion variant="surface" allowsMultipleExpanded>
              {entries.map(entry => (
                <NotificationRow key={entry.id} entry={entry} />
              ))}
            </Accordion>
          </section>
        );
      })}

      {AUTOMATED_CREATOR_NOTIFICATIONS.length > 0 && (
        <section>
          <div className="mb-2 flex items-center gap-2">
            <h2 className="text-sm font-semibold">Creators</h2>
            <Chip size="sm" variant="soft" className="tabular-nums">{AUTOMATED_CREATOR_NOTIFICATIONS.length}</Chip>
          </div>
          <p className="mb-2 max-w-[70ch] text-xs text-muted">
            Sent to creators, not staff — Telegram only, since the creator portal has no
            in-app notification tray.
          </p>

          <Accordion variant="surface" allowsMultipleExpanded>
            {AUTOMATED_CREATOR_NOTIFICATIONS.map(entry => (
              <CreatorNotificationRow key={entry.id} entry={entry} />
            ))}
          </Accordion>
        </section>
      )}
    </div>
  );
}
