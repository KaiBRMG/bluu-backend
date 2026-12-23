'use client';

import { Button, Modal } from '@heroui/react';

/** What an earnings screenshot should look like, for someone about to take one. */
export function SampleEarnings() {
  return (
    <Modal>
      <Button variant="secondary" className="self-start">See the sample photo</Button>
      <Modal.Backdrop>
        <Modal.Container scroll="inside">
          <Modal.Dialog className="w-lg max-w-full">
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Sample earnings screenshot</Modal.Heading>
              <p className="text-sm text-muted">Yours should show the same four-month breakdown.</p>
            </Modal.Header>
            <Modal.Body>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/sample_earnings.jpg"
                alt="Example OnlyFans statements page showing four months of earnings"
                loading="lazy"
                className="w-full rounded-xl border border-border"
              />
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
