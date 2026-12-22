"use client";

import { useState } from "react";
import { Spinner, Tabs } from "@heroui/react";
import { PageActions } from "@/components/frame/PageTitleContext";
import { LoadError } from "@/components/states/LoadError";
import { useBasicUsers } from "@/hooks/useBasicUsers";
import { useCreatorRecipients } from "@/hooks/useCreatorRecipients";
import { useAdminNotifications } from "@/hooks/useAdminNotifications";
import CreateNotificationDialog from "@/components/admin/notifications/CreateNotificationDialog";
import NotificationHistoryList from "@/components/admin/notifications/NotificationHistoryList";
import NotificationRecipientsDialog from "@/components/admin/notifications/NotificationRecipientsDialog";
import AutomatedNotificationsList from "@/components/admin/notifications/AutomatedNotificationsList";
import NotificationLogsList from "@/components/admin/notifications/NotificationLogsList";
import { AUTOMATED_NOTIFICATIONS, AUTOMATED_CREATOR_NOTIFICATIONS } from "@/lib/automatedNotifications";
import type { AdminNotificationBatch } from "@/types/firestore";

export default function AdminNotificationsPage() {
  const { users, groups, loading: usersLoading } = useBasicUsers();
  const { creators, loading: creatorsLoading } = useCreatorRecipients();
  const { batches, loading: batchesLoading, error: batchesError, refetch, createBatch, deleteBatch } = useAdminNotifications();
  const [selectedBatch, setSelectedBatch] = useState<AdminNotificationBatch | null>(null);
  // Tabs are controlled only so the shell can widen for the Logs ledger: six
  // columns do not fit the reading measure the other two tabs are sized to.
  const [tab, setTab] = useState("sent");

  return (
    <>
      <PageActions>
        {usersLoading || creatorsLoading ? (
          <Spinner size="sm" aria-label="Loading recipients" />
        ) : (
          <CreateNotificationDialog
            users={users}
            groups={groups}
            creators={creators}
            onCreated={refetch}
            onCreate={createBatch}
          />
        )}
      </PageActions>

      <div className={tab === "logs" ? "max-w-7xl" : "max-w-5xl"}>
        <Tabs selectedKey={tab} onSelectionChange={key => setTab(String(key))}>
          <Tabs.ListContainer className="w-fit max-w-full">
            <Tabs.List aria-label="Notifications">
              <Tabs.Tab id="sent" className="whitespace-nowrap">
                One-Time Notifications
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="automated" className="gap-1.5 whitespace-nowrap">
                Automated
                <span className="text-xs text-muted tabular-nums">
                  {AUTOMATED_NOTIFICATIONS.length + AUTOMATED_CREATOR_NOTIFICATIONS.length}
                </span>
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="logs">
                Logs
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>

          <Tabs.Panel id="sent" className="pt-4">
            {batchesError && batches.length === 0 ? (
              <LoadError message={batchesError} onRetry={refetch} />
            ) : (
              <NotificationHistoryList
                batches={batches}
                loading={batchesLoading}
                onSelectBatch={setSelectedBatch}
              />
            )}
          </Tabs.Panel>

          <Tabs.Panel id="automated" className="pt-4">
            <AutomatedNotificationsList />
          </Tabs.Panel>

          {/*
            The delivery log is one row per `notifications` document — what was
            sent, to whom, and whether they opened it — across both the manual
            and the automated paths. Only the selected panel is mounted, so an
            admin who never opens it pays nothing.
          */}
          <Tabs.Panel id="logs" className="pt-4">
            <NotificationLogsList />
          </Tabs.Panel>
        </Tabs>

        <NotificationRecipientsDialog
          batch={selectedBatch}
          open={selectedBatch !== null}
          onClose={() => setSelectedBatch(null)}
          onDelete={deleteBatch}
        />
      </div>
    </>
  );
}
