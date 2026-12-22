'use client';

import { useRef, useState } from 'react';
import { Tabs } from '@heroui/react';
import { AccountDatabaseTab } from '@/components/smm/admin/AccountDatabaseTab';
import { ContentScheduleTab } from '@/components/smm/admin/ContentScheduleTab';
import { BonusManagementTab } from '@/components/smm/admin/BonusManagementTab';
import { UnsavedChangesDialog } from '@/components/smm/shared/UnsavedChangesDialog';

export default function SmmAdminPage() {
  const [tab, setTab] = useState('accounts');
  // Account Database staged-edit guard: block a tab switch while edits are unsaved.
  const [accountsDirty, setAccountsDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saveRef = useRef<(() => Promise<void>) | null>(null);

  const requestTab = (next: string) => {
    if (next === tab) return;
    if (tab === 'accounts' && accountsDirty) { setPendingTab(next); return; }
    setTab(next);
  };

  const proceedDiscard = () => {
    const next = pendingTab;
    setPendingTab(null);
    if (next) setTab(next); // switching unmounts the tab, dropping its staged edits
  };

  const proceedSave = async () => {
    setSaving(true);
    try {
      await saveRef.current?.();
    } catch {
      return; // save failed (toast shown by the tab) — stay put, keep the dialog open
    } finally {
      setSaving(false);
    }
    const next = pendingTab;
    setPendingTab(null);
    if (next) setTab(next);
  };

  return (
    <>
      <div className="max-w-7xl">
        {/* Manual activation: arrowing along the tabs must not trip the unsaved guard. */}
        <Tabs selectedKey={tab} onSelectionChange={key => requestTab(String(key))} keyboardActivation="manual">
          <Tabs.ListContainer className="w-fit max-w-full">
            <Tabs.List aria-label="SMM admin">
              <Tabs.Tab id="accounts" className="whitespace-nowrap">Account Database<Tabs.Indicator /></Tabs.Tab>
              <Tabs.Tab id="schedule" className="whitespace-nowrap">Content Schedule<Tabs.Indicator /></Tabs.Tab>
              <Tabs.Tab id="bonus" className="whitespace-nowrap">Bonus Management<Tabs.Indicator /></Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>

          {/* A panel that is not selected is unmounted, which is what drops its staged edits. */}
          <Tabs.Panel id="accounts" className="pt-4">
            <AccountDatabaseTab onDirtyChange={setAccountsDirty} saveRef={saveRef} />
          </Tabs.Panel>
          <Tabs.Panel id="schedule" className="pt-4">
            <ContentScheduleTab />
          </Tabs.Panel>
          <Tabs.Panel id="bonus" className="pt-4">
            <BonusManagementTab />
          </Tabs.Panel>
        </Tabs>
      </div>

      <UnsavedChangesDialog
        open={pendingTab !== null}
        saving={saving}
        onCancel={() => setPendingTab(null)}
        onDiscard={proceedDiscard}
        onSave={proceedSave}
      />
    </>
  );
}
