'use client';

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertDialog } from '@heroui/react';

/** A dialog with no way round it: no close button, and neither Escape nor a press outside does anything. */
export function BlockingDialog({ title, icon: Icon, status = 'accent', className, footer, children }: {
  title: ReactNode;
  icon?: LucideIcon;
  status?: 'accent' | 'success' | 'warning' | 'danger';
  /** On the backdrop: the layer, for the few that must sit above the app's banners. */
  className?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <AlertDialog.Backdrop isOpen isDismissable={false} isKeyboardDismissDisabled className={className}>
      <AlertDialog.Container size="sm">
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            {Icon && <AlertDialog.Icon status={status}><Icon className="size-5" /></AlertDialog.Icon>}
            <AlertDialog.Heading>{title}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body className="flex flex-col gap-3">{children}</AlertDialog.Body>
          {footer && <AlertDialog.Footer>{footer}</AlertDialog.Footer>}
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
