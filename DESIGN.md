---
name: Bluu Backend
description: Dark, quiet, information-dense internal management console where the data is the interface.
colors:
  canvas: "#09090b"
  sidebar: "#18181b"
  surface: "#171717"
  ink: "#ffffff"
  ink-secondary: "#a1a1aa"
  ink-muted: "#71717a"
  hairline: "#2a2a2a"
  action-blue: "#3b82f6"
  action-blue-deep: "#2563eb"
  status-green: "#4ade80"
  status-blue: "#60a5fa"
  status-orange: "#fb923c"
  status-yellow: "#facc15"
  status-red: "#f87171"
  status-zinc: "#a1a1aa"
  creator-void: "#050b12"
  creator-ground: "#0a121b"
  creator-surface: "#131d27"
  creator-raised: "#1e2934"
  creator-line: "#293440"
  creator-ink: "#f4f7fa"
  creator-ink-secondary: "#b1b8c0"
  creator-ink-muted: "#80878e"
  creator-accent: "#00b8f5"
  creator-accent-deep: "#0090c8"
  creator-urgency-late: "#f9746d"
  creator-urgency-done: "#4bc680"
  creator-urgency-warn: "#edb345"
typography:
  display:
    fontFamily: "Google Sans, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "normal"
    fontFeature: "tabular-nums"
  title:
    fontFamily: "Google Sans, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "normal"
  body:
    fontFamily: "Google Sans, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "Google Sans, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "normal"
  eyebrow:
    fontFamily: "Google Sans, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.06em"
  code:
    fontFamily: "Google Sans, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "normal"
    fontFeature: "tabular-nums"
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  full: "9999px"
spacing:
  xs: "6px"
  sm: "12px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.action-blue}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.action-blue-deep}"
    textColor: "{colors.ink}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  input:
    backgroundColor: "#27272a"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
  status-pill:
    backgroundColor: "transparent"
    textColor: "{colors.status-blue}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  attribute-chip:
    backgroundColor: "rgba(255,255,255,0.08)"
    textColor: "#d4d4d8"
    rounded: "{rounded.md}"
    padding: "2px 6px"
  facet-row:
    backgroundColor: "transparent"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.sm}"
    padding: "6px 8px"
  facet-row-selected:
    backgroundColor: "rgba(59,130,246,0.15)"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "6px 8px"
  widget-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "16px"
---

# Design System: Bluu Backend

## 1. Overview

**Creative North Star: "The Quiet Instrument"**

Bluu Backend is a dark, dense operations console for an internal team — not a product anyone is meant to be delighted by, but one they live inside for eight hours a day. The design philosophy is total deference: chrome recedes to near-black, type is small, spacing is tight, and the data is the interface. It borrows its posture from Notion and Linear — an instrument panel, not a marketing site. Every surface exists to hold information legibly; nothing exists to be admired.

Color is rationed like a signal, never spent as decoration. The interface is greyscale by default — near-black canvas, translucent white overlays, hairline borders — and reaches for hue only when hue *means* something: a status, a priority, a category. Depth is built from layered translucent-white overlays on a dark ground, not from drop shadows. Motion is fast and almost subliminal: 120ms ease-out on color and opacity, a small `scale`/`brightness` nudge on press, and nothing that bounces, slides far, or asks to be watched. This system explicitly rejects the SaaS marketing look: no gradient heroes, no glassmorphism-as-decoration, no oversized display type, no color used for mood. If a screen looks like it wants to sell you something, it is wrong.

The canonical reference implementation is `src/app/(main)/creator-portal/custom-requests/page.tsx` — when in doubt, mirror it. Its overview widgets are the house style for every dashboard and summary surface (the [Signature widget pattern](#5-components)).

**Key Characteristics:**
- Near-black canvas (`#0A0A0A`), low-chroma surfaces, 14px base type, tight spacing.
- Greyscale by default; color is strictly semantic (status / priority / category).
- Soft elevation from translucent white overlays + hairline borders — never shadows.
- Every number is `tabular-nums`; every code/ID is `font-mono`.
- Fast, subtle motion: 120ms ease-out; tappable rows step through the overlay recipe (transparent rows) or `hover:brightness-110 active:scale-[0.98]` (rows that carry their own fill) — see [Interaction / Motion](#interaction--motion).

## 2. Colors

A greyscale-on-black palette where the only saturated pixels carry state.

### Primary
- **Action Blue** (`#3b82f6`): The single interactive accent — tints, borders, selection washes, and marks that carry no text. Used sparingly; it is the one voice that means "act here."

  **It is a token now: `--action-blue` / `--action-blue-deep`, with `bg-action-blue`, `text-action-blue`, `border-action-blue` and `ring-action-blue` wired through `@theme`.** Prefer those to `[#3b82f6]`. The accent had been hand-typed as an arbitrary value at roughly two dozen call sites, which is how an accent forks without anyone deciding to fork it — and it made "change the accent" a find-and-replace across the app rather than one line. Existing `[#3b82f6]` spellings elsewhere in the app still work and are not wrong; convert them when you are already in the file.
- **Action Blue Deep** (`#2563eb`): The **filled** step — any Action Blue surface that carries white text (primary buttons, a selected filter chip). Hover deepens again to `#1d4ed8`. This is an accessibility floor, not a preference: white on `#3b82f6` measures **3.68:1** and fails AA for anything under 18px, while white on `#2563eb` reads **5.17:1**. Tint at `#3b82f6`, fill at `#2563eb`.

  Two things do **not** yet follow this and are outstanding, both one-line changes with app-wide visual effect (deliberately left for a separate decision): `.btn-primary` in `globals.css` still fills at `#3b82f6` with white ink, and shadcn's `Button` `default` variant resolves `--primary` to **near-white** (`oklch(0.92 …)`, the stock `.dark` value) rather than to Action Blue at all — so most primary buttons in the app are currently white, not blue. OF Manager's Send button is inked correctly at `#2563eb` in-component; treat it as the reference, not as drift.

  **Do not ink ordinary page buttons in-component to work around this.** OF Manager earns the exception because it is a satellite window with its own shell; an in-app page that inks its own primary action just makes itself the odd one out, and leaves a second button somewhere in the same flow still rendering white. Ordinary pages use the plain shadcn `Button` and look like every other page — **the fix for `--primary` is one global change to `globals.css`, and that is where it belongs.** Until someone makes it, near-white primary buttons are the app's actual, consistent look.

### Neutral

**`globals.css`'s `.dark` block is the source of truth for these values, and it is what `<html class="dark">` actually resolves.** The `:root` block above it is stock shadcn and is overridden on every screen; read the `.dark` block when checking a token.

- **Canvas** (`#09090b`, `--background`): The app ground behind everything (`bg-background`).
- **Sidebar** (`#18181b`, `--sidebar`): The navigation rail. It is **1.12:1** against the canvas, so the rail/content split is carried by its hairline border, not by the fill — do not rely on the two grounds reading as distinct planes.
- **Surface** (`#171717`): Content containers, panels, modals (`--content-background`). The reading plane.
- **Ink** (`#ffffff`): Primary text and active icons (`text-foreground`).
- **Ink Secondary** (`#a1a1aa`, `text-zinc-400`): Secondary text, labels, meta. **The only de-emphasis step for text** — 7.76:1 on canvas, 6.91:1 on the sidebar, 7.25:1 on an overlay surface.
- **Ink Muted** (`#71717a`, `text-zinc-500`): **Not a text colour.** It measures **4.12:1 on the canvas**, 3.84:1 on an overlay surface and 3.67:1 on the sidebar — it fails AA on every ground in the app, including the near-black one. Use it only for non-text marks that need to clear 3:1 (hairline-adjacent icons, disabled affordances); de-emphasise text with Ink Secondary. *(Existing screens still use it as a text colour; the OF Manager window is converted, the rest is outstanding.)*
- **Hairline** (`#2a2a2a`, `border-zinc-700/800`): Every divider and border. Depth is a hairline, not a shadow.

### Semantic (status / priority / category)
Centralised in `src/lib/campaignTracking.ts` as `STATUS_COLORS`, `STATUS_DOT`, `PRIORITY_COLORS`. **Import them; never re-map inline.** Each hue follows the same tinted triad — foreground at `-400`, background wash at `/10`, border at `/30`:

- **Green** (`#4ade80`): Success / paid / complete.
- **Blue** (`#60a5fa`): Info / in-progress / active.
- **Orange** (`#fb923c`): Warning / awaiting / pending.
- **Yellow** (`#facc15`): Attention needed / medium priority.
- **Red** (`#f87171`): Error / rejected / owed.
- **Zinc** (`#a1a1aa`): Neutral / archived / low priority.

### Time-tracking state palette (authored divergence)
The timer subsystem carries its **own** five-hue palette in [`src/lib/stateColors.ts`](src/lib/stateColors.ts) (`STATE_CONFIG`) — one entry per `TimerDisplayState`, each a `{ color, bgAlpha, label, Icon }` triad (foreground hue + a matching `/10` panel wash). It shares **no values** with the semantic hues above and is a **deliberate authored divergence**, not drift: the states (Working / Idle / On Break / Paused / Clocked Out) are a closed, timer-specific vocabulary, and Paused's violet (`#8B5CF6`) has no equivalent in the status set. `STATE_CONFIG` is the single source for these colours — **import it; never re-type a state hex inline** (the time-tracking page references `STATE_CONFIG[...].color`, never a literal). Because it is a parallel system, a change to the status palette does **not** propagate here; if the two are ever meant to converge, reconcile them explicitly rather than assuming a global theme edit reaches the timer.

### Growth Tracking category palette (authored divergence)
The Growth Tracking roster carries its **own** five-hue palette in [`src/lib/growth/category.ts`](src/lib/growth/category.ts) (`CATEGORY_TONE`) — one entry per `GrowthCategory` (TWXNK / BONUS / CREATOR / SFW REPOST / GENERAL), each a `{ chip, active, dot }` triad. Like [`stateColors.ts`](src/lib/stateColors.ts) above it is a **parallel system, not drift**: these hues mean *this operational grouping*, not "success" or "warning", and reading them out of the status palette would tie a roster label to a status change. **Import it; never re-map a category to a hex or a class inline.** A change to the status palette does not propagate here.

It is the case the [Don't-hash-a-string rule](#6-dos-and-donts) explicitly permits — a vocabulary with a meaning per value, whose colour was *chosen with the grouping* rather than derived from its spelling — which is also why the platform mark beside it stays greyscale. **That still holds for categories people create in the app** (Manage accounts → any category picker → *New category…*): the creator picks the colour from `CATEGORY_TONES`, a fixed palette of nine measured tones (the five above plus pink, teal, lime and indigo), and it is stored with the category. Nothing ever hashes a category name to a hue. Yellow and red are deliberately not in the palette — on that page they mean *attention* and *error* (red is the Stopped chip).

**The filled (selected) step is measured per hue, not assumed.** `-600` is not one step that clears AA everywhere; it depends on the hue's luminance, and two of these shipped failing on the assumption that it did. White on `green-600` is **3.30:1** and on `orange-600` **3.54:1**, against a 4.5:1 floor for the chips' 12px non-bold text — both are now `-700` (5.02:1 and 5.18:1). `purple-600` (5.39:1), `blue-600` (5.17:1) and `zinc-600` (7.60:1) pass as they are. Of the added tones, `teal-600` (3.74:1) fails and `pink-600` (4.60:1) barely passes, so teal, pink and lime fill at `-700` (5.47, 6.04, 4.99:1) and indigo at `-600` (6.29:1). **Measure any hue added here against white before it ships**; the table lives in `category.ts`.

**Semantic hues needed as raw hexes** — an SVG `stroke`, a chart prop, anywhere a Tailwind class cannot reach — come from `STATUS_HEX` in [`campaignTracking.ts`](src/lib/campaignTracking.ts), the same `-400` steps `STATUS_COLORS` names. Reach for a class first; that map exists so nobody re-types `#4ade80` into a component.

### Charts
Chart hues are **validated for dark-surface contrast and CVD-safety**, not taken raw from the stock `--chart-*` tokens (the stock dark values fail contrast on card surfaces — see the `DONUT_COLORS` / `AGING_COLORS` comments in the reference page, and the `dataviz` skill for the method). Render through `src/components/ui/chart.tsx` (`ChartContainer`, `ChartTooltip`, `ChartTooltipContent`) with `recharts`. Slice strokes use `stroke="var(--card)"` so segments read as separated. Sequential data → single-hue ramp; categorical → distinct validated hues, folded into "Other" past ~5 series.

### Named Rules
**The One Voice Rule.** Action Blue is the only non-semantic color on any screen, and it marks the primary action or current selection — nothing else. Its scarcity is what makes it read.

**The Semantic-Only Rule.** Color is forbidden as decoration. If a green, orange, or red pixel does not encode a status, priority, or category, remove it. Pull every state color from `campaignTracking.ts`; never hardcode a themeable hex.

**The Overlay-Not-Grey Rule.** Interior surfaces are translucent white on the dark ground, not solid greys — this is what gives the soft, layered depth (see Elevation).

**The One De-emphasis Rule** (supersedes the former Muted-on-Tint Rule). There is **one** step below Ink for text: **Ink Secondary** (`text-zinc-400` / `--foreground-secondary`). Ink Muted was previously documented as safe on the near-black canvas; measured, it is 4.12:1 there and fails everywhere else too, so there is no ground on which it is a legal text colour. Use Ink Secondary on canvas, on sidebar, on overlay surfaces and on state tints alike, and never stack `opacity` on top of it — double de-emphasis is what pushes text under the floor.

**The One-Grey Rule.** A surface picks **one** token for de-emphasised text and uses it throughout. Mixing `text-muted-foreground` (`#9f9fa9`) with `text-zinc-400` (`#a1a1aa`) and `text-zinc-500` (`#71717a`) inside one component — which is how the OF Manager window drifted — makes three greys for one role and hides the failing one among the passing ones.

### The Highlighter Palette (the one sanctioned decorative colour)

Five translucent tints, declared once in `globals.css` as `mark.hl-*` and mirrored by `HIGHLIGHT_COLORS` in [`src/lib/promptHtml.ts`](src/lib/promptHtml.ts) (that file is the source of truth — it is what the editor writes and what the sanitiser allows):

| Class | Fill |
|---|---|
| `hl-yellow` | `rgba(250, 204, 21, 0.32)` |
| `hl-green` | `rgba(34, 197, 94, 0.32)` |
| `hl-blue` | `rgba(59, 130, 246, 0.32)` |
| `hl-purple` | `rgba(168, 85, 247, 0.32)` |
| `hl-pink` | `rgba(244, 63, 94, 0.32)` |

This is the **only** place in the system where colour carries no system-assigned meaning, and it does not breach the Semantic-Only Rule: the meaning is assigned by the *author of the prompt*, the same way it is in a highlighter pen. The rule forbids the designer decorating; it does not forbid the user annotating.

Three constraints hold it in place: it applies to **rich body text only** (the Prompt Library editor, detail card and public share page, and the Tasks editor and read-only view — one shared `RichPromptEditor`), one shared alpha so the five read as one family, and `color: inherit` — the UA sheet paints `<mark>` black-on-yellow, which is illegible on every surface in this app. Never reach for these hues for chrome, status or charts.

## 3. Typography

**Display / Body / Label Font:** Google Sans (both `--font-sans` and `--font-mono` map to it), fallback system stack.

**Character:** One family carries everything — headings, data, labels, code. There is no display/body pairing; a product this dense would only be made noisier by type contrast. Weight and `tabular-nums` do the work that a second family would.

### Hierarchy
- **Instrument** (700, `text-5xl` → `sm:text-6xl` / 48–60px, `tabular-nums`): The **single** sanctioned oversized number — the live clock on the time-tracking page ([`applications/time-tracking/page.tsx`](src/app/(main)/applications/time-tracking/page.tsx)), read from across a desk. This is the one exception to the "no oversized display type" Don't; it earns it because the timer *is* the page's reason to exist, not decoration. `tabular-nums` does the alignment (in this project `font-mono` also maps to Google Sans, so the mono class is cosmetic here — the numeric feature is what matters). Do **not** cite this step to justify another big number: outside the timer, the only other step above `Display` is `Earnings` below, and it was argued for separately.
- **Page title** (700, `text-2xl` / 24px, `tracking-tight`): The `<h1>` every page under `(main)/` opens with, followed by one `text-sm text-zinc-400` line of description. It is the **only** 700-weight step and the only place `tracking-tight` appears; a page's primary action sits to its right on the same row, not below it. Do not restyle it per page — the console's pages are recognisably the same object, and that starts at the header.
- **Earnings** (600, `text-3xl` / 30px, `tabular-nums`, `tracking-tight`, `leading-none`): The **second** sanctioned step above `Display`, and the last — one agent's own pay, on the CA salary surfaces only ([`SalarySummaryCard`](src/components/salary/SalarySummaryCard.tsx) and the `Overview` headline in [`dashboard/salary/page.tsx`](src/app/(main)/ca-portal/dashboard/salary/page.tsx)). It earns the step on the same grounds as `Instrument`: this figure *is* those surfaces' reason to exist — the question that used to require asking someone for a spreadsheet — and it is the one number on the screen a person has a material stake in. **One size, both places.** It previously ran `text-3xl` on the card and `text-4xl` on the page, which is the failure this step exists to prevent: the same number at two sizes reads as hero-metric instinct rather than a decision. Like `Instrument`, do **not** cite this step to justify a third big number; everywhere else `Display` remains the ceiling.
- **Display** (600, `text-2xl` / 24px, `tabular-nums`): Stat and hero numbers in summary tiles. Always tabular. Same size as Page title, distinguished by weight and by never carrying prose.
- **Title** (600, `text-lg` / 18px): Dialog titles, card titles, section headers.
- **Body** (500, `text-sm` / 14px, line-height 1.5): The default — set on `body`, inherited nearly everywhere. Prose caps at 65–75ch; data and tables may run denser.
- **Label** (500, `text-xs` / 12px, `text-zinc-400`): Field labels sit above inputs (`mb-1`); meta and captions.
- **Meta** (400–500, `text-[11px]`, `text-zinc-400`): The second line of a dense two-line row and the smallest step that may carry real content — a timestamp under a message bubble, the host + groups + date line under a resource name. Facts on it are `·`-separated with an `aria-hidden` separator, numbers are `tabular-nums`, and an identifier on it takes `font-mono`. **Never stack `opacity` on it**; at this size Ink Secondary is already the floor.
- **Eyebrow** (600, `11px`, uppercase, `letter-spacing: 0.06em`, low opacity): Sidebar section headers only (`.sidebar-section-header`) — a deliberate, single-use brand device, not a per-section scaffold.
- **Code** (500, `text-xs`, `font-mono`, `tabular-nums`): IDs and codes (CR0001). Dense captions drop to `text-[10px]` / `text-[8px]` (avatar fallbacks).

### Named Rules
**The Tabular Rule.** Every count, amount, and metric uses `tabular-nums`; every code or ID (CR0001) uses `font-mono text-xs`. Numbers must align in columns — always.

**The One-Family Rule.** Google Sans carries the entire UI. Never introduce a display or accent typeface; hierarchy comes from weight, size, and color, never from a second family.

## 4. Elevation

This system uses **no drop shadows** for interface depth. Elevation is built entirely from **translucent white overlays layered on the dark ground, edged with hairline white borders** — the "soft, layered" look that distinguishes the app. The only shadow-like effect in the whole system is the `backdrop-filter: blur(2px)` behind a full-screen network overlay; it is an exception, not a pattern.

### Overlay Vocabulary
The surface recipe, reused for kanban columns, list rows, and panels:
- **Panel / column background** (`rgba(255,255,255,0.025)`): The base interior surface.
- **Panel / column border** (`rgba(255,255,255,0.07)`): Its hairline edge.
- **List-item background** (`rgba(255,255,255,0.04)`): A row resting on a panel.
- **List-item left accent** (`rgba(255,255,255,0.14)`, `border-l-2`): The compact row's leading edge inside kanban columns.
- **Hover surface** (`rgba(255,255,255,0.055)`) → **Active surface** (`rgba(255,255,255,0.08)`): State on interactive surfaces.

Card radius is `rounded-xl`; controls and rows are `rounded-md` / `rounded-lg`; chips and dots are `rounded-full`. `--radius` is `0.625rem` (10px).

### Z-Index Scale
Stacking is a **named semantic scale**, declared in `globals.css` and consumed via `var(--z-*)` (Tailwind `z-[var(--z-banner)]`) — never an arbitrary number. Three app-level layers sit *above* shadcn's own overlays (dialog / popover / sheet at Tailwind `z-50`):
- **`--z-overlay` (50):** dropdowns, popovers, dialogs — matches Tailwind `z-50`.
- **`--z-banner` (60):** persistent app banners (update-download / update-available) — above the overlays.
- **`--z-toast` (70):** transient toasts — the top layer, above the banner.

### Named Rules
**The No-Shadow Rule.** Depth comes from a lighter overlay and a hairline border, never from a `box-shadow`. If a surface needs to lift, raise its white overlay opacity — do not add a shadow.

**The Hairline Rule.** Every border is a single hairline: `#2a2a2a` on opaque surfaces, `rgba(255,255,255,0.07)` on overlays. No heavy dividers, no double borders.

**The Named-Layer Rule.** Stacking order is expressed with the `--z-*` scale (`--z-overlay` < `--z-banner` < `--z-toast`), never a literal like `z-[9999]`. A raw magic z-index is drift — replace it with the layer whose name matches its role.

## 5. Components

**Only** shadcn/ui primitives from `src/components/ui/`. Never introduce another component library or hand-roll a primitive that already exists there; add new ones with `npx shadcn@latest add <name>`. Icons are **only** `@tabler/icons-react` and `lucide-react`. Images are **only** `Avatar` / `AvatarImage` / `AvatarFallback` — never a raw `<img>`. Every mutation `toast`s its outcome via `sonner` (`toast.success` / `toast.error`) — with one narrow exception: a **high-frequency mutation whose result is already visible in place** toasts failures only (see the satellite shell's message send). The rule exists because CRUD results happen off-screen; it is not a licence to fire a toast every few seconds.

**The Avatar Seed Rule.** Every fallback avatar is derived from **`displayName`** (`getAvatarColor(displayName || 'User')` + `getInitials(displayName)`), exactly as `AppLayout` and `NavUser` do it. `getAvatarColor` **hashes** the string it is given, so seeding from any other value — a full name, an email, a nickname in form state — changes both the initials *and* the colour, and the same person appears as two different avatars across screens. Display a fuller name as *text* if the surface calls for it, but always seed the avatar from `displayName`. What the rule actually protects is that **one identity hashes to one colour everywhere**; on a record that has no `displayName` field at all (Growth Tracking's accounts have only `handle` — see `AccountAvatar` in [`growthUi.tsx`](src/components/growth/growthUi.tsx)), seed from that record's own stable identity instead. The failure mode to avoid is the same either way: seeding from something that can change (a caption, a form draft) makes the same entity render as two different avatars.

**A ring on an avatar is a status, never a decoration.** A creator's face is the densest identifier the product has, and in a ~90px calendar cell it is the *only* one — so the one modifier that survives there is a ring. `CreatorChip`'s `overtime` prop draws `ring-2 ring-orange-400` (status-orange, which already means overtime/cover across CA Portal) with a `ring-offset` against the surface so adjacent faces in a dense row stay separable. Two conditions on using it: the meaning must appear as **visible text beside the row** (`+2 OT`, `2 overtime`) — the Semantic-Only Rule means a ring nobody can decode is a coloured pixel encoding nothing — and the ringed items sort **last** in a truncating list, so an overflow `+N` hides the exception rather than the norm.

**The ring states the category, never its consequence.** `CreatorChip`'s hover is the account's name and nothing else. A marked account means "overtime", but whether overtime is *paid* depends on the rest of the shift — a fact the chip cannot see — and the title asserted "no extra pay" for both cases, which was false on a shift where every account is overtime and therefore paid. A ring is worn by one item; the sentence explaining it belongs to the row, which knows the context. This generalises: **if a per-item marker has to explain itself, it is explaining something the item does not know.**

### Brand logo
- **The default business logo is [`/logo/HQ2.webp`](src/public/logo/HQ2.webp)** — the full lockup (cyan `uu` mark + white wordmark), 1374×868, transparent ground. Use it wherever a surface shows the business's own identity: public pages, external skins, mastheads, login and hand-off cards. **It is the master, not a derivative** — the `HQ2.png` it was converted from has been removed, because the WebP is *lossless* and 17 KB against that PNG's 38 KB. A replacement lockup ships as a lossless WebP under the same name; do not reintroduce a parallel PNG for the same artwork.
- **It is white-inked, so it only sits on a dark ground.** There is no light-ground variant; a surface that needs one has to commission it rather than filtering this file.
- **Always pass `width={1374} height={868}`** alongside the Tailwind height (`h-10 w-auto`). A raster logo given only a height reserves no width and shifts the header as it decodes — the ratio has to be known before the bytes land.
- **The legacy SVGs remain valid in their existing roles, not as the default.** `bluu_uu.svg` is the compact **mark** (collapsed sidebar, button icons, favicons) — HQ2 is a lockup and does not shrink to 16–20px. `bluu_long.svg` is the older horizontal wordmark; it is still in place across the internal console and is not worth a sweeping swap, but **new** surfaces take HQ2.
- Images are otherwise `Avatar` only (below) — the logo is the standing exception, and it is a plain `<img>` rather than `next/image` on public pages, where the optimizer buys nothing for a single fixed asset.

### Buttons
- **Shape:** `rounded-md` / `rounded-lg`.
- **Primary:** shadcn `default` variant; the global `.btn-primary` is Action Blue (`#3b82f6`), padding `8px 16px`, hover `#2563eb`.
- **Variants:** `outline`, `secondary`, `ghost`, `destructive`, `link`; sizes `xs` / `sm` / `default` / `lg` / `icon*`. Inline table/card actions use `size="sm"` or `size="xs"` with `h-6` / `h-7 text-xs`.
- **Destructive:** `variant="destructive"` or `text-destructive`.
- **Motion:** icon/text buttons `text-zinc-500 hover:text-zinc-300 transition-colors`; 120ms ease-out globally.
- **`ToggleGroup`/`Toggle` selection needs an override.** shadcn's `outline` variant paints both `:hover` and `data-[state=on]` with the same `bg-accent`, so a selected segment is indistinguishable from a hovered one — under the 3:1 floor WCAG 1.4.11 sets for a state indicator. Force the on-state to the filled Action Blue Deep (`data-[state=on]:bg-[#2563eb]! data-[state=on]:text-white!` — the trailing `!` beats the primitive's own same-specificity rule), never the tint-only `#3b82f6`. Growth Tracking's `SEGMENT_ITEM_CLASS` ([`growthUi.tsx`](src/components/growth/growthUi.tsx)) is the reference.

### Badges & Status
- **Badges:** `variant="secondary"` for counts, `variant="destructive"` for alerts ("3 over 30d").
- **Status pill:** `rounded-full px-2 py-0.5 text-xs font-medium` span, colored from `STATUS_COLORS` (the `-400` text / `/10` fill triad).
- **Status dot:** `inline-block w-2 h-2 rounded-full` + `STATUS_DOT[status]` — the compact indicator in dense lists.
- **Attribute chip:** `rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[11px] font-medium text-zinc-300` — a free-form label a record *carries* (a resource's types) as opposed to a state it is *in*. **Greyscale, always.** A status has a closed vocabulary and a meaning per value, so it earns a hue from `campaignTracking.ts`; an open-ended label has neither, and colouring it is decoration wearing a status pill's clothes. Square-ish (`rounded-md`) rather than `rounded-full` so the two are never confused at a glance.
- **Template-token chip:** a `<code>` on the overlay recipe — `rounded bg-white/[0.08] px-1 py-0.5 font-mono text-xs text-zinc-300` — marking a value interpolated at runtime inside otherwise literal copy (the automated-notification templates on `/admin-portal/notifications`). Greyscale by design: a placeholder is not a state, so it takes no hue.

### Inputs / Fields
- **Style:** the shared `inputClass` — `w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-500`. `Select` / `SelectTrigger` match with `bg-zinc-800 border-zinc-700`.
- **Focus:** `focus:outline-none focus:border-zinc-500` (border shift, no glow).
- **Error:** `.form-input.error` → `border-color: #ef4444`. Native date/time inputs add `[color-scheme:dark]`.
- **Labels:** `text-xs text-zinc-400` above the input (`mb-1`).

### Cards / Containers
- **Corner:** `rounded-xl`. **Background:** Surface (`#171717`) or the white-overlay recipe. **Shadow:** none (see Elevation). **Border:** hairline.
- **The overlay recipe has one definition: `SURFACE` in [`src/lib/surfaces.ts`](src/lib/surfaces.ts)** (`border border-white/[0.07] bg-white/[0.025]`), with `HAIRLINE` for a bare divider and `SURFACE_INTERACTIVE` for a panel that is itself a control (hover/active overlay steps plus the standard focus ring). Compose it — `cn('rounded-xl p-5', SURFACE)` — and keep radius and padding at the call site: a panel and a popover header are the same *material* at different sizes, and a component taking both as props is a `div` with a worse name. These two values were hand-typed at roughly two dozen sites on the salary and shift surfaces alone, and the same "card" had already drifted to `0.02` and `0.03` in neighbouring elements with nothing recording which was intended.
- **Padding:** shadcn `Card` ships `py-6`/`px-6`; dashboard widgets tighten to `py-4` + `px-4` (`<Card className="gap-3 py-4">`, headers/content `px-4`).
- **Optional follow-up to an action is a prompt card, not a modal.** [`InvitePromptCard`](src/app/(main)/creator-portal/model-submissions/components/InvitePromptCard.tsx), raised when an application is approved, is the reference. It is for a small question the user *may* answer now or later ("Email {name} their onboarding link?"), never for one that blocks progress — that is still a `Dialog`.
  - **Placement: top-right, below the top bar** — `fixed top-[4.5rem] right-4` (the 56px `h-14` top bar + the 16px gutter), on `--z-banner`, `w-[min(24rem,calc(100vw-2rem))]`, entering with `slide-in-from-top-2` in 120ms. See The Corner Rule below.
  - **Material:** opaque Surface (`#171717`) + hairline, not the overlay recipe — it floats over live content (a photo grid, here) that would bleed through translucent text.
  - **It never takes focus.** `role="dialog"` + `aria-modal="false"` with a labelled title and description, so a reviewer working through a run of records keeps their place and answers when they choose.
  - **Anatomy:** a quiet icon tile, a one-line question as the title, one line on what the action does (and what it undoes, e.g. "the previous link stops working"), then a ghost *Not now*, the primary action, and a close ✕. One card at a time: a newer prompt replaces the older one rather than stacking.

**The Corner Rule.** The two right-hand corners have fixed jobs, and nothing swaps them:
- **Bottom-right is system feedback** — Sonner toasts ("Welcome email sent", "Could not save"). It reports what *already happened*, dismisses itself, and asks for nothing (an *Undo* is the one sanctioned action, because it reverses the thing being reported).
- **Top-right, below the top bar, is a waiting question** — the non-intrusive prompt card above. It stays until answered or dismissed.

Mixing them is the failure the rule prevents: a prompt that needs an answer, queued among messages that time out, reads as one more toast and gets ignored — and a toast stacking over a prompt hides the buttons someone was about to press. Anything new that asks for input without blocking goes top-right; anything that only reports goes bottom-right.

### Navigation
- **Style:** the 260px `.sidebar` on `#000000`, collapsing to 68px (`width 250ms ease-out`). Nav items are 14px/500, `rounded` 4px; hover raises to the hover overlay, `.active` uses the active overlay + `font-weight 600`. Section headers are the uppercase 11px eyebrow. Every internal page renders inside `AppLayout` (sidebar + top bar + boot gating) — never build a bespoke shell.
- **Page icons are lucide**, mapped by name in `ICON_MAP` in [`src/components/PageIcon.tsx`](src/components/PageIcon.tsx) — the one place the `icon` string on a `PageDef`/`TeamspaceDef` is resolved, shared by the sidebar and `/admin-portal/sharing`. Render them with `<PageIcon name={page.icon ?? undefined} />`; never re-map icon names locally, or a page added to `definitions.ts` renders in one surface and not the other. The one escape hatch is `SVG_ICONS` — brand marks with no lucide equivalent (currently OF Manager's `/Icons/onlyfans.svg`), rendered through `next/image` at `size-4`, exactly as the sidebar logo already is. Add to it only for a real third-party brand; anything expressible in lucide belongs in `ICON_MAP`.
- **Platform marks outside the page-icon system follow the same principle.** Growth Tracking's `PlatformIcon` ([`growthUi.tsx`](src/components/growth/growthUi.tsx)) renders Facebook/X as raster marks (`/Icons/icons8-facebook.webp`, `/Icons/icons8-x.webp`) through `next/image`, not `ICON_MAP` — it isn't a `PageDef` icon, but the reasoning is identical to `SVG_ICONS`: a real third-party brand mark reads better as its own asset than as Tabler's generic interpretation. The platform stays **greyscale** (the marks are baked to zinc-400 in the file, not `currentColor`-able) — brand colour here would be decoration, not state; hue is reserved for direction-of-travel (green/red deltas) and the one Action Blue voice.

#### The satellite-window shell (OF Manager, GoLogin)

`AppLayout` is the shell for every **in-app page**. The one sanctioned exception is a surface that owns its own Electron window — `/of-manager` and `/gologin` — where a sidebar and top bar would be navigation to nowhere. Its chrome is the two-pane messaging shell instead:

- **Full-bleed, never scrolling as a page — and never sized in `vw`/`vh`.** The ground is one `fixed inset-0 overflow-hidden` box and every surface below it is `h-full`/`w-full`; each pane owns its own `overflow-y-auto`. A `h-screen w-screen` shell self-oscillates against Windows' space-consuming scrollbars — see [onlyfans-crm.md § The window](documentation/onlyfans-crm.md#the-window) for the loop in full. This is a hard rule, not a preference.
- **Left rail on Sidebar** (`w-[340px]`, hairline right border) so the window still reads as part of the console; the content pane sits on Canvas. The rail is a fixed width with no breakpoint, which holds because `openSatelliteWindow` gives every satellite a **900px `minWidth`** ([`electron/main.js`](electron/main.js)) — the two panes are never squeezed. A caller that passes a smaller `minWidth` (the clamp floor is 360) would break this layout; don't, or add a single-pane mode first.
- **The third pane is opt-in.** The fan context panel (`w-[300px]`, hairline left border, on Sidebar like the rail) is toggled from the thread header and defaults **closed** — at the 900px minimum, three panes leave the thread under 280px. Any future pane in this window inherits that rule: the reading surface is what the window is for, and a pane that squeezes it must be the operator's choice.
- **Section title is the eyebrow** (11px/600, uppercase, `0.06em`) — the same device the sidebar uses for section headers, and the only place the window names itself. It is an `<h2>`; the open thread's fan name is the window's `<h1>`.
- **Filter chips** are `rounded-full px-2.5 py-1 text-xs`: the selected chip is a **filled Action Blue Deep** (`#2563eb`, white ink — see §2, filled blue never uses `#3b82f6`), the rest ride the hover/active overlay recipe. Each carries `aria-pressed`.
- **Selected chat row = three cues, never one.** An overlay-only selected row (`bg-white/[0.08]` on the rail) measures **1.25:1** against an unselected one and ~1.1:1 against a hovered one — invisible. Selection is the Action Blue **tint** (`bg-[#3b82f6]/15`), the fan name stepping to `text-white font-semibold` (unselected rows sit at `font-medium text-zinc-300`), and `aria-current`. Hover stays on the overlay recipe, so hue separates selection from hover.
- **Message bubbles** are the overlay recipe (`bg-white/[0.04]` + `border-white/[0.07]`, `rounded-xl`) for the fan; our own messages take an Action Blue tint (`/15` fill, `/30` border) because "who said this" is the one distinction the surface exists to encode. Width is `max-w-[min(75%,34rem)]` — the percentage alone runs past 120ch once the window is wide. Timestamps are `text-[11px]` `tabular-nums` **zinc-400** (the One De-emphasis Rule; zinc-500 fails on every ground here).
- **The thread is a live region.** The scroll container is `role="log"` with `aria-live="polite"`, dropped to `off` while an older page loads so paging back through history doesn't read thirty messages aloud. Both text controls carry an `aria-label` — a placeholder is not a name.
- **No success toast per message.** DESIGN's "every mutation toasts" rule is for CRUD, where the result is off-screen; here the bubble landing in the thread *is* the confirmation, and a toast every few seconds trains the operator to ignore the failure toasts that matter. Failures toast, successes don't.
- **One place holds unsent text.** A failed send removes its optimistic bubble and hands the draft back to the composer. Never do both — a red bubble plus a refilled composer shows the same message twice and the bubble never clears. The same rule covers the reply target: it belongs to the draft, and the bubble's Reply is an *event* into the composer, not a second copy of the state.
- **Per-message actions are one menu trigger, revealed on hover and on focus.** Not a row of inline buttons: four affordances across several hundred bubbles is DOM in the heaviest container here, and the trigger must reveal on `focus-visible` too or the actions are keyboard-unreachable. It sits on the *outside* edge of its bubble so it never covers text. Colour and opacity only — a `filter` re-rasterises the bubble on every hover, the same defect the chat rows were fixed for.
- **A keyboard cursor is DOM focus, not a second selection state.** `j`/`k` move focus between rows and `Enter` activates; the ring is `focus-visible:ring-2 ring-inset` Action Blue. Do not build a parallel "cursor" in React state — the browser already scrolls focus into view, and a cursor that also *opened* the row here would fire a billed API call per keystroke.

This is a shell, not a new visual language: colours, overlays, hairlines, radii, motion and the empty-state line are all unchanged. A second satellite window should reuse this shell rather than invent a third.

**GoLogin uses a single-pane variant.** `/gologin`'s profile console has no second entity to justify a right pane, so it renders only the left rail's chrome — eyebrow section title, hairline rules, the overlay recipe, filter chips — without the two-pane split. A future single-purpose satellite window follows GoLogin's variant; a window with a genuine second entity (a thread + its context, a list + its detail) follows OF Manager's two-pane form.

Its management surfaces (2026-09-30) add four conventions worth reusing:

- **A header action exists only for someone who can use it.** Refresh, then the outline administrative actions (Members, Sharing), then the **one filled** action (New profile, `#2563eb`) last, at the edge the eye ends on. A button that answers "you don't have permission" should not have rendered.
- **A row's secondary actions are one always-visible `⋯` menu** at the end of the action lane — never hover-revealed on a list whose primary control (Launch) is already always visible. The personal action (Pin) is first and for everyone; capability-gated items follow; the one destructive item is last, separated, `variant="destructive"`, and **disabled with its reason in the label** (`Delete (in use)`) rather than hidden. **A menu that would hold one item is not a menu** — for a reader with no management capability the trigger becomes the item itself (a pin toggle, filled when on, `aria-pressed`).
- **Coverage across a multi-selection is one pill, filled only at "all".** When the reader selects several people and each row states how many of them hold the item, the pill reads `Shared` (filled Action Blue Deep — the one state worth the accent), `2 of 3` (neutral `bg-white/[0.08]` count) or `Not shared` (the quiet default). One click evens it out. Access that arrives by another route is an attribute chip beside it (`via REPOST`), never folded into the pill. **The pill states what is; the verb states what a click does** — it appears beside the pill on hover and focus, and is in the control's accessible name, because a state pill on a `2 of 3` row cannot say that the click shares with all three. Every such change toasts with an **Undo** scoped to the people it landed on.
- **A list never reorders under the reader's own action.** Any ordering that depends on live state (live-first, members-first) is a snapshot taken when *the listing* changes — search, filter, refresh — not when the reader clicks. A row that jumps the instant it is clicked puts the next click on a different row, and on this surface that is a different live account. The acted-on row gains its state chip in place and moves on the next refresh.
- **A window whose first render waits on an outside service shows one connecting screen, not a skeleton relay.** The GoLogin window's first load is several sequential calls to GoLogin (session, seat, then a profile walk that can take many seconds); three layout skeletons flashing in turn read as a page assembling itself. `ConnectingScreen` is the sanctioned exception to "skeleton shaped to the layout": centred, the **service's own mark** in an overlay-recipe tile (the wait is theirs, not ours), one title ("Connecting to GoLogin…"), one Ink-Secondary stage line that states *what* is being waited on and, past ~6s, *why* it is slow, and the house `.loader` (exempt from reduced motion). It is for the **first** render only — a refresh keeps content on screen and spins its own button.
- **A control that grants access says to whom, before the click.** Where adding something to a container shares it (a live-shared folder), every picker for that container shows who it reaches and names who *gains* access as the selection changes — attention orange, one line, directly under the choice.
- **Read-only facts beside editable ones say why they are fixed.** The Edit profile sheet's fingerprint is a `dl` on the overlay recipe under a `Lock` + "Fixed at creation" line and one sentence of reason — not disabled inputs, which read as "you lack permission" rather than "this must not change". The Save bar appears only while something differs.

### The faceted index (Resources)

`/applications/apps-resources` is the reference for a **browse-and-open collection** — a list whose task is "find the one I need and open it", not "audit a table". When the surface is a directory rather than a ledger, build this shape instead of reaching for `Table`. The layout is `grid lg:grid-cols-[12rem_minmax(0,1fr)] gap-x-10`: a facet rail, then the index.

- **A filter rail, not pill rows.** Vertical facet groups in the 12rem column ([`FilterRail.tsx`](src/app/(main)/applications/apps-resources/components/FilterRail.tsx)): each row a label plus a right-aligned `tabular-nums` count, each group headed by a plain `text-xs font-medium text-zinc-400` label — **not** the sidebar eyebrow, which stays a single-use device. Selection is the Action Blue **tint** (`/15`) plus `font-semibold text-white`; unselected rows sit at `text-zinc-400` and hover to the overlay, so hue separates selection from hover exactly as it does on the satellite shell's chat rows. Every facet carries `aria-pressed`. The rail is `lg:sticky lg:top-4` and folds into a `Popover` below `lg`, triggered by a button showing the active-filter count.
- **Counts are faceted, or they are lies.** Each facet is counted against every *other* active filter, so the number beside it is what clicking it will actually produce. Implement it by running the same predicate with that one facet cleared. A count taken over the whole collection leads people into empty lists and is worse than showing no count at all.
- **Rows are two lines, and the whole row is one target.** Line one is the name at `font-medium text-white` plus any state marks; line two is the Meta step (see § Typography). If a row's name and one of its fields point at the same destination, only the row is a link — two hit areas for one target is a table habit, not an affordance.
- **Show the identity of a link, not its address.** A truncated URL is a column of noise; the **host** (`docs.google.com`) is the fact the reader wants, with the full URL on `title` for anyone who needs it.
- **Section rails, not sticky headers.** A section is headed by a `font-mono text-xs font-semibold text-zinc-400` marker, a hairline rule (`h-px bg-white/[0.07]`) filling the width, and a right-aligned count. No sticky mechanics, so it can never fight the layout's own scroll container.
- **Sort for retrieval, and let a section carry the state.** Pinned first, then A–Z under letter rails — a known name is found by position, which a `lastEditedTime` sort never allows. This is also what makes a pin worth having: pinning **promotes the row into a Pinned section** rather than lighting an icon in a column. When a search suppresses the sections, the row must show the mark inline instead — state may not simply vanish because its container did.
- **Row actions crossfade with the row's own trailing content**, in one lane, on `:hover` **and** `:focus-within`. The lane takes a `min-w` equal to the action cluster, so nothing shifts, no long value runs underneath it, and the lane is never dead space. Omitting `:focus-within` makes the actions keyboard-unreachable — the same rule as the satellite shell's per-message menu.
- **Gate affordances, don't duplicate surfaces.** Readers and managers see one page; what a viewer may do is decided per row, and a row outside a manager's write scope renders a spacer so the action lane stays one column. There is no second "management" screen for the same collection.

**A second instance: the employee registry** (`/admin-portal/user-management`). Same rail, same two-line rows, same crossfading action lane — it is the shape a roster of people wants, and it replaced a card grid. Two additions the pattern did not have before, both reusable:

- **Sections are a derived closed vocabulary, not an alphabet.** `userStage()` ([`userAccess.ts`](src/lib/userAccess.ts); hues in [`userStatus.ts`](src/components/admin/user-management/userStatus.ts)) collapses the raw access fields into `Not set up` / `Active` / `No access` / `Archived`, each **borrowing its hue from `STATUS_COLORS`** exactly as `disputeStatus.ts` does. The `NOT SET UP` rail sits first, which is how a chase queue lives *inside* an index instead of becoming its own destination. Derive a stage this way rather than sectioning on a raw enum. **The exception to the default gets the chip:** a freelancer's row carries a greyscale *Freelancer* attribute chip and its end date in the meta line; an employee's row carries nothing.
- **Selection is a second target in the leading slot, and it is not permanent chrome.** The avatar crossfades to a checkbox on `:hover`, on `:focus-within`, and whenever a selection is already under way; a bulk action bar then appears on `--z-banner`. A resting list stays a list of *people* rather than a column of controls, and the keyboard path is the same reveal the action lane already uses. Selecting and opening are different intents, so they are allowed to be two targets — the "one row, one target" rule is about two hit areas pointing at the *same* destination.

- **A status pill can be the control (Tasks).** On [`TaskCard`](src/app/(main)/applications/apps-tasks/components/TaskCard.tsx) the status chip carries a chevron and opens a menu of the statuses *that kind* of record has — the most frequent action never opens a dialog. Its hues are borrowed from `STATUS_COLORS` via `taskStatus.ts`, and the whole card is one `inset-0` open-target beneath it. "Overdue", "No day set" and a clock-out question due today are the only other coloured words, because each encodes a state; the kind chip stays a greyscale attribute chip.
- **One card, two boards (Tasks).** When managers and workers share a collection, keep one card and change what the columns *mean*: the assignee's are **when** (Due now / Next 7 days / Later), the admin's are **status**, beside a rail of people showing load and lateness. Work that recurs gets its own raised band above either board, titled at the Title step — the panel fill **without** its border, since the cards inside carry their own; an item that is on today is lifted by overlay (`bg-white/[0.08]`, `border-white/20`), never by a hue.

### The coverage grid (Shift Calendar)

`/ca-portal/shift-calendar` is the reference for **a week grid whose rows are the things that need covering**, as opposed to Shift Management's rows of the people doing the covering. See [ca-salary.md §14](documentation/ca-salary.md).

- **Rows are accounts, cells are the people on them** — one line per shift (face, first name, window), so the grid is read by *who*. Agents are **greyscale**: Schedule hues each agent, which across forty rows becomes a rainbow. The viewer's own line is the one Action Blue mark (`bg-action-blue/[0.08]` + inset ring, the name reading *You*).
- **A 24-hour strip under the lines states what is missing**, and the hours are also written (*6h uncovered*) because a bar alone is not accessible. Covered is `white/45`, uncovered orange. **Orange only while it can still be acted on**: a gap in the past drops to neutral, so the grid never shouts about history.
- **A shift that crosses midnight says which edge** (*until 06:00* / *from 22:00*) rather than repeating the full window on both days.
- **Editor affordances are an opt-in layer.** For `shift-management` holders a cell is a click target and carries a hover/focus-revealed `+` button (the keyboard route); for everyone else the same cells are inert.
- The page band above the grid is the attention-band recipe: static orange dot, counts what needs a look, offers *Show them*, and states its own empty (*Nothing needs a look.*).

### The decision queue (Disputes)

The CA dashboard's **Sale Disputes** column and the All-disputes dialog behind it are the reference for a **queue of decisions** — a list whose task is "rule on each of these", as opposed to the faceted index's "find the one I need" or a table's "audit the column". When the reader's job on every row is *approve or reject*, build this shape rather than a table with an actions column. *(This lived at `/ca-portal/disputes` until 2026-09-18; that route is now a redirect onto the dashboard. Everything below is unchanged by the move.)*

- **The verdict is on the row, not behind a menu.** Approve and Reject sit in the row's trailing lane, always visible on the open list. An `⋯` popover costs three interactions for the page's only job. Approve is the affirmative outline (`border-green-500/30 bg-green-500/10 text-green-400`); Reject is a ghost in `text-red-400` — the asymmetry weights the affirmative path and halves the colour mass. Never `text-green-700` / `text-red-600`: those are light-mode inks and fail on the near-black ground.
- **A destructive verdict opens its reason in place**, in a bar on the overlay recipe directly under the row it belongs to — never a modal, never a squeezed inline input in the action lane. `Esc` cancels, `Enter` confirms, and a failed write keeps both the row and the typed reason.
- **The argument is shown, not truncated.** The comment is the whole basis of the decision, so it renders in full at `text-sm text-zinc-400`, capped at 70ch. A 15-character preview behind a `HoverCard` hides the deciding fact and is unreachable by keyboard.
- **Rows carry no hover fill.** Nothing about the row is clickable — the buttons are — so the row must not borrow the interactive overlay step. Separation is a `divide-white/[0.07]` hairline.
- **The same component renders the resolved list**, with the action lane swapped for the outcome pill. Two components for one list is how the two drift apart.
- **A multi-stage record shows one derived status, not its raw enums.** A dispute carries `CaApproval` + `AdminApproval` + an unassigned sentinel; the reader wants *where is this*. [`disputeStatus.ts`](src/components/disputes/disputeStatus.ts) collapses them into one closed vocabulary (Awaiting CA review / Awaiting admin / Declined by CA / Approved / Overturned by admin / Rejected by admin) and **borrows each hue from `STATUS_COLORS`** rather than typing a new one — orange waits on a person, blue is moving, green/red are outcomes. Any other two-stage approval record should derive its stage the same way.
- **When a decision stops needing a second reviewer, the second reviewer's queue becomes an audit feed.** Since 2026-10-19 the holder's approval moves the sale, so CA Admin's dispute queue was retired and folded into Sales as [`DisputeMovesFeed`](src/components/ca-admin/DisputeMovesFeed.tsx) — the reference for **"what just happened, and was it right?"**: one row per decision, newest first, under day rails in the reader's zone; line one is the change itself (*holder → filer*, an `ArrowRight` between two `PersonTag`s) with who decided and a relative stamp; line two is the argument in full; a Meta line only for what needs reading (a partial move in orange, an overturn in red). The whole row opens the record via an `inset-0` overlay; the one corrective action (**Overturn**) sits `relative` on the row and opens a *required* reason bar in place. A reversed row **stays**, its amount struck through and the overturn named, so a second admin is not left wondering where a move went. It never paginates — the newest rows, then a link that puts the ledger on the matching view. The archive is a **view of the ledger** (Sales → *Disputed*, an Outcome pill per sale that opens the claim), not a second table.
- **A reviewer who rules the same way on many rows gets a selection, not a repetition.** Where a bulk verdict exists (CA Admin → Sales' move bar), it carries a leading checkbox column and a bulk bar above it; the agent-facing queue does not, because ruling on one sale at a time is that page's whole job. Four rules make the bar safe: it **reserves its height at zero selection** (a bar that appears on the first tick shoves the row the reviewer was aiming at out from under the cursor); selection is **derived against the rows currently on screen**, so a page or filter change cannot carry an invisible id into the next action; a selected row shows **two cues** — the checked box and the Action Blue tint — with hover left on the neutral overlay so hue separates the two states; and the bar is offered **only where every row takes the same two verdicts**, never on a list whose actions vary per row. The checked box needs the explicit Action Blue override (§2's `--primary` issue), or selection reads as disabled.
- **The paginated foot states the truth it has.** `Showing 12 of 47` beside the pagination when there is more than one page, `47 disputes` when there isn't — never a computed range that assumes the server's page size.
- **A queue narrow enough to sit beside the page has a second, compact form — and it is a row, not a card.** [`SaleDisputesPanel`](src/components/disputes/SaleDisputesPanel.tsx) runs the same queue in a 23rem column: two lines (amount + creator chip; filer + short date) and an `icon-sm` tick/cross lane. Four rules make the compression honest rather than lossy:
  - **It rests on the panel at the list-item overlay step** (`bg-white/[0.04]` → `hover:0.055`), never with a border of its own. A bordered card inside a bordered panel is a nested card, and at 23rem the two frames eat most of the width they enclose.
  - **The whole row opens the full record**, through an `inset-0` overlay button with the verdict lane `relative` above it. Making the text block a button *beside* the lane leaves a dead strip under the buttons and another in the gap, on a row that is 46px tall. The detail dialog carries the fan, the exact time in the reader's zone, the reviewer and the argument in full — the four facts the column drops — and it offers the **same** two verdicts on the same terms, because a reviewer who opened a dispute to read the argument should not be sent back out to press a 28px tick.
  - **The compact form never becomes the only form.** The column shows the first four and links the remainder into the dialog by count (`3 more waiting`); it does not paginate, filter or sort. A column that grew those controls would be the page again, in a third of the width.
  - **The reason bar is shared, not re-implemented** — one [`RejectReasonBar`](src/components/disputes/disputeUi.tsx) with a `layout="stack"` variant for the column. Three copies is how one of them loses `Esc`.
- **A queue also has to report what happened to *your* filings, and the word carries the outcome, not the hue.** `Approved — moving to your report` / `Rejected by an admin`, at `text-[11px]` in the matching `-400` ink, dismissible for 14 days into `localStorage`. Same pattern and same reasoning as `LeaveBalanceCard`'s decision pills: green and red at 11px on a dimmed screen is not a distinction someone should have to make about whether they were paid.
- **An automated verdict shows its reasons on the row.** The Onboarding page's **Inbox** (`/creator-portal/onboarding`) logs every email the rules filter handled. Each row carries a Meta line, `Why:` followed by the filter's reasons `·`-separated, on **every** row the filter judged, not only the held ones and not behind a disclosure. A filter nobody can see into is a filter nobody can trust or tune. The default view is the rows a person must act on (*Needs a look*), and outcome pills borrow `STATUS_COLORS` hues: green done, orange waits on a person, red failed, zinc inert.

### The metric roster (Growth Tracking)

`/smm-portal/smm-growth-tracking` is the reference for a **roster of things each carrying its own trend** — a collection whose task is "which of these is moving, and which one do I open". Reach for it when every item has a headline number and a history, and the items differ enough in magnitude that one shared axis would flatten most of them into the baseline. It is the third shape beside the faceted index ("find the one I need") and the decision queue ("rule on each of these").

- **Per-item scale beats a shared axis.** Give each item its own sparkline on its own scale rather than overlaying every series on one chart. A field of lines needs a re-basing mode to stay readable, turns into a rainbow the moment you colour it, and degrades further as the collection grows; a card is legible at any magnitude, and the headline figure beside it is what states the magnitude. Comparison then belongs to the ranked figures and to an interrupt band (below), not to overlapping traces.
- **The whole card is the open target — and when it gains a second control, it becomes an overlay button, not a nested one.** Growth Tracking's cards now carry a pin star, and a button cannot contain a button, so the card is a plain surface with an `inset-0` overlay button that opens the item, the star `relative` above it, and the content between `pointer-events-none` (any tooltip that lived on that content moves onto the overlay). The whole card stays the open target with no dead strip around the star — the same construction as `SaleDisputesPanel`'s compact rows. A secondary per-card action reveals on hover **and** `:focus-within`, and stays visible while it describes a state (pinned = the Action Blue fill, as on the Resources page).
- **A card with no other interactive element inside it *is* the control** — the "one row, one target" rule, applied to a grid. (This is the opposite call from a table row, where `role="button"` on a `<tr>` overrides `row`, orphans the cells and takes the sortable headers' column associations with them, and where a `box-shadow` focus ring is never painted under `border-collapse: collapse`.) Cards sit on the overlay recipe, so they take the overlay hover steps rather than a `brightness` nudge.
- **Grid, not a fixed column count.** `repeat(auto-fill, minmax(min(100%, 250px), 1fr))`. The `min(100%, …)` is what stops a card overflowing its container on a narrow window.
- **A standing stat row is range-independent on purpose.** The tiles above the roster answer "how big is this operation" and are read *before* a filter is chosen; if their meaning changed with the chips below them, the same glance would mean something different every time. Filters and ranges belong to the collection, not to its summary. Do not sum across units that are not the same unit — two totals are more useful than one meaningless one. **A tile may name a thing rather than count one** ("Biggest Mover", "Fastest Growing"), and when it does the Display-step figure stays on the *metric* with the identity on the Meta line beneath it — a row whose big text is sometimes a name and sometimes a number does not scan as a row. Derive it from the same function the surfaces below use, so a tile and the collection can never disagree. **One sanctioned exception: a page whose entire surface is governed by a period picker** (OnlyFans Analytics) — there the tiles follow the *period*, because a "this month" tile above a "last 6 months" page answers a question nobody asked. They still never follow the roster *selection*.
- **An interrupt band earns a hue and no motion.** A strip above the roster naming the few items worth acting on right now takes the *attention needed* tint (`bg-orange-500/[0.06]`, `border-orange-500/20`) and an orange dot — **static**. A pulse looping forever on a console people sit in front of for eight hours trains them to stop seeing it, and a gradient carrying no state is exactly what the Semantic-Only Rule forbids. The band is loud relative to the greyscale grid below it, which is all it needs to be.
- **When a threshold decides whether a band appears at all, put the threshold on the band.** An empty band and an over-full one are then fixed in the same glance instead of hunting for a setting, and the band must render its own empty state rather than vanishing — a control whose surface disappears as you drag it reads as broken. State the resulting count beside it.
- **The band ignores the collection's filters, deliberately.** Its job is to interrupt with something the reader was *not* already looking at; one that only reported inside the current filter could never do that. Any badge repeating the band's signal on a card must use the **same** threshold, so the two never disagree.
- **The detail is a panel, and the thing that forces it wider is a component, not an amount of content.** This bullet previously read "a detail this substantial is a page, not a sheet", on the grounds that an item's detail had grown a five-column sortable table and a table does not fit 512px. That was the wrong conclusion drawn from a true observation: what had outgrown the panel was **the table**, not the detail. Replacing it with a strip per row — one row, one line of text, one figure, one sparkline — put the whole detail back inside a panel, and bought back the thing a full-page detail costs and cannot return: **the collection stays on screen behind it**, so opening an item is a peek rather than a departure and moving between items does not bounce through an overview you never left. So: reach for a panel first, and when something inside it genuinely cannot fit, redesign *that component* at panel width before you promote the whole detail to a page. Go full-width only for a detail whose content is irreducibly wide — a real matrix, a diff, a timeline that must be read across.
- **A detail inside a detail opens in place, not in a second panel — and not as a second level of the first.** Two stacked Radix dialogs mean two overlays darkening the canvas twice, two focus traps, and an `Esc` that only dismisses the top one. Replacing the panel's contents instead avoids all three and is still wrong for a detail that belongs to a list: **the list is the context for every number in it**, so a detail that covers it turns comparing two items into a round trip with nothing on screen in between. Expand the item's own card (`Accordion type="single" collapsible`, so one is open at a time and the surface never becomes a page of stacked detail), and keep the item's summary in the header while it is open — repeating the opening line is the accordion convention, it holds the header at a predictable height instead of reflowing everything below on each open, and it keeps the item's own text selectable outside the trigger button. Reserve the full panel for an item that arrived *alone*, where there is no list to preserve and the width buys something the card cannot hold.
- **Show all of a small metric set instead of a picker that reveals one.** A segmented control above a list, re-keying every row to one chosen metric, is the reflex — and it is the wrong trade whenever the whole set fits on one line of the row. Five figures on a 16px line cost less space than the control does, and they remove a decision the reader did not want to make. Reach for the picker only when the set is too large or too wide to show at once. **When the numbers come from an outside platform, borrow that platform's own glyphs and their order** — the reader already has that layout memorised, so the figures land without a label being read. Each glyph is then `aria-hidden` with the metric named in `sr-only` text, because a heart means nothing read aloud; and a metric the source reports inconsistently renders `—`, never `0`.
- **A control that appears to change nothing has picked the wrong target.** If a window, filter or scope both *selects* the items and *measures* them, check whether the two cancel out: a 7-day window over a list already cut to the last 7 days makes "change over 7 days" identical to each item's lifetime total, and the control reads as broken. Pick one job — usually measurement, since it keeps the collection whole and comparable — and let the figures move.
- **A trend mark on a cumulative measure must draw the rate, not the total.** The "figure + delta + sparkline" idiom assumes a series that can go both ways. On a measure that only ever rises — cumulative engagement, lifetime spend, total sessions — a trace of the total is the same shape on every item that ever worked, and a sparkline normalised to its own min/max makes +3 and +1,600 draw an identical full-height climb: the card's largest band then contradicts its own headline. Draw the per-interval **rate** instead, zero-based, so the mark rises while the thing is happening and decays to nothing when it stops — and state that rate's current value beside the line, in words, so the mark is not decoration. Divide by the interval rather than plotting raw increments whenever the sampling is uneven, or the longest gap draws as a spike. This is the shape half of the test the colour bullet above applies; run both.
- **An expandable card's open state must outrank every hover state, in a cue hover cannot imitate.** Hover washes composite on top of the item's own ground, so a rest of `0.025` plus a hover of `0.03` renders brighter than an "open" step of `0.04` — the open card ends up the dimmest thing in the list, and identical `hover:` / `open:` border values leave nothing to break the tie. Raise the open background above the composited hover ceiling **and** give open the Action Blue edge: an open card is the current selection, which is precisely the job the accent exists for.
- **An item card and the detail it opens are one component, and the expansion carries no chart.** The card's own sparkline is the trend; the expansion states the record — every reading, with the moment it was taken. A charting instance per open card in a scrolling list is precisely the cost a hand-drawn sparkline exists to avoid, and the log is the same truth in the form that survives at that size.
- **Reuse a card's construction one level down, but re-decide its colour.** A nested collection (an item's children) should be read with the same eye movement as the parent roster — same bands, same order, same figure-then-shape rhythm — so the reader learns one card, not two. **The hue does not transfer automatically.** The roster's green/red works because a follower count genuinely falls; carried onto a *cumulative* measure it is green on every card every day, and a hue that never varies encodes nothing, which is what the Semantic-Only Rule exists to stop. Spend the nested card's colour on whatever actually varies at that level instead, and leave the trace greyscale. Ask what the hue distinguishes before you copy it down.
- **Measure a child item on its own clock, not the parent's.** A window sized for the parent's cadence (follower counts that move by the day: `1d · 3d · 7d · 30d`) is the wrong axis for children that do all their moving in their first day or two (posts read every 6–12 hours) — it clips their rise or holds a single reading. Growth Tracking's post cards therefore always cover a post's whole tracked life ("since tracked"), and the window control moved onto the one section it still scopes. Put a control beside what it actually changes.
- **A compact copy on the home page is the same card, compressed — not a new design.** The Growth widget keeps `AccountCard`'s three bands in order (identity with state marks, figure with change, own-scale sparkline), steps the figure down to 16px and the line to 24px, drops the category line and the range picker (one fixed window, stated in the header), and renders rows on the list-item overlay step inside the widget card rather than as cards within a card.
- **Never invent a value for a gap.** A missing reading is absent, not zero: charting a zero draws a cliff to the axis and reads as a collapse that never happened. A delta with fewer than two readings renders `—`, not `0` — "we have not measured this" and "this did not change" are different facts, and a `0` meaning the first is a lie the reader cannot detect. A single-point sparkline draws a dashed hairline rather than a flat line implying a measurement.

### The sales board (Chatter Analytics)

[`SalesBoard.tsx`](src/components/analytics/SalesBoard.tsx) is the reference for **a ranked list of people by one money figure, which every member of the list can see**. It replaced two shapes on 2026-10-14 — the anonymous benchmark strip and the admin's coverage roster — when coverage turned out to carry no signal and sales became the page's one question.

- **One list, one order, one scale.** Every agent on one ranked list by gross; each row draws PPV + tips (the validated `SALE_KIND_COLORS`) as one bar, and **every bar shares the leader's scale**, so the gaps between people read before any figure does. A per-row scale would make every bar full and say nothing. A $0 agent is a row with an empty track, never a missing row.
- **Columns: rank · agent · bar · gross · detail.** Rank is a quiet `zinc-400` numeral (no medals, no podium); gross is the row's figure (`15px` semibold, tabular) with sales made beneath; the detail column carries gross per clocked hour, accounts and the change against the comparison period. Below 640px the bar and detail drop under the name and the header row is replaced by a one-line legend.
- **Change is an arrow, a word for screen readers, and a hue only at the ends:** `green-400` up, `orange-400` down, *level* and *new this period* in grey. Growth from an empty period is never a percentage.
- **"You" is the one Action Blue mark** — the viewer's row takes the `action-blue/[0.08]` wash with an inset `/30` ring and a *You* chip, the same "current selection" reading the benchmark strip's dot had (the One Voice Rule).
- **Admin additions stay quiet.** Rows become links (overlay steps, inset focus ring) to the report; an agent with flags gets a static severity dot beside the name with a screen-reader count — the flags themselves stay in *What needs a look* at the bottom of the page. Archived BuddyX chatters linked to nobody sit unranked under a hairline, with a sentence saying why.
- **The team band above it is one composed surface, not a tile row:** the team's gross at `text-3xl`, the change and the comparison period in words, the PPV/tips split bar with its figures, and the team's sales by day beside it.

### The evidence timeline (Chatter Analytics report, admin)

[`ShiftTimeline.tsx`](src/components/analytics/ShiftTimeline.tsx) is admin-only and describes what was **measured**, never a conclusion about a person. The report it sits in leads with sales (by day, by account as a sequential-hue bar list on a shared scale, and per shift in the table), then the flags, then the shifts.

- **The evidence timeline stacks lanes on one time axis** so cause can be lined up against effect: Bluu state in the timer's own `STATE_CONFIG` palette over a dashed outline of the scheduled shift; BuddyX online per hour (archive, to the 5 Nov 2026 cutover) in the single sequential hue at full strength, the share drawn as **height** (opacity would need a ~0.78 floor to keep a barely-online hour at 3:1, leaving no range); keys per minute in greyscale (√-scaled); flagged stretches (orange = machine-regular, yellow = modifier-only, zinc = unchanged screen); captures as dots, an unchanged one ringed. Each lane is `role="img"` with its own summary label.
- **"Not measured" is drawn, never zeroed.** An hour with no hourly data in the BuddyX archive is a dashed `zinc-500` outline (3.7:1), and the lane is left out for a shift the archive does not cover; a minute with no input data is empty, and a lane with none at all says so in words. Same rule as the metric roster: a gap drawn as zero reads as a collapse that never happened.
- **A run of identical screenshots folds into one tile** — *"14 identical captures"*, 10:15–13:45 — because the run is the finding and fourteen copies would bury the rest of the strip.
- **Tables open on the whole row**, at the overlay steps (`0.055` hover, `0.08` press); the link or button inside stays the keyboard route and stops propagation. The sticky name cell paints its wash as a `before:` overlay.
- **The timeline's findings are also text** — a *Flagged stretches* list under the lanes with exact times, because hover titles reach neither a keyboard nor a screen reader.
- Agents never see a flag.

### Freshness and attention on synced data

- **[`SyncFreshness`](src/components/onlymonster/SyncFreshness.tsx) → [`DataFreshness`](src/components/onlymonster/DataFreshness.tsx) sits in the page header:** *"Updated 13:01 · next 21:01"* at the Meta step in the viewer's zone, the exact time in `title`. **Passive everywhere except the two sales pages** — CA Admin → Sales and the Sales Report add an icon-only ghost refresh (`aria-label="Refresh sales from OnlyMonster"`): while it runs the label reads *"Syncing from OnlyMonster… about a minute"* (`aria-live`), the icon spins (`.activity-spinner`) and **the figures stay in place — never a skeleton**; the outcome is a toast (*updated* · *already up to date* · *a sync is already running*). A failed last run turns the label status-orange and says what is on screen instead (*"Last sync failed · showing data from 13:01"*). **Stale is not empty.** (The BuddyX-era `SyncStatus` and its refresh button were retired with BuddyX.)
- **Attention-band vocabulary** (CA Admin → Sales): sales held **off the shift schedule**, BuddyX-era sales from an unlinked chatter, the OnlyMonster unassigned reasons, unassigned tips (*"N claimed, awaiting you"*) and PPVs, moved sales the source has since re-credited (*"Bluu's assignment stands"*), stale dispute locks, possible duplicates, $0 sales, sales held by an archived agent, and rows that vanished inside a finalised month. Same recipe as every band — attention tint, static dot, each line names its rows and offers its way in (*Show them* narrows the ledger to exactly those rows, with a *Back to the ledger* control naming the focus), and the band states its own empty (*"Nothing needs a look."*). See [buddyx.md §5b](documentation/buddyx.md).
- **A detected mismatch carries its own fix on the row.** CA Admin → Sales reads *Held by* against an **On shift** column; an off-schedule row says so in words (*Off schedule*, orange dot, a faint `orange-500/[0.035]` row wash) and, when one agent was on shift, offers **Move to {agent}** as an attention-outline button (`border-orange-500/30 bg-orange-500/10 text-orange-300`) ahead of the ghost *Reassign* — one click, a recorded reason, and an **Undo** toast, because the finding already names the answer. A fix that needs a judgement (two agents on shift) falls back to the dialog, pre-filled.
- **A row that differs from its source system says so, and why — [`SaleHolderNote`](src/components/salary/SaleHolderNote.tsx).** Bluu Backend is the source of truth for who holds a sale, so a ledger row that disagrees with BuddyX is normal but never silent. One component renders it on the admin ledger and the agent's report: a `rounded-full` pill naming the cause in words (*Moved by dispute* / *Reassigned by admin*) in `STATUS_COLORS` blue (information), *· BuddyX changed since* / *· Schedule changed since* in orange (attention), *· BuddyX agrees* / *· Schedule agrees* in grey. A sale the sync credited to the agent on shift instead of BuddyX's chatter is not a move: it gets a grey *Assigned by shift* pill with a `CalendarClock` icon where moves carry `ArrowLeftRight` — the icon says *moved* vs *credited by the schedule*, and the words say it too. The pill is a focusable button whose tooltip says who BuddyX credits, who Bluu holds it on, and that pay follows Bluu. The admin ledger shows the BuddyX attribution as its own column beside *Held by*, so the two can be read across without hovering.
- **One pair of attribution sentences is copy of record**, rendered by `InfoTip` ([`analyticsUi.tsx`](src/components/analytics/analyticsUi.tsx)), one constant each: `LEDGER_TIPS_ATTRIBUTION` / `LEDGER_PPV_ATTRIBUTION` describe Bluu's ledger — every sale credited to the agent on shift, a PPV included; unassigned when nobody was scheduled, BuddyX's pick before the 6 Nov 2026 cutover — on the Sales Report, CA Admin → Sales, the dispute dialog and Chatter Analytics (whose revenue is the ledger's). BuddyX's own "assigned to the sender" sentences were retired with it; never describe a source's attribution on a ledger surface.
- **Every money figure says whether it is gross or net, with a tag — and the tag is the label.** [`BasisTag`](src/components/analytics/analyticsUi.tsx) renders `GROSS` (filled chip), `NET` (outlined) or `AS REPORTED` (dashed — a figure whose basis the source never states, e.g. link revenue), greyscale because it is an attribute, not a state, and different in form as well as word so two figures read apart before either tag is read. The split is on hover. It sits beside the figure's name on tiles (`KpiTile` `basis`), facts (`Fact` `basis`), card figures, section titles and column headers, and **the word is never repeated in that name** — *Earnings by source* `NET`, never *Net earnings by source* `NET`, never *Earnings (net)*. Prose and chart tooltips, which have no room for a chip, carry the word instead (*Subscriptions (net)*). A reader reconciling against OnlyFans must never have to guess which number they are looking at.
  - **Everywhere money is shown, one grammar** — OnlyFans / Fan / Chatter Analytics, the fan report and directory, the Sales Report, the salary dashboard and its day table, CA Admin → Sales / Overview / Salaries, and both dispute dialogs. A name that only restated the basis loses the word (*Gross revenue* → *Revenue* `GROSS`, *Net sales* → *Sales* `NET`), and **a column whose only name was its basis is headed by the tag alone** (the ledger's `GROSS` · `NET`). The old *"· gross"* suffix on headings and the per-row *"gross"* under a figure are gone; the heading's tag covers its rows.
  - **Tag money, never a ratio.** A share, margin or percentage reads the same at either basis (Whale share, Payroll share), so it carries no tag. A rate of money (gross per clocked hour) does.
  - **Ledger net is not a fixed 80%.** Pay surfaces net at CA Admin → Rates' deduction, so their `NET` tags pass `note={LEDGER_NET_NOTE}` instead of the OnlyFans-statement sentence. Where a header already carries a hint (a `HintedLabel` or a `title`), the tag passes `note=""` so one tooltip speaks, not two.
  - Prose keeps the word: page subtitles (*"Amounts are gross; net is…"*), KPI meta lines (*"$420 net"*), toasts and summary sentences. **A page that offers both bases does it with one Gross / Net `ToggleGroup` in the header** (`SEGMENT` on-state), never a per-figure switch: every money figure on the page follows it and its tag and headings change with it, while a figure of unstated basis stays put. OnlyFans Analytics is the reference, and opens on **Net** because that is the figure OnlyFans itself shows.
- **A fan with no name renders its OnlyFans id** in `font-mono` — never "Unknown". With `linkToReport` (the viewer has Fan Analytics) either form opens the fan's report; without it the id links to the OnlyFans profile.
- **Chart hues** for these surfaces live in [`chartColors.ts`](src/lib/analytics/chartColors.ts): tips `#00a86f` / PPV `#4176f6`, and subscriptions `#cb7f00` / tips / messages for the source mix — steps of the `DONUT_COLORS` family, validated on the dark card (2026-10-07). A tip is the same green on every chart.

### The fan report and the fan picker (Fan Analytics, custom wizards)

[`FanReportView`](src/app/(main)/ca-portal/fan-analytics/[fanKey]/FanReportView.tsx) is the reference for **one record whose identity can be corrected in place**. See [fan-base.md](documentation/fan-base.md).

- **The name is the page title and the one editable thing on it.** A ghost *Rename* / *Name this fan* beside the `<h1>` swaps the title for an inline input (Enter saves, Esc cancels) — never a dialog.
- **Provenance is always visible, in words, under the title.** A manual name wears a blue `rounded-full` pill (*Set manually*, `STATUS_COLORS` blue = information) with who and when, and the way back names what it returns to (*Revert to "Mike" (from customs)*). An automatic name wears a greyscale attribute chip (*From customs* / *From BuddyX* / *From Infloww*) and one sentence on why (*Used on 3 of 5 customs.*). A nameless fan shows the id in mono as the title and says what naming it does.
- **Money owed is red, money given up is orange.** Unpaid customs read `text-red-400` (owed); abandoned ones `text-orange-400` (attention), with "archived before amounts were kept" stated rather than invented as $0.
- **A handle-only fan is an attention band, not an error** — the orange recipe, the reason in one sentence, and (for an admin) the fix inline.
- **The wizard's fan step is search-first.** [`FanPicker`](src/components/fans/FanPicker.tsx) opens on a `Command` list of the fan base; picking a fan collapses it to a one-line summary with *Change*. A fan without a name leaves the name field empty with an orange helper (*the name you enter becomes their name*), and Next stays disabled — the requirement is stated before the button refuses, never after.



`ca-portal/admin` → Overview is the reference for **one measure across two entities at once** — here gross revenue by agent *and* by creator. Reach for it when the interesting fact is the intersection rather than either total, and when both margins are small enough to stay on one screen (roughly a dozen rows by a dozen columns; past that, fold the tail into an `N more` column and rank it in a list underneath).

- **One scale for the whole grid, never per row.** Normalising each row to its own maximum makes every row's best cell look identical and destroys the down-the-column read — which is the read a matrix exists for. State the scale in the section's meta line so nobody has to infer it.
- **Shade the cell; do not bar it.** The app's magnitude idiom elsewhere is a bar behind the row ([the sales report's `By creator` list](src/components/salary/SalesReport.tsx)), and it stays right for any row wide enough to hold one. A matrix column is ~80px, where a proportional bar becomes a two-pixel sliver sitting beside a right-aligned number — an encoding nobody reads and a stray mark beside every figure. A tint carries the same ordering at any cell size. **This does not breach the Semantic-Only Rule**: the only thing the tint encodes is the value. Ramp it with `color-mix(in oklab, var(--action-blue) N%, transparent)` — the token, not a hex — from a small floor (so the smallest real figure still reads as present) to well short of opaque (so white text keeps its contrast on the darkest cell). Keep the ramp translucent, or the cell's own background paints over the row's hover wash and hovering goes patchy.
- **Absent and zero are different, and must look different.** No intersection at all renders `—` on an untinted cell; a real figure that nets to zero renders the figure. Inventing a zero for a gap is the same lie the metric roster warns about.
- **The row-label column is sticky.** The grid scrolls sideways at the 1024px window floor, and a matrix whose row labels scroll away is unreadable. A sticky cell needs an opaque ground to cover the cells passing under it, which means it cannot *also* show the row's translucent hover wash — paint that wash as a `before:` overlay on the sticky cell and lift its content with `relative`.
- **Compact figures in the grid, exact figures at the edges.** `formatUsdCompact` keeps ten columns on screen but is explicitly not for anything anyone reconciles, so the cell carries the exact amount in its `title` and `aria-label`, and the two columns people actually reconcile against — the row total and the ranked list below — are never rounded.

### The triage dashboard (Shift Management → Overview)

`/admin-portal/shift-management` is the reference for an **operations page whose first question is "is anything wrong, and with whom?"** — the fifth shape beside the index, the queue, the roster and the matrix. It replaced seven equal tabs that each asked for the employee again.

- **Lead with the queue, not with figures.** A one-sentence status line (live counts in the timer's `STATE_CONFIG` hues, each with its word), then **Needs attention** as the focal panel, then the picture (the today timeline), then the period (a 7-day panel in a 20rem right rail, and the per-person table full width). No hero-metric tile row: the period figures are a `dl` of label + Meta line + right-aligned `tabular-nums` value.
- **Queue lines are the compact decision-queue row**, grouped under section rails (*Right now* · *Records to review*). A static severity dot (red failure · orange waits on a person · yellow review — borrowed from `STATUS_DOT`) with an `sr-only` word; *name · reason* on line one, a Meta line with the times on line two. The whole row opens the person at the right section via an `inset-0` overlay button; the verb and a **Dismiss for me** ✕ crossfade in on `:hover`/`:focus-within`. Dismissal toasts with **Undo** and is per admin — the panel says how many are hidden and can show them again. Empty is one line plus one Meta line of context, with a green dot; never a box.
- **A live bar draws only what the server knows.** On the today timeline the scheduled window is a dashed outline (red-tinted and labelled *Missed* when missed, labelled *On leave* when approved); closed sessions are filled per state; a session with no event log is a grey hatch, never "worked"; an open session is a neutral `white/20` span with the current state's hue only from its last non-working transition. "Now" is a single `white/60` hairline — not Action Blue, which is selection. Every row's track is `role="img"` with a full sentence label, and the right column says the state in words.
- **The person is chosen once, in a sheet.** Any name anywhere on the page opens the **person sheet** (`sm:max-w-[min(60rem,calc(100vw-4rem))]`): avatar + name + live state as the header, a `line` tab strip, sections lazy-loaded. One `Tabs` root spans header and body so triggers stay wired to their panels; the panel, not the first tab, takes opening focus. Existing full-page components are reused in an `embedded` mode (no heading, no person picker) rather than rewritten.
- **Roster-wide operations live in Settings, per-person ones in the sheet.** Bulk screenshot delete and the leave table are Settings; one person's leave, overrides and screenshots are their sheet.

### Loading & Empty States
- **Loading:** shadcn `Skeleton` shaped to the final layout (`<Skeleton className="h-64 rounded-xl" />`), never a bare spinner mid-layout. "Shaped to the layout" means the real thing — a two-line row skeletons as two bars of the right widths, and a facet rail as a stack of rail-height blocks — so nothing jumps when the data lands. Async home widgets gate boot via `useBootPhase('home-<name>', isLoading)`.
- **Reloading a stale session:** the boot `LoadingScreen`, painted *before* the reload, never a white flash or a frozen page that suddenly blanks. A refresh after sleep or a long hide is a re-boot, and it looks like one — the same black loader from teardown through the new page's boot. Prefer doing it unseen (while the window is unfocused).
- **Empty:** a single quiet line — `text-sm text-zinc-400` ("Nothing outstanding.", "None") — never an illustration, and never wrapped in a bordered box. A box drawn around one sentence is a container pretending there is content in it. *(`text-muted-foreground` reads `#9f9fa9` and is a third grey for the same role — see the One-Grey Rule in §2. Use Ink Secondary.)*
- **Empty because of a filter is a different state from empty because there is nothing.** "No resources are shared with your group yet" is a fact; "Nothing matches these filters" is a dead end, and it must carry its own way out — an inline control that clears the filters and names what is behind them ("Clear them to see all 47"). Same one quiet line, one more verb in it.
- **A client-side lazy window needs no indicator.** When the next page is already in memory, it arrives in the same frame; a spinner on the sentinel is theatre for work that isn't happening. Render the sentinel as a bare `h-px` and let the count line below carry the state ("Showing 24 of 61").
- **Navigating between pages:** [`NavigationProgress`](src/components/NavigationProgress.tsx), and nothing else. A `<Link>` transition keeps the current page mounted and interactive until the next one is ready, so on a slow connection a click looks like a dead app — and an Electron window has no tab spinner to say otherwise. The escalation is deliberately reluctant: **nothing under 400ms** (most navigations land in under 200ms, and a bar that flashes on every click makes a fast app look slow), then a **2px Action Blue hairline** across the top on `--z-banner`, trickling toward 90% and never reaching 100 on its own — only the commit finishes it, so the bar never promises an arrival it does not control. Past that it earns **one quiet `text-xs text-zinc-400` line** in an overlay pill ("Still loading — slow connection", or a `WifiOff` variant when offline), and if the navigation cannot be rescued at all, a `size="xs"` **Reload** button. Never a spinner in the layout, never a modal, and never a bar with no way out of it. The indicator is inked `#3b82f6` in-component for the same reason OF Manager's Send button is — shadcn's `--primary` resolves to near-white here (see §2).

### The notification tray

The top-bar tray ([`NotificationTray.tsx`](src/components/NotificationTray.tsx)) is chrome an operator sits beside all day, so its personality is rationed accordingly: **one** authored beat, and it fires on arrivals only.

- **One mark, two facts.** A leading `size-2` dot carries the notification's **type** as hue and its **read state** as treatment — filled with a `0 0 0 3px hue/15` ring while unread, dropped to `opacity: 0.3` with the ring closed once read (200ms, in place). This is what makes *Mark all read* feel like something happened: every ring in the list fades out together and nothing moves. The old 4px full-height colour stripe is gone — it violated the no-decorative-side-stripe Don't.
- **Hues come from `NOTIFICATION_TYPE_DOT`** in [`notificationTypeBadge.ts`](src/lib/notificationTypeBadge.ts) — the `-400` semantic steps, the single source for a notification's colour on a dark ground. **Import it; never re-map a type to a hex inline.** Its sibling `NOTIFICATION_TYPE_BADGE` is the *light-chip* map for the admin surfaces (`-600` inks) and must not be used on the tray.
- **Unread rests at `bg-white/[0.025]`**, one overlay step *below* the hover value — resting at the hover value makes hover invisible on unread rows and makes every read row look unread under the cursor.
- **The unread badge is status-red filled with near-black ink** (`#f87171` / `#0A0A0A`, 7.2:1). White on `#f87171` measures 2.6:1 and fails outright — the same rule as the portal's `ACCENT_BTN`. Red rather than the strictly-semantic "pending" orange because a count badge is platform chrome first; every OS trains that shape to mean red.
- **The bell strike** (`.notification-bell-strike`, 420ms, ±9°, origin at the bell's crown) is the one authored moment: it swings when a notification *arrives* while the app is open — never on open, never on click, and never on the cold-start delivery, which the tray swallows deliberately. `.notification-badge-in` lands the count with it; `.notification-tray-in` is popover chrome, not an effect. All three declare their final state as the base style.
- **Day labels are sticky** inside the 480px scroll area, and relative stamps re-tick off one shared clock while the panel is open — a tray left open on a second monitor used to freeze at "5m ago" for the rest of the shift.
- **Row clicks do not toast on success** (the dot dimming is the confirmation, and this is a per-row action — the same high-frequency exception the satellite shell's send takes). *Mark all read* and *Clear read* do toast, with the real count.

### Stepped Flows (onboarding)

Multi-step first-run flows use one shared chrome — `src/app/(main)/onboarding/_components/OnboardingCard.tsx` — so every step is the same object with different contents. Never hand-roll a step card.

- **Ground & surface:** the login photo ground (`/backgrounds/2_blur.png`) over `bg-background`, with the card **opaque** at Surface `#171717` + hairline border, `rounded-xl`. No shadows. The translucent overlay recipe is *not* used for the card here — it assumes the near-black canvas behind it, and over a photo it drops body text under 4.5:1. Interior surfaces inside the card still use the overlay recipe normally.
- **Page lock:** the flow never scrolls as a page. The shell is `fixed inset-0` (out of flow, so it adds no document height), a mounted effect pins `html`/`body` to `overflow: hidden`, and the card is `max-h-full` and a flex column (header/footer `shrink-0`, body `min-h-0 flex-1`) so a long step scrolls inside its own body. Bounding only the shell is not enough — sibling content elsewhere in the layout still grows the document. Never size a step's scroll area with a `vh` calc; guessing the chrome height is what leaves dead space under the card.
- **Progress rail:** one `size-1.5` dot per step, left of the header, and **no rail at all for a flow of one step** (a freelancer's name form). Behind → `bg-white/45`; current → Action Blue with `ring-4 ring-[#3b82f6]/15` (the One Voice Rule — current selection); ahead → `bg-white/12`. Color transitions only (120ms); never animate dot size or position. The rail is `aria-hidden` with a **single** `sr-only` line ("Step 3 of 6: Screen capture") beside it — labelling every dot made a screen reader recite the whole flow on each page.
- **Identity strip:** the signed-in user's name + `Avatar` (`size="sm"`, `aria-hidden`) on the right of the header, hairline-separated from the body. A step that presents identity in its own heading passes `identity="none"` rather than rendering a second avatar.
- **Actions:** `Back` is `variant="ghost"` (`text-zinc-400`), forward is the primary `Button` and takes `flex-1`. Long steps pass a `footer` so the actions pin below the scroll area instead of riding to the bottom of a long form.

**The completion moment** (`/onboarding/done`) is the **one place in the app that celebrates**, and the only sanctioned exception to the 120ms motion budget. A new hire crosses it once, ever. Its vocabulary lives in `globals.css` as `.onboard-seal` / `.onboard-tick` / `.onboard-rise` / `.onboard-pending`:

- A green success seal scales in (380ms), then the lucide `Check` **draws along its own path** via `stroke-dashoffset` — the icon set stays pure; no bespoke SVG is introduced.
- Content rises 6px into place on a 60–80ms stagger. The whole sequence completes inside **~660ms** and nothing bounces, slides far, or loops.
- Every base style is the **final** state, so the screen is correct if the animation never runs, and `prefers-reduced-motion` zeroes all of it (including closing the tick's `stroke-dashoffset`).
- `.onboard-pending` is the sole looping animation: a 2.4s opacity pulse on the single status dot that is genuinely in progress. It encodes state — it is not decoration.

**Do not extend this vocabulary to other screens.** Its scarcity is the entire point; a second celebration makes the first one furniture.

### Signature Component: Tinted Summary Cards + Kanban
The `OverviewTab` in `custom-requests/page.tsx` is the reference look for any dashboard. Three parts:

- **A. Summary tile row** — `grid grid-cols-2 lg:grid-cols-4 gap-4` of compact `Card`s (`gap-3 py-4`): a `CardDescription` label + a big `CardTitle text-2xl font-semibold tabular-nums` metric, optional `CardAction` badge. Body is either a top-3 ranked list (avatar + name + count Badge, then "+N more") or an inline donut (`ChartContainer` + `PieChart` with a centre `RechartsLabel` total).
- **B. Category-tinted section cards** — a `Card` whose border + wash + title hue encode its meaning: Completed → `border-green-500/30 bg-green-500/5` / `text-green-400`; Archived → orange; Customs → blue; Payments → red. Title `text-sm font-semibold`; `CardAction` holds a legend or an `outline` "Dismiss All" button.
- **C. Multi-column kanban** — a CSS-columns board (`columnWidth: "13rem"`, `columnCount: 4`, `columnGap: "0.75rem"`), so uneven columns pack tightly. Each column (`break-inside-avoid mb-3 rounded-xl p-2.5`) sits on the white-overlay surface, headed by a `size-4` avatar + truncated name + right-aligned count. Items are compact button-rows with a **left accent border** (`border-l-2`, `rgba(255,255,255,0.14)`), a `StatusDot`, a `font-mono text-xs` code, and an optional right-aligned amount, each `hover:brightness-110 active:scale-[0.98]` when clickable.

The throughline: **the card's tint tells you the category at a glance, the kanban groups by entity, and every leaf row is a dense, monospaced, tappable line.**

### Interaction / Motion
- Global 120ms ease-out transition on color/opacity for all interactive elements (`globals.css`).
- **Clickable rows have two idioms, chosen by whether the row has a fill of its own.** A row that sits on a surface (kanban items, tinted cards) uses `transition-all hover:brightness-110 active:scale-[0.98]`. A row that is **transparent on the canvas** steps through the overlay recipe instead — `hover:bg-white/[0.055]` → `active:bg-white/[0.08]` (§4) — because `brightness` on a transparent element changes nothing, and a `scale` on a full-bleed row drags any absolutely-positioned actions with it. Picking the wrong one is why a row can look inert under the cursor.
- **Focus is one ring, and it comes from `--ring`.** `focus-visible:ring-[3px] focus-visible:ring-ring/50`, plus `focus-visible:ring-inset` on rows, facets and any full-width element so the ring can't be clipped by the row's own rounding. This is exactly what every shadcn primitive already draws, so a hand-rolled control and a `Button` focus identically — before this they did not, and a single tab pass through a page changed the indicator's colour *and* its width depending on which kind of control you landed on.

  **`--ring` is `#93c5fd`, a light tint of Action Blue — not Action Blue itself, and the reason is arithmetic.** The 50% opacity is baked into 18 shadcn primitives, so the ring has to clear WCAG 1.4.11's 3:1 floor *after* that blend. On this app's near-black ground, stock shadcn's grey measures **1.99:1** (it failed on every control in the product), Action Blue at `/50` measures **2.15:1**, and `#93c5fd` measures **3.44:1** on the canvas and **3.19:1** on the sidebar. Keyboard focus still reads as the accent voice — it is the same hue — it is just light enough to survive being halved. Never remove the ring without replacing it with something equally visible, and never re-ink a focus ring in-component.
- **Reveal-on-hover must also reveal on `:focus-within`.** Anything hidden until hover is invisible to the keyboard otherwise. This applies to every hover-revealed action cluster in the app.
- Text links in dense lists: `hover:text-white hover:underline underline-offset-2`.
- Custom scrollbars are thin (6px) translucent-white, inherited globally — don't override.
- **Activity spinners keep spinning under `prefers-reduced-motion`.** The global block in `globals.css` freezes every animation on the page, so a spinner covering a real wait must claim the exemption or it reads as a hung app. `.loader` and `.network-modal-spinner` are whole spinner components; **`.activity-spinner` is a bare marker** for the inline lucide `Loader2Icon` in a button (a live scraper call, a save). Never `motion-reduce:animate-none` on a spinner — that opts *into* the freeze, which is backwards.
- **A ribbon draws in as one span, not as segments popping independently.** [`SessionWalkthroughDialog`](src/components/timesheet/SessionWalkthroughDialog.tsx)'s state ribbon (`.session-ribbon-draw`, 260ms ease-out, `scaleX` from a left `transform-origin`) wraps every segment in one element so the whole bar reads as a single span of time running forward on open, the same reasoning as the notification tray's beats: convey the one thing the object *is* (a duration), not decorate its arrival.

## 6. Do's and Don'ts

### Do:
- **Do** keep the canvas near-black (`#0A0A0A`) and let chrome recede — the data is the interface.
- **Do** build depth from the white-overlay recipe (`rgba(255,255,255,0.025)` bg / `0.07` border) plus hairline borders.
- **Do** pull every status/priority color from `campaignTracking.ts` and apply the `-400` text / `/10` fill / `/30` border triad.
- **Do** put `tabular-nums` on every count, amount, and metric, and `font-mono text-xs` on every code/ID (CR0001).
- **Do** use only `src/components/ui` components, only `@tabler/icons-react` / `lucide-react` icons, and only `Avatar` for images.
- **Do** shape `Skeleton`s to the final layout, write empty states as one quiet `text-zinc-400` line, and `toast` every mutation outcome.
- **Do** keep motion to 120ms transitions, and pick the right row idiom: the overlay steps for transparent rows, `hover:brightness-110 active:scale-[0.98]` for rows with their own fill.
- **Do** give a filtered-empty state a way out of itself, and reveal hover-only actions on `:focus-within` too.
- **Do** stack app surfaces with the `--z-*` scale (`--z-overlay` < `--z-banner` < `--z-toast`) via `var(--z-*)`.
- **Do** make it read like `custom-requests/page.tsx`. If it doesn't, reconcile.

### Don't:
- **Don't** add drop shadows for depth — raise the white overlay instead (The No-Shadow Rule).
- **Don't** use color as decoration; if a colored pixel doesn't encode state, category, or the one Action Blue voice, remove it (The Semantic-Only Rule).
- **Don't** hash a free-form string to a colour palette. Mapping an open-ended label — a type, a tag, an author — onto N hues *looks* semantic and encodes nothing: the hue is unlearnable, it changes if the string is edited, and N of them at once is a rainbow on a greyscale console. The Resources page shipped ten such hues and they were removed wholesale. Open-ended labels are Attribute chips; only a closed vocabulary with a meaning per value earns a hue, from `campaignTracking.ts`.
- **Don't** put a border around an empty state, a single sentence, or a lone control — a box implies contents.
- **Don't** hardcode a themeable hex — use the CSS variables / Tailwind tokens.
- **Don't** introduce another component library, hand-roll a primitive that exists in `src/components/ui`, or use icons outside `@tabler/icons-react` / `lucide-react`.
- **Don't** use a raw `<img>` — always `Avatar`.
- **Don't** reach for a modal first, drop a spinner into the middle of a layout, or ship an "illustration" empty state.
- **Don't** introduce a second font family, oversized display type (the only exceptions are the time-tracking `Instrument` step and the CA-salary `Earnings` step — see § Typography), gradient text/heros, or glassmorphism — this is not a marketing site.
- **Don't** use a colored side-stripe as a decorative accent; the only left-border in the system is the kanban row's functional `border-l-2` overlay edge.
- **Don't** reach for a magic `z-[9999]`; use the semantic `--z-*` layer whose name matches the role (The Named-Layer Rule).

## 7. Creator Portal (external skin) — "Deep Ink"

Everything above describes the **internal console** — the Electron app internal staff live in. The **creator portal** (`src/app/creator/`) is a separate surface: a Telegram Mini App for **external creators**, read almost entirely on a phone, usually to answer one question — *what do I owe, and is anything late?* This is an **authored divergence**, not drift, and as of the 2026-09 redesign it is a **Committed** colour surface, not a Restrained one: the ground itself is brand-tinted, and the brand azure carries structure (the time axis, below), not just accents. The audience and the question being asked are different enough from the console's operator-scanning-a-ledger posture to earn a different design system, not just a different accent hue.

**The skin is defined once, in code, in [`src/app/creator/theme.ts`](src/app/creator/theme.ts).** Import those tokens; never hardcode a portal color, gradient, badge map, or surface recipe inline. If the visual language changes, change `theme.ts` and this section together.

### The signature motif: the spine

The portal's dashboard and both list pages are organised around **one continuous vertical time axis** — [`components/Spine.tsx`](src/app/creator/components/Spine.tsx) — not a card grid. Work is pinned to it as nodes in the order it comes due: overdue above a lit "now" marker, then one graduation per upcoming day below. This is the structural answer to "what do I owe" — a creator reads position on the line, not a table of dates.

- **Every node is a shape *and* a hue, never hue alone.** Measured on this palette, `azure` against the AA-legal `ink2` is **1.14:1**, and `late` against `ink2` is **1.35:1** — nowhere near the 3:1 WCAG 1.4.11 requires of a state indicator. So urgency is drawn as a **filled vs. hollow node**, a **halo** on overdue items, and the accompanying **countdown word** ("2d late", "due today") — colour is the fourth cue, never the only one. This governs the tab bar's active state and the sidebar's selected row too (see below).
- **The runway.** Each work row carries a thin burn-down bar — [`components/WorkRow.tsx`](src/app/creator/components/WorkRow.tsx)'s `Runway` — showing how much of the item's window has elapsed, driven by `transform: scaleX()` (never `width`, which would relayout a live-updating list) and eased in `creator.css`'s `.pf-runway-fill`.
- **The completion seal is the portal's one authored motion moment.** A node fills, a ring expands once, the row recedes (`.pf-seal` / `.pf-ring` / `.pf-recede`, ~380–520ms, `cubic-bezier(0.22, 1, 0.36, 1)`, never a bounce). Paired with a Telegram `HapticFeedback` pulse where available ([`lib/haptics.ts`](src/app/creator/lib/haptics.ts) — every call is optional and silently absent on an older client; a garnish may never become a failure mode). Every animation's base style is its finished state, so a headless render or `prefers-reduced-motion` (which zeroes everything except a 1ms crossfade on the seal) is never wrong, only quiet. Do not extend this vocabulary to hover states or navigation — its scarcity is the point, exactly as the console reserves its own onboarding-completion vocabulary.

### Colour: Committed, not Restrained

- **The ground is brand-tinted ink, not neutral black.** `COLOR.void` / `ground` / `surface` / `raised` in `theme.ts` are derived from OKLCH at a low, constant chroma toward hue 250 — visibly the portal's own ground rather than the console's neutral near-black. Every contrast figure below was measured against this ramp, not estimated.
- **Bluu azure (`#00b8f5`, `COLOR.azure`, sampled from the logo) is still the one brand voice** — it marks the spine's "today" state, links, focus, the avatar fallback, and the single `PRIMARY_BTN` action — but it is no longer the *only* place colour appears, because urgency now has its own closed vocabulary.
- **Urgency is a four-value closed vocabulary — `URGENCY` in `theme.ts` — and colour is spent on nothing else.** `late` (coral, `#f9746d`), `today` (azure), `soon`/`later` (neutral — a thing not yet due is not worth a hue), `undated` (neutral, dimmer). This directly replaces the old portal's split personality where a due date was unconditionally rose-tinted *and* a separate component used red to mean "actually late" — the same colour meaning two things in one scroll. There is exactly one meaning of "late" now, defined once, in one file.
- **Content types and priority are attribute chips, not hues.** A content type (`SFW`/`PPV`/…) or a priority (`High`/`Medium`/`Low`) is a closed vocabulary the record carries, not a state it is *in* — the same distinction §5's Attribute Chip rule draws for the console — so both render greyscale (`contentTypeBadge`, `PRIORITY_CHIP`) rather than each claiming its own saturated hue. The old five-hue content-type map (blue/orange/purple/pink/teal) was a rainbow sitting next to a four-value urgency system that needs its colours to mean something; it is gone.
- **A custom names its platform** (`PLATFORM_CHIP` — OnlyFans / Fansly / JustFor.Fans), on its row and in its detail dialog, because a creator with several accounts must know where to deliver it. Same greyscale attribute-chip recipe as content type. The label comes from the entry's `accountPlatform`, or for an entry from before accounts were chosen, from its profile link's host (`customPlatformLabel` in `lib/agenda.ts`); with neither, no chip.
- **`ink3` (the third text step) is not legal on `raised`.** Measured: 5.4:1 on `void`, 5.2:1 on `ground`, 4.7:1 on `surface` — all AA-legal — but **4.1:1 on `raised`**, which fails. Use it for meta on the page ground; step up to `ink2` inside a raised row.
- **Fills never take white ink.** White on `azure` measures 2.29:1 and fails outright (`azureInk`, `#04222e`, reads 7.20:1); white on the `done` emerald fill would fail the same way (`#050b12`, the void ink, reads 9.11:1 on it instead). Never re-ink a filled action white to "match" the console.

### What carries over from the console (unchanged)

- Opaque surfaces (not the console's translucent-white-on-black recipe — see below), hairline borders. **No drop shadows.**
- **No gradient fills** on buttons or cards. Actions are solid: `PRIMARY_BTN` (azure), `COMPLETE_BTN` (emerald), `ACCENT_BTN` (soft azure tint), `QUIET_BTN` (bordered neutral).
- `tabular-nums` on every amount; the portal's own mono (below) on every code, date and countdown.
- Only `src/components/ui` primitives; only `Avatar` for images (the logo asset — see §5 Brand logo — is the sole non-Avatar image).
- `Skeleton`s (and the spine-shaped route `loading.tsx`) for loading, never a spinner mid-content; every mutation `toast`s its outcome.
- **One glow rule, reinterpreted.** The console's single decorative-colour exception used to be a radial glow behind the page ground. It is gone: the spine is now the portal's one authored visual signature, and a wash behind a time axis made the axis harder to read, not more branded. The portal still spends colour on exactly one deliberate, non-semantic thing at a time — it is just the axis now, not a gradient.

### What differs further (the authored part)

- **Opaque surfaces, not translucent-white overlays.** The console builds depth by layering white at low alpha on a *neutral* ground; on the portal's *tinted* ground that recipe desaturates the brand out of every panel the moment something sits on top of it. `SURFACE.panel` / `card` / `raised` in `theme.ts` are flat fills instead (`COLOR.surface`, `COLOR.raised`) — this is the portal's one deliberate departure from §4's Overlay-Not-Grey Rule, and it exists specifically because the portal's ground is not neutral.
- **A second typeface, scoped hard.** [`fonts.ts`](src/app/creator/fonts.ts) self-hosts JetBrains Mono (400/500/700, `latin`, via `next/font`) as `--font-portal-mono`, applied only on `layout.tsx`'s own wrapper so the console never inherits it. It carries the numeric column of the axis — dates, countdowns, CR codes, amounts (`.pf-mono` in `creator.css`) — where real tabular figures make the column read as an instrument. This is the one place the portal departs from §3's One-Family Rule; the departure is scoped to a single CSS variable and a single utility class, never a second ad-hoc font stack.
- **Friendlier empty states, and two of them.** [`components/EmptyState.tsx`](src/app/creator/components/EmptyState.tsx) distinguishes *finishing* everything (`tone="done"`, an emerald mark) from *nothing being scheduled* (`tone="neutral"`) — the first is an achievement, the second a status, and they must not share copy or a mark.
- **The verdict is prose, not a metric.** The dashboard opens with one sentence — "Two things are overdue." / "You're all caught up." — from [`lib/agenda.ts`](src/app/creator/lib/agenda.ts)'s `buildVerdict`, deliberately not the big-number-and-label hero this category defaults to. A creator opening the app at midnight wants the answer, not a number to interpret.

### Data model: one merged agenda, not two sections

[`lib/agenda.ts`](src/app/creator/lib/agenda.ts) and [`lib/useCreatorWork.ts`](src/app/creator/lib/useCreatorWork.ts) are the portal's data layer, shared by all three work-listing screens. Customs and content-planning records are merged into one `AgendaItem` stream ordered by urgency, rather than each screen reading its own collection and inventing its own grouping.

- **The visibility gate lives in one place.** `selectVisibleCustoms` / `selectVisibleContent` in `agenda.ts` are the single definition of "a creator's active work": customs at `In Progress`, content at `Outstanding`, never archived, never a campaign type (BFE/Hubby/VIP). The Firestore queries in `useCreatorWork` already ask for the right `status`; this is the second gate that also drops anything archived, so a query change elsewhere can't silently widen what a creator sees.
- **Completion is optimistic, sealed, and undoable — one mutation for both record types.** `useCreatorWork.complete()` plays the seal immediately, and the request runs underneath; on failure the row is restored and says so. The success toast always carries **Undo**, which calls the same endpoint with `{ revert: true }`. This is what fixed the portal's one standing inconsistency: content-planning completion used to be one-way while the dashboard's identical action was undoable — the same record behaving differently depending on which screen you tapped it from. Both now go through the one function.
- **A submitted record leaves the creator's world and enters the staff one.** Both `creator-complete` endpoints (`/api/campaign-tracking/[id]/creator-complete`, `/api/content-planning/[id]/creator-complete`) write `status: 'Completed'` with `isArchived` left `false` — exactly the predicate the internal **Recently Completed** panels on `/creator-portal/custom-requests` and `/creator-portal/content-planning` already query. Nothing in the completion flow changed to make that true; it was already the contract, and this redesign relies on it rather than re-plumbing it.
- **Customs now have a real overdue state**, resolved through the same `isOverdue(dueDate, creatorUser.defaultTimezone)` helper content planning already used ([`src/lib/timezone.ts`](src/lib/timezone.ts)) — previously only content planning computed one at all.

### Components & interaction (portal-specific)

- **One dialog vocabulary.** Every detail view uses shadcn `Dialog` via [`components/CreatorDialog.tsx`](src/app/creator/components/CreatorDialog.tsx) — Esc-to-close, a focus trap, `role="dialog"` for free, a sticky footer so a long record's primary action never scrolls out of reach. **Never hand-roll an overlay.** `CustomRequestDialog` and `ContentPlanDialog` both take an `AgendaItem`, not a raw Firestore record, so both dialogs and every list row read the same shape.
- **The button reads "Done", never "Mark Completed" or "Submit for review".** Completion still routes a record to *Awaiting Approval* (customs) or a pending-review state (content) server-side — that workflow detail is deliberately not surfaced in the label. "Done" is the creator's own point of view: she has finished her part. Two safety models, by stakes, unchanged in substance:
  - **Customs (high-ticket):** a **deliberate two-step** — open the detail dialog, then confirm — so a stray tap in a dense list can't complete one. Undo reverts to *Awaiting Approval*.
  - **Content planning (routine):** one tap from the row itself (a dedicated 44px tick target, separate from the row's own open-detail tap target), with the same Undo toast.
- **Every content-planning row also names its kind.** A merged agenda item carries `typeLabel` — `"Custom"` / `"Call"` / `"Item"` for a custom request, `"Content Request"` for content planning, always present — so a creator scanning the spine can tell the two record types apart at a glance; the record's own content type (`SFW`/`PPV`/…) rides alongside it as a separate `contentTypeBadge` chip. See `lib/agenda.ts`.
- **The stream, not a grid.** Outstanding items render down the spine in due-date order; the all-customs page groups the same items by type (customs are a ledger question — "how much" — as well as a schedule question). Neither uses horizontal paging.

### Mobile is the design target (and the portal runs inside Telegram)

Creators read this surface almost entirely on a phone, so — as with §8 — mobile is the target, not a breakpoint.

- **Primary navigation lives in the thumb zone.** [`CreatorBottomNav`](src/app/creator/components/CreatorBottomNav.tsx) is a fixed four-tab bar below `md`; the shadcn `Sidebar` (and every page's `SidebarTrigger`, `hidden md:inline-flex`) is **desktop-only**. The four destinations are declared once in [`nav.ts`](src/app/creator/nav.ts) — `title` for the sidebar, `shortTitle` for the tab bar, ordered by how often a creator actually uses them (Today, Customs, Content, then the reference-only Welcome Guide last) — and both navs read from it. The bar's surface is `TABBAR_STYLE` (rule 1 applies).
- **Google Drive lives in the header, not a section card.** [`components/PortalHeader.tsx`](src/app/creator/components/PortalHeader.tsx) is the one top bar for all four screens and carries the Drive link as a persistent affordance — uploading is the physical act the whole portal coordinates, and a creator who has just finished filming needs the folder from whatever screen she is on, not from the bottom of one page's scroll.
- **`min-h-dvh`, never `min-h-screen`.** `100vh` on a mobile browser excludes the collapsing URL bar. Every portal page ground uses `dvh`.
- **16px field text; zoom is never blocked.** Same rule and reasoning as §8.

**The frame is Telegram's webview, and the PWA install path is gone.** The portal is a Telegram Mini App: creators reach it from the bot's chat menu button, and `CreatorPortalShell` signs them in from Telegram's `initData` (see [telegram.md](documentation/telegram.md)) — none of that session logic changed in this redesign. [`src/app/creator/layout.tsx`](src/app/creator/layout.tsx) is still scoped to the `/creator` segment, so the internal Electron console never inherits its viewport, its stylesheet (`creator.css`), or its second typeface.

**An empty type collapses; it does not announce itself.** A customs type (Customs / Calls / Items) with nothing in it renders no group at all — unchanged from before the redesign, now implemented in `customsByType` (`agenda.ts`) rather than per-page.

**Failure is a state, never an empty list.** [`LoadError`](src/app/creator/components/LoadError.tsx) is what a failed Firestore listener renders, and `useCreatorWork` sets its error flags *before* clearing `loading` — every consumer branches to `LoadError` before its empty branch. **An empty state must be reachable only from a successful snapshot with zero documents.** `retry()` re-subscribes both listeners rather than reloading, so a transient failure costs one tap and no scroll position.

**The tab bar's and sidebar's active states are a shape, not a hue** — see "Every node is a shape and a hue" above; the same measured failure (azure vs. the AA-legal ink step is 1.14:1) governs both. The tab bar carries a 2px azure top rail plus a label-weight step; the sidebar carries an azure tint fill plus a weight step. Neither may be simplified to a colour swap.

**There is deliberately no service worker.** Unchanged: every screen is a live Firestore subscription, so offline caching would serve stale work as if it were current — worse than an honest network error.

### Portal rules (in addition to everything in §1–6)

1. **Import the skin from `theme.ts`.** No inline portal hexes, gradients, or surface recipes. A literal hex is legal in exactly one place: `theme.ts` itself, where Tailwind's static-string scanning leaves no alternative — and even there it must be a named token's value, documented in its own comment. New portal color → add it to `theme.ts` **and** the `creator-*` palette entries in this file's frontmatter.
2. **Bluu azure is the portal's one brand voice.** It marks brand/interactive accent and the spine's "today" state only — never decoration.
3. **Urgency is the portal's other colour vocabulary, and it is closed at four values.** `late` / `today` / `soon` / `later` / `undated` from `URGENCY` in `theme.ts`. A hue that means something other than urgency or brand does not belong on this surface — content types and priority are greyscale for exactly this reason.
4. **Solid fills only** — no gradient or glow buttons/cards. `PRIMARY_BTN` / `COMPLETE_BTN` / `ACCENT_BTN` / `QUIET_BTN` are a hierarchy, not a palette: **`PRIMARY_BTN` appears at most once per screen.**
5. **Every state cue is a shape plus a hue, never hue alone.** This is not a preference — it is measured (§ Colour, above) and it governs every future addition to the spine, the tab bar, and the sidebar.
6. **Detail & confirm = shadcn `Dialog`** through `CreatorDialog`. No bespoke overlays.
7. **"Done", never "Mark Completed", "Submit for review" or "Completed"**, and every completion is undoable via the `revert` flag, for both record types, from every surface that offers completion.
8. **A new destination goes in [`nav.ts`](src/app/creator/nav.ts)**, with a `shortTitle` that fits a quarter of a phone's width — never in one nav only. Past four tabs the bar needs rethinking, not a fifth squeeze.
9. **A listener error branches to `LoadError` before the empty branch.** No new Firestore subscription on this surface ships without one.
10. **≥44px on every control**, not just the nav. Where a glyph must stay small, expand the hit area with `after:absolute after:-inset-N` rather than shrinking the target.
11. **The mono typeface is scoped to `.pf-mono` and the portal's own numeric content.** Never apply `--font-portal-mono` to prose, and never let it leak past `layout.tsx`'s wrapper.

### Resolved since the 2026-09-02 critique

The prior version of this section documented four deferrals left open by that critique. This redesign addresses all four as part of the same change, rather than carrying them forward again:

- **Content-planning completion is now undoable**, via the shared `useCreatorWork.complete()`/`undo()` pair — no longer one-way while the dashboard's was reversible.
- **The button reads "Done"**, not "Mark Completed" and not "Submit for review" — see Components & interaction, above. ("Submit for review" was this redesign's own first pass, replaced again after the client asked for plainer language.)
- **Content-planning rows now name their kind.** A merged agenda used to leave a content item's `SFW`/`PPV` sub-type as its only label, with nothing saying "this is a content request" the way a custom shows "Custom"/"Call"/"Item" — fixed via the `typeLabel`/`contentTypeLabel` split in `agenda.ts`.
- **The "your payments are governed by your signed management agreement" line is gone** from every surface that carried it (the dashboard ledger, both detail dialogs, the welcome guide) — a client copy decision, not an accuracy fix; the underlying figures are still internal tracking numbers, that fact alone is what remains stated.
- **Customs now compute a real overdue state**, through the same timezone-aware helper content planning already used.
- **Red means exactly one thing.** The closed `URGENCY` vocabulary replaces both the unconditional rose due-date colour and the separate red-means-late convention with a single definition, in one file.

One earlier deferral from the same critique — the login/refusal card's glassmorphism — was also fixed in this pass: `CreatorPortalShell`'s `Screen` component is now an opaque `COLOR.surface` card, consistent with §5's ban on glassmorphism-as-decoration.

## 8. Public model application form (external skin)

The **third** surface: `/model-submissions`, a fully public, unauthenticated form read once, on a phone, by a prospective model deciding whether to trust us. It is louder in scale than the console because it is a brand surface, and quieter in colour than a marketing page because the subject is confidential. Like §7 this is an **authored divergence**, not drift.

**The skin is defined once, in [`src/app/model-submissions/_lib/theme.ts`](src/app/model-submissions/_lib/theme.ts).** Import those tokens; never inline a hex on this surface. The azure triad and `PANEL` now live in [`src/lib/publicSkin.ts`](src/lib/publicSkin.ts) and are **re-exported** from that file — they moved the moment §9 needed them, because the alternative was a third literal `#00b8f5` with nothing recording which spelling was intended. The import path here is unchanged. Full subsystem detail — including the abuse model — lives in [model-submissions.md](documentation/model-submissions.md).

### What carries over
- Near-black ground, translucent-white overlay surfaces (`PANEL`), hairline borders, **no drop shadows**, no gradient fills.
- Only `src/components/ui` primitives; only `@tabler/icons-react` / `lucide-react` icons.
- Bluu azure (`AZURE`, `#00b8f5`) as the **one voice** — the progress rail, focus, the selected choice, and the single primary action. Same hue as the creator portal, same scarcity discipline.

### What differs (the authored part)
- **"The stage."** One azure stage-light wash falls from above the page (`STAGE_GROUND`). This is the surface's *one* decorative-colour exception — the analogue of the console's backdrop blur and the portal's page glow. **Do not add a second.**
- **Display scale.** Step headings run `text-3xl` → `sm:text-4xl`, above the console's `Display` ceiling. Justified: one heading per viewport on a brand surface, not a data screen. It does not license a bigger number anywhere else.
- **16px field text** (`FIELD`), not the console's 14px. Anything smaller makes iOS Safari zoom the viewport on focus and the applicant loses their place in the form.
- **Dropdowns are re-sized for this surface** (`FIELD_MENU` / `FIELD_MENU_ITEM`). shadcn's `SelectContent` / `SelectItem` are console-sized — 14px rows around 30px tall — which is both off-scale here and under the 44px touch target. Every `Select` on this surface passes both tokens, plus `position="popper"`: the default `item-aligned` mode positions the panel by measuring the value node, so a trigger rendering its own content instead of a `SelectValue` opens **nothing at all** — and `popper` is also what lets the narrow dial-code trigger drop a full-width list of country names.
- **`AZURE_INK` on azure.** White on `#00b8f5` measures 2.3:1 and fails AA outright; the brand-tinted near-black reads 7.2:1. Never re-ink it white. (Same rule as the portal's `ACCENT_BTN`.)
- **The thank-you screen celebrates.** It reuses the onboarding completion vocabulary (`.onboard-seal` / `.onboard-tick` / `.onboard-rise`) plus a `.stage-bloom` and a single confetti burst. §5 says not to extend that vocabulary to other screens; the exception is deliberate and narrow — this is the *same beat* (a once-ever completion) on a *different surface*, and sharing the primitives keeps one motion language rather than inventing a second. It is not licence for a third celebration.

### The onboarding link (`/join/[token]`) — same skin, one new object

The personal onboarding form an approved applicant is emailed (see [creator-onboarding.md](documentation/creator-onboarding.md)) is a second route on this skin, not a new surface: same ground, same stage wash, same `FIELD` / `Field` / 16px / 44px rules, same azure-on-`AZURE_INK` fills, same blurred sticky action bar with the safe-area inset, and the same `.onboard-rise` on each step screen that the application form's steps use. It imports the skin from `model-submissions/_lib/theme.ts`. What it adds:

- **The pass** ([`join/_components/Pass.tsx`](src/app/join/_components/Pass.tsx)) — a laminate credential with the creator's own name on it: the landing's signature, the set breaks' progress mark and the completion's payoff. It is the **one opaque object** on the skin: a physical thing handed over, and the stage wash must not bleed through the name printed on it. Three tokens, all in `_lib/theme.ts`:
  - `PASS_SURFACE` (`#12171d`) — the laminate, one step above the `#08090b` ground. White reads 17.9:1 on it, `white/60` 8.1:1.
  - `PASS_EDGE` (`rgba(255,255,255,0.12)`) — its edge, drawn as an `inset 0 0 0 1px` ring (an edge, not a drop shadow), and its interior rules.
  - `PASS_EMBOSS` (`rgba(255,255,255,0.2)`) — the initials outline and an unpunched hole: just visible, never read as text.

  The persona preview card reuses `PASS_SURFACE` + `PASS_EDGE`. Holes (the lanyard slot, the punches) are filled with `STAGE_GROUND` plus a small inner shade, so they read as cut through the laminate rather than printed on it. The foot is a solid azure band in `AZURE_INK` ("Onboarding · Non-transferable") — the pass's one fill, and a fill on this skin always takes `AZURE_INK`.
- **It scales as one object.** A 5:7 card (`rounded-[22px]`) that is an `@container`: every type size and inset inside it is in `cqw` (the name `11cqw`, field values `max(0.8125rem, 4.4cqw)`, the initials `40cqw`), so a smaller pass is the same card smaller, never a reflowed one. Widths: `min(66vw, 17rem)` on a phone (any larger pushes the setlist below the first viewport), `26rem` beside the copy at `lg`, `min(58vw, 14rem)` at a set break.
- **Every field on the pass is true** — name as applied, approval date, a reference derived from the record, role "Creator". No rank, no "1 of N", no acceptance rate: the surface earns exclusivity from facts (hand review, a personal link), never from invented numbers. The empty upper field carries the creator's initials as a `PASS_EMBOSS` outline — the place a photo would sit on a real pass; their face is deliberately not put on a forwardable link. At completion the "Onboarded" stamp takes that spot. Never both.
- **The pass returns; it is never re-invented.** It is handed over on the landing, comes back at each set break punched once per finished set, like a ticket (the punch row replaces the "Talent" field label and is announced as "2 of 3 sets done"), and ends stamped "Onboarded" with the date. A returning pass passes `arrive={false}`, so no drop and no sheen.
- **Motion, scoped to the pass.** `.pass-drop` (560ms ease-out-expo, **transform only**, so the pass is visible from the first frame) is the landing's **single authored entrance**. Nothing on the welcome or the completion screen rises beside it. `.pass-sheen` is one white specular sweep: a material highlight, not a second colour wash, and it plays once and rests transparent. `.pass-stamp` presses the completion stamp in. A ±5° pointer tilt applies to mouse pointers only, and never under reduced motion; the tilt lives on an outer layer and the −2° resting rotation plus the drop on an inner one, so the two transforms never fight. Base styles are final, and reduced motion removes all of it. The completion reuses §8's single confetti burst only in the moment of submitting; a revisit is quiet.
- **The phone's sticky bar carries the promise.** On the landing below `lg`, the action bar holds one `text-xs` line ("About N min · three sets · saves as you go") directly above *Begin onboarding*, so the minutes are stated at the moment of tapping. At `lg` the same sentence sits under the setlist and the button joins the copy.
- **Progress is a set strip, not a percentage.** The header carries three labelled sets, each an `h-1` azure fill bar and each a button back to its set (`aria-current="step"` on the open one). There is no step kicker above the heading; position lives in the strip. The limits deck has its own tally rail: one tick per item (azure = yes, `white/55` = no, a hollow outline = unanswered, the current tick taller with a white outline), and any tick jumps to its card.
- **Selection is three cues.** Azure edge + `/10` tint + a check or radio dot. The limits deck's Yes/No are a filled azure *Yes* against a white-edged *No*, each with a tabler check or cross icon. Never hue alone.
- **The persona fills in live.** `PersonaCard` sits sticky beside the questions at `lg`. Below `lg`, a `PersonaStrip` pins to the top of the persona set (stage name plus one fact line on the ground scrim), so answers visibly land as they are typed instead of in a card eleven fields down. The strip is `aria-hidden`; the fields are the accessible record.
- **Display scale on the landing** runs from `2.5rem` to `text-6xl` at `sm`+ for the one greeting line ("You're in, {name}."), the same licence as the step headings: one heading per viewport on a brand surface.

### Surface rules (in addition to §1–6)
1. **Import the skin from `_lib/theme.ts`.** It lives under `src/app/download/` — the skin has one home, not a copy per route. New colour → add it there **and** to this section.
2. **One glow, one voice.** Azure marks brand/interactive accent only; the stage wash is the sole decorative use.
3. **Mobile is the design target**, not a breakpoint: 16px inputs, ≥44px touch targets, a sticky action bar with `env(safe-area-inset-bottom)`, one question group per scroll.
4. **Every field goes through `Field`**, which owns the label / hint / error association. Pass `group` when the control is a radio set or composite — a `<label for>` pointing at a group is invalid.

### Email — the one LIGHT surface

Every email Resend sends wears one template, [`src/lib/email/layout.ts`](src/lib/email/layout.ts) — copy + blocks in, HTML + plain text out (details in [creator-onboarding.md](documentation/creator-onboarding.md#email)). **It is deliberately light, not this skin's dark ground.** Mail apps' dark modes are built to turn light email dark and do it cleanly; a dark-designed email is what they get wrong (Gmail iOS inverted ours into grey-on-grey). So the email gives them the input they expect instead of fighting them:

- **Plain solid colours, inline.** White page, ink `#12171d` (18:1), secondary `#3d4650` (9.6:1), footer `#5b6570` (5.9:1), links `#0068a0` (6:1), hairlines `#e3e7ec`, the code panel `#f3f5f8`. No background-image fills, no blend modes, no per-client dark-mode CSS.
- **The button is white on `#007db0`** (4.6:1) — not brand azure with `AZURE_INK`, which inverts to light-on-azure at ~2:1. White on a mid blue stays legible both as authored and inverted.
- **Brand that must not change lives in an image.** No client recolours images, so the lockup PNG carries its own rounded dark plate (`public/email/wordmark.png`, 172×56, built by `scripts/build-email-wordmark.js`) and reads the same on a white or an inverted page.
- One heading per email at most (an enquiry reply carries none — it threads as a reply). A sign-in code sits in the panel in tabular monospace. Every email ends with a hairline and a "You're receiving this because…" line, plus a no-reply line from the `system` sender.

## 9. Installer page (external skin) — "the lit bench"

The **fourth** surface: `/download`, public and unauthenticated (allowlisted in [`middleware.ts`](src/middleware.ts)), and the one place in the product whose entire job is a decision someone can get wrong. Like §7 and §8 this is an **authored divergence**, not drift. (`/update` was its sibling until 2026-10-22; it was deleted when Windows started updating in-app and now 307s here.)

**The skin is defined once, in [`src/app/download/_lib/theme.ts`](src/app/download/_lib/theme.ts)**, which imports the shared azure triad and `PANEL` from [`publicSkin.ts`](src/lib/publicSkin.ts). Import those tokens; never inline a hex on this surface.

### Who is reading it
- **A new colleague** on a machine with no app on it — the usual reader.
- **A Windows shell too old to update itself** (pre-1.0, self-signed), whose update prompt opens `APP_UPDATE.downloadUrl` here in the system browser. Both want the same thing, the file, so they get the same page. Once the fleet is on 1.0+ this reader disappears: every later update installs in-app on both platforms.

**Every button is a direct download.** It points at `/api/download/[platform]`, which 302s to the newest published installer on GitHub Releases — no folder to browse, no "take the newest file". There is no certificate step: Windows builds are signed through Azure Artifact Signing from 1.0.

### What carries over
Near-black ground, `PANEL` overlay surfaces, hairline borders, no drop shadows, azure as the one voice, `AZURE_INK` on any azure fill, shadcn primitives only, tabler/lucide icons only.

### What differs (the authored part)
- **It is a task surface, not a brand surface.** The type scale sits between the console's and §8's — `h1` at a fixed `2rem` → `sm:2.5rem`, body at 15–16px, a wider `860px` measure — and **nothing animates on arrival**. §8's louder display scale is not inherited.
- **The wash is placed, not ambient.** `BENCH_GROUND` puts the single azure glow *behind the install panel* rather than above a masthead: the panel is the reason the page exists. One wash, same as every other surface gets exactly one. **Do not add a second.**
- **The platform picker is a `Tabs`, preselected from the user agent.** Read through `useSyncExternalStore` (server snapshot `null`), never a `setState` in an effect, so SSR and hydration agree. An explicit pick always wins over detection. A Mac preselects **Apple Silicon** deliberately: the x64 `.dmg` carries no arch suffix, so a Silicon user who takes it runs under Rosetta and keeps taking x64 updates from then on — that failure has a long tail and the reverse does not. It is what "Not sure which Mac you have?" is for, and why it sits beside the button.
- **`OPTION` marks selection with three signals** — border, fill and the azure icon plus a check — never hue alone (WCAG 1.4.11). Its `!` overrides are load-bearing: shadcn's `TabsTrigger` ships its own `dark:data-[state=active]:` rules at specificity 0,2,0.
- **Written to be skimmed.** Everything that is not the instruction, the file, or the decision was cut — no positioning paragraph, no detection commentary, no restating what the selected tab already says.
- **A `<noscript>` block carries all three installers.** The picker is a client control; without it a Mac visitor would be stranded on the Windows default.
- **The version chip never moves the button.** Until `/api/download` answers, the chip renders as an invisible `v0.0.0` placeholder holding its width, so the number landing does not widen the button and shove the instruction beside it. A failed lookup drops the chip (one shift, only on failure) — never a guessed version.
- **A click is acknowledged.** The button 302s to a ~100 MB file and the page itself never changes, so a quiet confirmation line ("Your download is starting…") appears under the panel. It is a `role="status"` region **mounted from first paint** (an inserted live region is not announced) and collapses with `empty:mt-0`, never `hidden` — `display:none` takes it out of the accessibility tree. Neutral ink and a check, not azure: it reports, it does not invite a second click.
- **A phone is told it is on the wrong device.** The link usually arrives in a chat app, so `detectOs` returns `mobile` first (an iPhone's UA says "like Mac OS X" and used to preselect Apple Silicon; iPadOS is a Mac UA with touch points). A neutral `PANEL` note above the picker says it is a desktop app; the picker stays, for the reader choosing for later.

### Surface rules (in addition to §1–6)
1. **Import the skin from `_lib/theme.ts`.** It lives under `src/app/download/` — the skin has one home, not a copy per route. New colour → add it there **and** to this section.
2. **Say only what is true of the files.** This page is read by someone who cannot yet reach any part of the product, so a wrong instruction here has no in-app correction. The `@bluurock.com` sign-in notice was removed in 2026-09 when staff moved onto personal Google accounts — it had become a false barrier. **Do not restate an access requirement here without confirming it.**
3. **The version on the buttons is read from `/api/download`, never from `appUpdateConfig.ts` and never typed in.** It is the same lookup the button's redirect follows ([`installerReleases.ts`](src/lib/installerReleases.ts) — the newest published release *that carries that platform's file*), so the chip cannot describe a different file from the one handed over, and there is nothing to bump on release. `APP_UPDATE.latestVersion` is a *policy* — cohort-gated, per-platform — and importing `appUpdateConfig.ts` into this client component would bundle its `uids`/`groups` cohort lists into a public page. Until the lookup answers, or if it fails, the chip is **dropped, not guessed** — the button still works.
4. **Punctuation never trails a chip, and a chip never wraps.** `UI_CHIP` / `FILE_CHIP` carry horizontal padding, so a comma or full stop immediately after one floats away from the sentence — write the copy so a word follows the chip, or end the line on it. Both chips are `whitespace-nowrap`: a chip broken across two lines paints as two half-chips.
5. **A download button sizes to its label** (`self-start`). Inside a `flex-col` step a button without it stretches to the column and reads as a slab rather than an action.
6. **An option name never wraps.** The picker goes to three columns at `md`, not `sm` — at 640–767px three cards cannot hold a name, an icon and the check mark on one line. The names are short for the same reason (`Apple Silicon`, not `macOS · Apple Silicon`; the Apple mark beside it already says macOS), and the version floor lives on the spec line. A wrapped name leaves the row ragged and the three cards unequal.
7. **Give a Radix tab panel its own focus ring.** `TabsContent` carries `tabIndex={0}` so a keyboard user can land in the panel, and shadcn's copy sets `outline-none` — which makes that landing invisible (WCAG 2.4.7). `TAB_PANEL` restores it. The same trap applies to any other shadcn primitive adopted on this surface.

## 10. The front door (external skin) — "three doors"

The **fifth** surface: [`/desktop-only`](src/app/desktop-only/page.tsx), public and unauthenticated. `src/middleware.ts` rewrites every browser request that is not on the allowlist to it, **the bare domain included**, so it is what anyone who types `app.bluurock.com` sees. Like §7–§9 this is an **authored divergence**, not drift.

**The skin is [`src/app/desktop-only/_lib/theme.ts`](src/app/desktop-only/_lib/theme.ts).** It adds no colour: the ground is §8's `STAGE_GROUND`, re-exported, and the azure is the shared triad from [`publicSkin.ts`](src/lib/publicSkin.ts). Import those tokens; never inline a hex on this surface.

### Who is reading it
Three readers, in this order, and the page's only job is to send each one on:
1. **A creator** → `@BluuRockBot` (`TELEGRAM_BOT_URL`). Telegram is the only way into the creator portal, so this door never links to `/creator` — from a browser that is a refusal screen.
2. **A prospective creator** → `/model-submissions` (§8).
3. **Staff** → `/download` (§9), with the instruction to open the desktop app if they already have it.

Then a fourth door, **"Who is Bluu Rock?"** → `https://bluurock.com`. It is not an audience but a way out, for anyone who landed here and is none of the three, so it always comes last.

### What differs (the authored part)
- **A directory, not a pitch.** Equal doors (`DOOR`), each a whole-row link: glyph tile, the question as an `h2`, one line of copy, an azure action line. The question *is* the label, so there is no separate button to aim at — on a phone the full row is the hit area.
- **No door is filled.** §7–§9 each allow one filled azure action per screen; here there is none, because filling one audience's door tells the other two they are in the wrong place. Azure appears on every door at the same weight, on the glyph tiles and the action lines.
- **An off-site door says so.** It gets an `ArrowUpRight` that nudges out of the page on hover (`DOOR_ARROW_OUT`), opens a new tab, and carries an `sr-only` "(opens in a new tab)". An on-site door gets `ArrowRight` and `DOOR_ARROW`.
- **Server-rendered, plain anchors.** No client JS, and no `<Link>` prefetch: three RSC requests per visit for readers who mostly leave the site is exactly what rule 9i forbids.
- **Scale borrows §9's task-surface heading** (`2rem` → `sm:2.5rem`), not §8's display scale — someone is choosing a route, not being welcomed into one.

### Surface rules (in addition to §1–6)
1. **One door per audience, and the order is fixed:** creator, applicant, staff, then the bluurock.com way out. A new audience needs this section rewritten first, not another row squeezed in.
2. **Every door must lead somewhere a browser can actually enter.** That is why the creator door is the bot, not the portal URL.
3. **One glow.** The stage wash is borrowed from §8; do not add a second.
4. **Training has no door here, on purpose.** `/training` (§11) is reached by a link an admin hands a specific person, never by browsing, so it is not a fifth audience and this section did not need rewriting. If candidates ever need to find it unprompted, §10 rule 1 applies first.

## 11. Training (external skin) — "the focus room"

The **sixth** surface: `/training`, public and unauthenticated at the front door (an emailed code, then a signed cookie), read by a **candidate on a trial** — someone who is not yet staff, at a computer for the work and on a phone for the first tap, being judged on a clock. The surface is a **module the team switches on**, with **tests that open one at a time** on each candidate's own clock. Like §7–§10 this is an **authored divergence**, not drift. It is link-only: it has no door on §10 (rule 4 there).

**There is no new world.** Its skin is §8's stage, imported from [`model-submissions/_lib/theme.ts`](src/app/model-submissions/_lib/theme.ts) through [`src/app/training/_lib/theme.ts`](src/app/training/_lib/theme.ts), which adds only the clock's phase states. Import those tokens; never inline a hex on this surface. Azure inside a Tailwind class is imported as a **recipe** (`FOCUS`, `AZURE_CHIP`, `AZURE_EDGE`, `PROGRESS_AZURE`, `BROWSER_SURFACE`, `CHECKBOX_AZURE`, `OVERLAY_BUTTON`, `OUTLINE_BUTTON`, `DIALOG_PANEL`) because a variable cannot go inside `ring-[…]` — the literal lives in the theme once. The only literals components may spell are the stage ground itself: `bg-[#08090b]` for the pinned masthead and clock band, and the same ground at 90% / 95% for the download button over an image and the `ScreenLock` scrim. There is no lighter "azure text" shade; text on an azure tint is `AZURE` itself (8.7:1 on the ground).

### What carries over
Near-black ground (**flat — not the stage wash**: see below), `PANEL` surfaces, hairlines, no drop shadows, Google Sans alone, azure as the one voice with `AZURE_INK` on every azure fill, the 16px `FIELD`, ≥44px targets, `NoTranslate` and `noindex` in the layout, `<img>` for the logo and for user images (as §8's photo tiles do). **Scale is §9's task-surface scale** (`2rem` → `sm:2.5rem` for the heading), not §8's display scale, and nothing animates on arrival.

### What differs (the authored part)
- **The focus room.** After Start the navigation goes (no Sign out, no "Your training"); the page is the brief, the images, the slots and the clock. This is the surface's thesis: a quiz page with a small corner timer is the category default it refuses.
- **No stage wash (`TRAINING_GROUND`, not `STAGE_GROUND`).** §8's wash is a light falling from above the page; here the top of the page is a pinned, opaque masthead (and a pinned clock band in the room), which covered the light's brightest part and left the glow starting mid-strength under the hairline — a black slab cut out of it. The bars stay opaque, so the light goes: ground and bars are one `#08090b`, and the hairline is the only seam. Do not reintroduce a wash under a pinned bar.
- **The masthead is pinned on every page, the room included.** An opaque `h-16` band on `bg-[#08090b]` with a hairline under it: the logo and **"Name (email)"** at every width (truncated, never hidden). In the room it carries no action — it is there so the candidate's identity is in every frame of the screen recording, wherever they have scrolled. The clock band pins directly beneath it (`top-16`, `lg:top-24`), and anything scrolled into view clears both (`scroll-mt-*`).
- **The clock is the largest thing on the page, and it is licensed here.** `text-[5.75rem]` on a `lg` rail card (24rem) — `text-[4.5rem]` once an hour shows ("1:29:59" is seven glyphs and would meet the card's edge) — `text-[2.5rem]`→`sm:text-5xl` in a pinned band below `lg`, `tabular-nums`, 700. Like §3's `Instrument` this earns the step because the clock *is* the screen's reason to exist; it is a third sanctioned oversized number and **does not** license a fourth. It sits on `bg-[#08090b]` (a pinned band must be opaque — content scrolls under it) and is not blurred.
- **Phases are carried by words and border weight, never hue alone.** `CLOCK_PHASE` in the theme: calm (>10 min) · "Under 10 minutes left" · warn (≤5, `border-2` amber) · last (≤1, `border-2` red, flashing) · over ("Time's up"). Amber-200 and red-300 on `#08090b` measure 15.4:1 and 9.7:1.
- **Two authored motions, both on the numerals only** (`globals.css`): `training-pulse`, one dip-and-recover at each milestone (halfway, 10, 5, 2 minutes), and `training-flash`, a one-cycle-a-second loop in the last minute — inside WCAG 2.3.1's three-a-second limit, dipping to 0.55 opacity so the red numerals stay above 3:1 (large text) even at the trough. Reduced motion removes both and loses nothing, because the words and border still say it. Announcements go to one polite live region at milestones only — and the same goes for saving: typing never announces "Saving…" / "Saved" (the visible status line is not a live region); only a save that is **failing** is said, once, through an alert, however many times it retries; the numerals are `role="timer"` with `aria-live="off"`, so a screen reader is never read every second.
- **The clock follows the candidate out of the window.** They work in another app, so the page cannot rely on being looked at. The **tab title** carries the clock ("12:04 · T2 ID + Body"; "Share your screen · 12:04 left" while locked; "T2 is open" on the module page when a test opens), and anything that must not be missed — the recording is failing, Finish did not go through — **pins in the clock band**, not at the top of the scroll. "N of M uploaded", its bar and the red recording dot show at every width (the dot reads "Recording" below `lg`).
- **Selection is three cues.** Azure edge + `/10` tint + a lettered badge ("Image A"). A slot's source choice is a `role="radio"` group, not hue.
- **The room is one scroll, not a staircase.** There is no "choose N, then step 2 unlocks": **do not recreate the two-step lock.** After Start the page is the brief, the final-image slots, the working files and the task record, in that order. The **brief reads first, expanded**, and folds to a one-line strip ("Brief · T2 ID + Body") once read; the fold is a state change, not one of the two numeral motions, and it can be reopened at any time.
- **`edit` rooms (T1–T5) are paired rows, one per source:** the code (`005`), the large source image, an arrow, the slot. A slot is labelled with the name the server will give it (`T2 - 005`) and shows its state in words as well as shape — *Empty* / *Uploading 40%* / *Uploaded*. A fixed identity is a **chip that is a button**: it opens the dataset modal on that tab. T5 rows carry their correction brief inline. **T4's identity is a `role="radio"` group** (four options per slot); an identity used elsewhere says "Used on 014" and choosing it swaps — never by hue alone.
- **`generate` (T6) has no arrows:** a 4×3 grid of slots (identity × SFW / Teasing / Explicit), and the supplied media in their own panel headed **"Inspiration — viewing only"** with no download.
- **The `sequence` room (T7) uses the same clock as every other room** — one countdown for the whole test (images × 30 s), with the same milestone pulses and last-minute flash. The images arrive one at a time on **Next** and **stay**: each shown image is a `PANEL` card in a single column ("Image 3 of 10", the picture, its answer field and a save line in words), so going back is scrolling up. The guidance line under the title gives the pace ("Allow about 30 seconds per image… see them all first"); the rail counts answered and shown; a new image is scrolled to and its field focused. Once all are shown, Next becomes a line saying so and pointing at Finish. The **newest** image is the large one (`max-h-[60dvh]`); earlier cards drop to `max-h-72`, so the go-back pass is a scan, and each card's heading carries an **Answered / No answer yet** chip (words, azure only when answered). **Ctrl/⌘+Enter** in the newest answer is Next, said in one line under the button. A card's save line is silent while all is well ("Saved" once there is text; nothing under an empty one) and speaks only when a save fails.
- **Nothing is lost silently.** A file dropped anywhere that is not an open drop zone is refused (the cursor shows it; text drags are untouched), because the browser would otherwise open it and unload the room, the share and every upload in flight. The browser asks before the tab is closed or refreshed. "Saved" is only said when the server said so. A failed working file offers **Retry** and **Remove**; a saved one cannot be removed (it is already part of the submission).
- **The dataset modal is a dialog on the dark panel (`bg-[#0d1014]`, no shadow — §8 allows none):** one tab per identity, a thumbnail gallery with per-image download, and **Download all** zipped in the browser with `18 / 26` progress; a failed file is named with a Retry.
- **State chips pair an icon with a word** (`StateChip`). The console-side twin (`AdminStateBadge`) uses the console's semantic hues, always with the word.
- **The screen check sits between the briefing and Start.** A `PANEL` card: one azure "Share your screen" action, then a live preview of what is shared, a status line, and a confirmation checkbox; Start stays unavailable until all three hold, and **says which one is missing** ("Start unlocks after you share your whole screen" → "…once the screen check finishes" → "One more step: tick the box…"); it is `aria-disabled` rather than `disabled`, so it stays focusable and the reason is read with it. Problems are named with the fix (Entire screen, not a window; the macOS Screen Recording setting) — never a bare "failed".
- **The lock is the one full-screen interruption on this surface.** `ScreenLock` covers the task room on the stage ground at 95% while the screen is not shared: a `PANEL` card, one sentence of why, the time left in `tabular-nums`, and one azure action. The room beneath is `inert`, and any dialog open over it (Finish, Datasets, the Explainer) closes. The card says the clock is running **and that everything already uploaded is kept**. A small red dot + "Your screen is being recorded" sits under the upload progress on the `lg` rail while recording runs.
- **No celebration — but not silence.** Finishing is a quiet block at the top of the module page, with focus on its heading: what ended ("Time's up on T2 ID + Body"), how many final images are saved (and, honestly, if the last task-record changes or T7's last answer did not reach us), "Your screen recording is still uploading. Keep this tab open for a few seconds" while the last segment flushes, and **what happens next** directly under it. The explainer folds on the way out. The result is announced through one page-level live region that outlives the room. §8's thank-you burst and the pass belong to people being welcomed in; a candidate mid-trial is neither.

### Surface rules (in addition to §1–6)
1. **The browser's clock is never authoritative.** Every number on the clock comes from a server deadline and a `nowMs` offset (`useServerClock`); nothing in the UI can move it.
2. **A destructive or irreversible act is confirmed plainly, in as few sentences as the facts need** — Start, Finish early. Start states three: the minutes begin on confirm, there is no pause or restart, the whole screen is recorded. They use `AlertDialog` on the stage's dark panel (`DIALOG_PANEL`), with the primary action in `AZURE`/`AZURE_INK`.
3. **Say only what is true of the rules.** The briefing states the minutes, the single attempt, what happens at zero, the file limits, that the whole screen is recorded and what stopping the share does, and that reading the brief after Start is part of the time; those come from `modules.ts` and the same constants the server enforces, never typed twice. Identity assignments and corrections in a brief are **rendered from the test's slots**, not retyped. A brief never asks the candidate to name a final image: the slot names it (`T1 - 001`), in Drive too.
4. **One glow.** The stage wash is borrowed from §8; do not add a second.
5. **The briefing carries no image.** Nothing the briefing returns is signed; the source images and datasets appear only once the attempt is in progress. Datasets show as text chips until then.
6. **After the clock, say what is still arriving.** At zero the room locks, but a file already travelling is kept — 30 s for a final image, 10 minutes for a working file — and shows "Still arriving…" — **only once the clock has run out**; a screen lock mid-test is not that. The room also waits on the task record's last save (for the upload grace, no longer). The lock must never imply an upload in flight is lost.


### Registry: freelancer surfaces

- **End date** is a segmented preset control (`SEGMENT_ITEM_CLASS`) plus a Pick-a-date popover. Orange text means access ends within a week.
- **Page pickers** group by teamspace in an accordion with "N of M" counts. Checked boxes use `SELECT_BOX_CLASS`.
- **Access history** is a hairline timeline with 6px dots; red only for revoked or expired.
- **Freelancer chip** is the greyscale attribute chip. The Account facet hides until it has something to filter.
