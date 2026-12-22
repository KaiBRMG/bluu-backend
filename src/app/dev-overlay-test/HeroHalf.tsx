'use client';

// TEMPORARY — see page.tsx. The HeroUI/React Aria half of the overlay test.
import { useEffect, useState } from 'react';
import { Button, Dropdown, Label, ListBox, Modal, SearchField, Switch } from '@heroui/react';
import { Autocomplete, useFilter } from 'react-aria-components';

// Same composition as components/frame/GoTo.tsx, with static items.
const PAGES = [
  { id: 'home', name: 'Home' },
  { id: 'ca-dash', name: 'CA Portal · Dashboard' },
  { id: 'smm-dash', name: 'SMM Portal · Dashboard' },
  { id: 'tasks', name: 'Tasks' },
];

export function HeroHalf({
  onOpenRadix,
  showStackProbe,
  onToggleStackProbe,
}: {
  onOpenRadix: () => void;
  showStackProbe: boolean;
  onToggleStackProbe: (on: boolean) => void;
}) {
  const [goToOpen, setGoToOpen] = useState(false);
  const [picked, setPicked] = useState('');
  const { contains } = useFilter({ sensitivity: 'base' });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGoToOpen(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-medium">HeroUI (React Aria)</h2>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onPress={() => setGoToOpen(true)}>
          Open Go to (Cmd/Ctrl+K)
        </Button>
        <Dropdown>
          <Button variant="secondary">HeroUI dropdown</Button>
          <Dropdown.Popover>
            <Dropdown.Menu onAction={key => key === 'radix' && onOpenRadix()}>
              <Dropdown.Item id="radix" textValue="Open Radix dialog">
                <Label>Open Radix dialog</Label>
              </Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
        <Switch isSelected={showStackProbe} onChange={onToggleStackProbe}>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          <Switch.Content>
            <Label>Stack probe</Label>
          </Switch.Content>
        </Switch>
        <Switch>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          <Switch.Content>
            <Label>Unchecked track (measure)</Label>
          </Switch.Content>
        </Switch>
      </div>
      <p data-testid="picked">{picked}</p>
      <Modal.Backdrop isOpen={goToOpen} onOpenChange={setGoToOpen}>
        <Modal.Container>
          <Modal.Dialog>
            <Autocomplete filter={contains}>
              <SearchField autoFocus aria-label="Search pages" className="w-full border-b border-separator p-3">
                <SearchField.Group>
                  <SearchField.SearchIcon />
                  <SearchField.Input placeholder="Go to a page…" />
                  <SearchField.ClearButton />
                </SearchField.Group>
              </SearchField>
              <ListBox
                aria-label="Pages"
                items={PAGES}
                className="max-h-80 overflow-y-auto p-2"
                renderEmptyState={() => <p className="px-3 py-6 text-center text-sm text-muted">No page matches that.</p>}
                onAction={key => { setPicked(String(key)); setGoToOpen(false); }}
              >
                {p => (
                  <ListBox.Item id={p.id} textValue={p.name}>
                    <span>{p.name}</span>
                  </ListBox.Item>
                )}
              </ListBox>
            </Autocomplete>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </section>
  );
}
