'use client';

import { Plus } from 'lucide-react';
import { Button, Modal } from '@heroui/react';
import { DisputesWorkspace } from './DisputesWorkspace';

/** Every dispute, on top of the dashboard. Wide because the reader's own claims are a seven-column table. */
export function AllDisputesDialog({ open, onOpenChange, timezone, onNewDispute }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  timezone: string;
  /** Opens the host's form; this dialog never owns a second one. */
  onNewDispute: () => void;
}) {
  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className="sm:max-w-5xl">
          <Modal.CloseTrigger />
          <Modal.Header>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pr-10">
              <div className="min-w-0">
                <Modal.Heading>All disputes</Modal.Heading>
                <p className="text-sm text-muted">Claim a sale that should be yours, and rule on the ones raised against yours.</p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0"
                onPress={() => {
                  // Closed first: a modal never opens on top of another.
                  onOpenChange(false);
                  onNewDispute();
                }}
              >
                <Plus className="size-4" aria-hidden /> New dispute
              </Button>
            </div>
          </Modal.Header>
          <Modal.Body>
            <DisputesWorkspace timezone={timezone} />
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
