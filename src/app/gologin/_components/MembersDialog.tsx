'use client';

import { Modal } from '@heroui/react';
import MembersPanel from './MembersPanel';

/**
 * Members: who holds a paid GoLogin seat, gated on **Add & Remove Members**.
 *
 * Removing someone does two things at once: their GoLogin seat is deleted (so
 * GoLogin itself stops them opening any profile, from its own app too), and the
 * window's door, `/api/gologin/access`, stops opening for them.
 *
 * Mount it only while open, so its read happens on demand.
 */
export default function MembersDialog({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => { if (!open) onClose(); }}>
      <Modal.Container scroll="inside">
        <Modal.Dialog className="h-[min(80vh,720px)] w-3xl max-w-full">
          <Modal.CloseTrigger />
          <Modal.Header className="gap-1 pr-10">
            <Modal.Heading>Members</Modal.Heading>
            <p className="text-sm text-muted">
              Everyone with a seat in the GoLogin workspace. Removing someone ends their seat: they can no
              longer open any profile, here or in GoLogin&rsquo;s own app.
            </p>
          </Modal.Header>
          <Modal.Body className="mt-5">
            <MembersPanel onChanged={onChanged} />
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
