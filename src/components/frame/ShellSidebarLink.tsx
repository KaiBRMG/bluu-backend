'use client';

// Unstyled on purpose: it is never seen.
import { Button } from 'react-aria-components';
import { useSidebarShortcut } from './useSidebarShortcut';

const focusSidebar = () => window.electronAPI?.shellSidebar?.focus();
const toggleSidebar = () => window.electronAPI?.shellSidebar?.toggle();

/**
 * Stands where the page's own sidebar was in the tab order. The desktop shell's
 * is a separate view, which Tab cannot reach by itself, so landing here moves the
 * focus on to it. It hands the focus back at its own end.
 */
export function ShellSidebarLink() {
  useSidebarShortcut(toggleSidebar);
  return (
    <Button
      className="sr-only"
      onPress={focusSidebar}
      onFocus={e => {
        // Let go first, or the page getting its focus back would land here again.
        (e.target as HTMLElement).blur();
        focusSidebar();
      }}
    >
      Go to the sidebar
    </Button>
  );
}
