'use client';

// TEMPORARY — see page.tsx. The shadcn/Radix half of the overlay test.
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import NoConnectionModal from '@/components/NoConnectionModal';

export function RadixHalf({
  open,
  onOpenChange,
  showStackProbe,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  showStackProbe: boolean;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-medium">Radix (shadcn)</h2>
      <div>
        <Button onClick={() => onOpenChange(true)}>Open Radix dialog</Button>
      </div>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Radix dialog</DialogTitle>
            <DialogDescription>Press Cmd/Ctrl+K now.</DialogDescription>
          </DialogHeader>
          <Input placeholder="Radix field" />
        </DialogContent>
      </Dialog>
      {showStackProbe && (
        <>
          <div
            className="fixed inset-x-0 top-0 bg-default p-2 text-center text-sm"
            style={{ zIndex: 'var(--z-banner)' }}
          >
            Banner probe at --z-banner
          </div>
          <NoConnectionModal />
        </>
      )}
    </section>
  );
}
