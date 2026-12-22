'use client';

// TEMPORARY — see page.tsx. The HeroUI/React Aria half of the overlay test.
import { useEffect, useState } from 'react';
import { Button, Dropdown, Input, Label, Modal, Switch, TextField } from '@heroui/react';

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
          <Dropdown.Trigger>
            <Button variant="secondary">HeroUI dropdown</Button>
          </Dropdown.Trigger>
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
      <Modal.Backdrop isOpen={goToOpen} onOpenChange={setGoToOpen}>
        <Modal.Container>
          <Modal.Dialog>
            <Modal.Header>
              <Modal.Heading>Go to</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <TextField autoFocus aria-label="Search pages">
                <Input placeholder="Type to search" />
              </TextField>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </section>
  );
}
