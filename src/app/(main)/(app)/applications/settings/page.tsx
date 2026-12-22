"use client";

import { Suspense, useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertDialog, Button, Tabs } from "@heroui/react";
import PersonalInfoForm from "@/components/settings/PersonalInfoForm";
import AppSettingsForm from "@/components/settings/AppSettingsForm";

type Section = 'personal-info' | 'app-settings';
const SECTIONS: Section[] = ['personal-info', 'app-settings'];

function isSection(v: string | null): v is Section {
  return !!v && (SECTIONS as string[]).includes(v);
}

/**
 * Settings — the Form pattern (REDESIGN.md §4.4). Two tabs, each a sectioned
 * form with its own save bar.
 *
 * The tab is kept in the URL (`?tab=app-settings`, §4.7) so a reload or a
 * shared link lands on the same tab. It is written with `history.replaceState`,
 * which Next keeps in step with `useSearchParams` without a server round trip.
 *
 * Leaving Personal information with unsaved changes asks first; the tab only
 * changes once the user confirms.
 */
function SettingsTabs() {
  const searchParams = useSearchParams();
  const fromUrl = searchParams.get('tab');
  const [activeSection, setActiveSection] = useState<Section>(isSection(fromUrl) ? fromUrl : 'personal-info');
  const [personalInfoHasChanges, setPersonalInfoHasChanges] = useState(false);
  const [pendingSection, setPendingSection] = useState<Section | null>(null);

  const goTo = useCallback((section: Section) => {
    setActiveSection(section);
    const params = new URLSearchParams(window.location.search);
    if (section === 'personal-info') params.delete('tab');
    else params.set('tab', section);
    const qs = params.toString();
    window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
  }, []);

  const handleTabChange = useCallback((key: React.Key) => {
    const value = String(key);
    if (!isSection(value) || value === activeSection) return;
    if (activeSection === 'personal-info' && personalInfoHasChanges) {
      setPendingSection(value);
    } else {
      goTo(value);
    }
  }, [activeSection, personalInfoHasChanges, goTo]);

  const handleConfirmLeave = () => {
    if (pendingSection) {
      goTo(pendingSection);
      setPersonalInfoHasChanges(false);
    }
    setPendingSection(null);
  };

  const handleCancelLeave = () => {
    setPendingSection(null);
  };

  return (
    <>
      <div className="max-w-5xl">
        <p className="text-sm text-muted">
          Update your user settings.
        </p>

        <Tabs
          className="mt-6"
          selectedKey={activeSection}
          onSelectionChange={handleTabChange}
        >
          <Tabs.ListContainer className="w-fit">
            <Tabs.List aria-label="Settings sections">
              <Tabs.Tab id="personal-info" className="whitespace-nowrap">
                Personal information
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="app-settings" className="whitespace-nowrap">
                App settings
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>

          <Tabs.Panel id="personal-info" className="px-0 pb-0 pt-8">
            <PersonalInfoForm onHasChanges={setPersonalInfoHasChanges} />
          </Tabs.Panel>
          <Tabs.Panel id="app-settings" className="px-0 pb-0 pt-8">
            <AppSettingsForm />
          </Tabs.Panel>
        </Tabs>
      </div>

      <AlertDialog>
        <AlertDialog.Backdrop isOpen={pendingSection !== null} onOpenChange={open => { if (!open) handleCancelLeave(); }}>
          <AlertDialog.Container size="sm">
            <AlertDialog.Dialog>
              <AlertDialog.Header>
                <AlertDialog.Icon status="warning" />
                <AlertDialog.Heading>Unsaved changes</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                You have unsaved changes in Personal information. If you leave now, your changes will be lost.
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

export default function Settings() {
  // `useSearchParams` needs a Suspense boundary to keep the route prerenderable.
  return (
    <Suspense fallback={null}>
      <SettingsTabs />
    </Suspense>
  );
}
