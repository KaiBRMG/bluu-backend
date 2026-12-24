/**
 * The creator portal's own vocabulary, on the app's HeroUI tokens.
 *
 * The portal is a Telegram Mini App read on a phone, usually one-handed, to
 * answer one question: what do I owe, and is anything late? Colour is spent on
 * urgency and nothing else, so record attributes (type, platform, priority) are
 * grey chips.
 *
 * **Colour never carries a state alone** (REDESIGN.md §3.8a). Every state is
 * also a shape on the axis: see `SpineNode`.
 */

export type Urgency = 'late' | 'today' | 'soon' | 'later' | 'undated';

/** `text` is AA as body text; `fill` is for marks, never behind words. */
export const URGENCY: Record<Urgency, { text: string; fill: string }> = {
  late: { text: 'text-danger-soft-foreground', fill: 'bg-danger' },
  today: { text: 'text-warning-soft-foreground', fill: 'bg-warning' },
  soon: { text: 'text-accent-soft-foreground', fill: 'bg-accent' },
  later: { text: 'text-muted', fill: 'bg-muted' },
  undated: { text: 'text-muted', fill: 'bg-muted' },
};

/**
 * The 44px floor. HeroUI's `lg` button is 44px on a phone but 40px from 768px
 * up, where Telegram Desktop and tablets land. A minimum beats both.
 */
export const TAP = 'min-h-11 min-w-11';

export type CustomType = 'CR' | 'Call' | 'Item';

export const TYPE_META: Record<CustomType, { label: string; plural: string; infoText?: string }> = {
  CR: {
    label: 'Custom',
    plural: 'Customs',
    infoText:
      'Please upload content to your Google Drive folder using the CR code as the name. For multiple files, create a folder with the CR code as the name.',
  },
  Call: { label: 'Call', plural: 'Calls' },
  Item: { label: 'Item', plural: 'Items' },
};
