import { Chip } from '@heroui/react';
import { notificationTypeBadge } from '@/lib/notificationTypeBadge';

export function TypeChip({ type }: { type: string }) {
  const { label, color } = notificationTypeBadge(type);
  return (
    <Chip size="sm" variant="soft" color={color} className="shrink-0">
      {label}
    </Chip>
  );
}
