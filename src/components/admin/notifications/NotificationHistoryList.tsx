'use client';

import { formatDistanceToNow } from 'date-fns';
import { Skeleton, Table } from '@heroui/react';
import { Bell, SendHorizontal } from 'lucide-react';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { TypeChip } from './TypeChip';
import type { AdminNotificationBatch } from '@/types/firestore';

interface NotificationHistoryListProps {
  batches: AdminNotificationBatch[];
  loading: boolean;
  onSelectBatch: (batch: AdminNotificationBatch) => void;
}

export default function NotificationHistoryList({
  batches,
  loading,
  onSelectBatch,
}: NotificationHistoryListProps) {
  if (loading) {
    return (
      <div className="flex flex-col gap-2">
        {[...Array(4)].map((_, i) => (
          <Skeleton key={i} className="h-12 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (batches.length === 0) {
    return <PageEmptyState icon={Bell} title="No notifications sent yet." />;
  }

  return (
    <Table>
      <Table.ScrollContainer>
        <Table.Content
          aria-label="Sent notifications"
          onRowAction={key => {
            const batch = batches.find(b => b.id === key);
            if (batch) onSelectBatch(batch);
          }}
        >
          <Table.Header>
            <Table.Column isRowHeader>Title</Table.Column>
            <Table.Column className="w-28">Type</Table.Column>
            <Table.Column className="w-28 text-center">Recipients</Table.Column>
            <Table.Column className="w-40">Sent By</Table.Column>
            <Table.Column className="w-36">Sent</Table.Column>
          </Table.Header>
          <Table.Body>
            {batches.map(batch => (
              <Table.Row key={batch.id} id={batch.id} className="cursor-pointer">
                <Table.Cell className="font-medium">
                  <span className="flex items-center gap-2">
                    {batch.title}
                    {batch.sentViaTelegram && (
                      <span className="inline-flex items-center gap-1 text-xs font-normal text-muted">
                        <SendHorizontal className="size-3" aria-hidden />
                        Telegram
                      </span>
                    )}
                  </span>
                </Table.Cell>
                <Table.Cell>
                  <TypeChip type={batch.type} />
                </Table.Cell>
                <Table.Cell className="text-center text-muted tabular-nums">{batch.recipientCount}</Table.Cell>
                <Table.Cell className="text-muted">{batch.sentByName}</Table.Cell>
                <Table.Cell className="text-muted">
                  {batch.sentAt
                    ? formatDistanceToNow(new Date(batch.sentAt as string), { addSuffix: true })
                    : '—'}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table>
  );
}
