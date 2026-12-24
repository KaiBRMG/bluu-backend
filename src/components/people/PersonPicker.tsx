'use client';

import { TokenPicker, type TokenOption, type TokenPickerProps } from '@/components/pickers/TokenPicker';
import { UserAvatar } from '@/components/people/UserAvatar';

export interface PickerPerson {
  uid: string;
  displayName: string;
  /** Searched, and shown only when two people share a name. */
  workEmail?: string;
  photoURL?: string | null;
  /** A second line, such as "Archived". */
  detail?: string;
}

type Shared = Omit<TokenPickerProps, 'options' | 'value' | 'onChange' | 'mode' | 'resolve' | 'onCreate'>;

type Props = Shared & {
  people: PickerPerson[];
  /** Choices that are not a person ("Unassigned"), listed first. */
  extras?: TokenOption[];
  /** Names someone who is held but not in `people`. */
  nameOf?: (uid: string) => string;
} & (
    | { selectionMode: 'multiple'; value: string[]; onChange: (uids: string[]) => void }
    | { selectionMode: 'single'; value: string | null; onChange: (uid: string | null) => void }
  );

const face = (name: string, photoURL?: string | null) => (
  <UserAvatar name={name} photoURL={photoURL} className="size-6 shrink-0 text-[10px]" />
);

/** Pick people by name or email. The token picker with faces. */
export function PersonPicker({ people, extras = [], nameOf, selectionMode, value, onChange, ...field }: Props) {
  const seen = new Map<string, number>();
  for (const person of people) seen.set(person.displayName, (seen.get(person.displayName) ?? 0) + 1);

  return (
    <TokenPicker
      placeholder={selectionMode === 'multiple' ? 'Nobody yet' : 'Choose a person'}
      searchPlaceholder="Search people…"
      emptyText="No people found."
      {...field}
      mode={selectionMode === 'multiple' ? 'many' : 'one'}
      options={[
        ...extras,
        ...people.map(person => ({
          id: person.uid,
          label: person.displayName || 'Unnamed',
          icon: face(person.displayName, person.photoURL),
          keywords: person.workEmail,
          detail: person.detail ?? (seen.get(person.displayName)! > 1 ? person.workEmail : undefined),
        })),
      ]}
      resolve={uid => {
        const name = nameOf?.(uid) ?? 'Deleted account';
        return { id: uid, label: name, icon: face(name) };
      }}
      value={selectionMode === 'multiple' ? value : value ? [value] : []}
      onChange={uids => {
        if (selectionMode === 'multiple') onChange(uids);
        else onChange(uids[0] ?? null);
      }}
    />
  );
}
