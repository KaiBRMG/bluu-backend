'use client';

import type { ReactNode } from 'react';
import { Description, Switch } from '@heroui/react';

/**
 * A switch laid out as a settings row: the label on the left and the control on
 * the right, the whole row pressable, with the explanation underneath. This is
 * HeroUI's own anatomy — `Switch.Content` is the clickable label row and the
 * `Description` is its sibling, announced through `aria-describedby`.
 */
export function SwitchRow({ label, description, isSelected, isDisabled, onChange }: {
  label: string;
  description?: ReactNode;
  isSelected: boolean;
  isDisabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <Switch isSelected={isSelected} isDisabled={isDisabled} onChange={onChange} className="w-full">
      <Switch.Content className="w-full justify-between">
        {label}
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
      </Switch.Content>
      {/* HeroUI indents the description past a leading control; this one trails. */}
      {description && <Description className="ps-0 pe-16">{description}</Description>}
    </Switch>
  );
}
