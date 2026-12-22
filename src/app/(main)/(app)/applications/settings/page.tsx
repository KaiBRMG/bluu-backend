"use client";

import { useCallback, useState } from "react";
import { AlertDialog, Button, Tabs } from "@heroui/react";
import { readUrlParams, writeUrlParams } from "@/lib/urlParams";
import PersonalInfoForm from "@/components/settings/PersonalInfoForm";
import AppSettingsForm from "@/components/settings/AppSettingsForm";

type Section = 'personal-info' | 'app-settings';
const SECTIONS: Section[] = ['personal-info', 'app-settings'];
const SECTION_LABELS: Record<Section, string> = {
  'personal-info': 'Personal information',
  'app-settings': 'App settings',
};

function isSection(v: string | null): v is Section {
  return !!v && (SECTIONS as string[]).includes(v);
}

/**
 * Settings — the Form pattern (REDESIGN.md §4.4). Two tabs, each a sectioned
 * form with its own save bar.
 *
 * The tab is kept in the URL (`?tab=app-settings`, §4.7) so a reload or a
 * shared link lands on the same tab (`lib/urlParams.ts`).
 *
 * Leaving either tab with unsaved changes asks first, and the tab only changes
 * once the user confirms. The guard is load-bearing: an inactive tab panel
 * unmounts, so switching would otherwise throw the edits away without a word.
 *
 * No description under the title — the page header carries it (§4.2).
 */
export default function Settings() {
  const [activeSection, setActiveSection] = useState<Section>(() => {
    const fromUrl = readUrlParams().get('tab');
    return isSection(fromUrl) ? fromUrl : 'personal-info';
  });
  // Unsaved changes in the active tab. Only the active tab is mounted, so one flag covers both.
  const [activeHasChanges, setActiveHasChanges] = useState(false);
  const [pendingSection, setPendingSection] = useState<Section | null>(null);
  // The tab the dialog is about. Set when it opens and never cleared, so the
  // text does not change while the dialog fades out after Leave or Stay.
  const [leavingSection, setLeavingSection] = useState<Section>('personal-info');

  const goTo = useCallback((section: Section) => {
    setActiveSection(section);
    setActiveHasChanges(false);
    const params = readUrlParams();
    if (section === 'personal-info') params.delete('tab');
    else params.set('tab', section);
    writeUrlParams(params);
  }, []);

  const handleTabChange = useCallback((key: React.Key) => {
    const value = String(key);
    if (!isSection(value) || value === activeSection) return;
    if (activeHasChanges) {
      setLeavingSection(activeSection);
      setPendingSection(value);
    } else {
      goTo(value);
    }
  }, [activeSection, activeHasChanges, goTo]);

  const handleConfirmLeave = () => {
    if (pendingSection) goTo(pendingSection);
    setPendingSection(null);
  };

  const handleCancelLeave = () => {
    setPendingSection(null);
  };

  return (
    <>
      <div className="max-w-5xl">
        <Tabs
          selectedKey={activeSection}
          onSelectionChange={handleTabChange}
        >
          <Tabs.ListContainer className="w-fit">
            <Tabs.List aria-label="Settings sections">
              <Tabs.Tab id="personal-info" className="whitespace-nowrap">
                {SECTION_LABELS['personal-info']}
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="app-settings" className="whitespace-nowrap">
                {SECTION_LABELS['app-settings']}
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>

          <Tabs.Panel id="personal-info" className="px-0 pb-0 pt-8">
            <PersonalInfoForm onHasChanges={setActiveHasChanges} />
          </Tabs.Panel>
          <Tabs.Panel id="app-settings" className="px-0 pb-0 pt-8">
            <AppSettingsForm onHasChanges={setActiveHasChanges} />
          </Tabs.Panel>
        </Tabs>
      </div>

      <AlertDialog>
        <AlertDialog.Backdrop isKeyboardDismissDisabled={false} isOpen={pendingSection !== null} onOpenChange={open => { if (!open) handleCancelLeave(); }}>
          <AlertDialog.Container size="sm">
            <AlertDialog.Dialog>
              <AlertDialog.Header>
                <AlertDialog.Icon status="warning" />
                <AlertDialog.Heading>Unsaved changes</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                You have unsaved changes in {SECTION_LABELS[leavingSection]}. If you leave now, your changes will be lost.
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button variant="tertiary" onPress={handleCancelLeave}>Stay</Button>
                <Button variant="danger" onPress={handleConfirmLeave}>Leave without saving</Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </>
  );
}
