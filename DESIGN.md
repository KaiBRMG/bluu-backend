---
name: Bluu
description: The dark, blue-tinted working console of Bluu Rock MGMT, built on HeroUI.
colors:
  bluu-azure: "oklch(68.97% 0.1230 241.02)"
  azure-ink: "oklch(15% 0.0246 241.02)"
  azure-soft-text: "color-mix(in oklab, oklch(68.97% 0.1230 241.02) 80%, oklch(99.11% 0.0135 241.02) 30%)"
  midnight: "oklch(12.00% 0.0135 241.02)"
  slate-blue: "oklch(21.03% 0.0270 241.02)"
  slate-blue-raised: "oklch(25.70% 0.0203 241.02)"
  slate-blue-high: "oklch(27.21% 0.0203 241.02)"
  control-slate: "oklch(27.40% 0.0135 241.02)"
  segment-slate: "oklch(39.64% 0.0135 241.02)"
  foreground: "oklch(99.11% 0.0135 241.02)"
  control-foreground: "oklch(99.11% 0 0)"
  muted: "oklch(70.50% 0.0270 241.02)"
  separator: "oklch(25.00% 0.0135 241.02)"
  border: "oklch(28.00% 0.0135 241.02)"
  field-edge: "oklch(58.00% 0.0135 241.02)"
  success: "oklch(73.29% 0.1987 149.27)"
  success-ink: "oklch(21.03% 0.0059 149.27)"
  warning: "oklch(82.03% 0.1425 74.80)"
  warning-ink: "oklch(21.03% 0.0059 74.80)"
  danger: "oklch(58.50% 0.2020 23.09)"
  danger-ink: "oklch(99.11% 0 0)"
typography:
  display:
    fontFamily: "Google Sans, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.333
    fontFeature: "tnum"
  headline:
    fontFamily: "Google Sans, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.4
  title:
    fontFamily: "Google Sans, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: "Google Sans, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.5
    fontVariation: "'GRAD' 0"
  label:
    fontFamily: "Google Sans, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.333
rounded:
  xs: "2px"
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  field: "12px"
  2xl: "16px"
  table: "20px"
  3xl: "24px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.bluu-azure}"
    textColor: "{colors.azure-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.3xl}"
    padding: "0 16px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.control-slate}"
    textColor: "{colors.azure-soft-text}"
    rounded: "{rounded.3xl}"
    padding: "0 16px"
    height: "36px"
  button-tertiary:
    backgroundColor: "{colors.control-slate}"
    textColor: "{colors.control-foreground}"
    rounded: "{rounded.3xl}"
    padding: "0 16px"
    height: "36px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.control-foreground}"
    rounded: "{rounded.3xl}"
    padding: "0 16px"
    height: "36px"
  button-ghost-hover:
    backgroundColor: "{colors.control-slate}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.danger-ink}"
    rounded: "{rounded.3xl}"
    padding: "0 16px"
    height: "36px"
  chip:
    backgroundColor: "{colors.control-slate}"
    textColor: "{colors.control-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.2xl}"
    padding: "2px 8px"
  card:
    backgroundColor: "{colors.slate-blue}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.3xl}"
    padding: "16px"
  dialog:
    backgroundColor: "{colors.slate-blue}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.3xl}"
    padding: "24px"
  input:
    backgroundColor: "{colors.slate-blue}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "8px 12px"
  tab-selected:
    backgroundColor: "{colors.segment-slate}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.3xl}"
    padding: "0 16px"
    height: "32px"
  sidebar-item:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "36px"
  sidebar-item-active:
    backgroundColor: "{colors.control-slate}"
    textColor: "{colors.control-foreground}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "36px"
---

# Design System: Bluu

## Overview

**Creative North Star: "Deep Water"**

Bluu is a near-black, blue-tinted depth with one azure light in it. Every neutral carries the same blue hue (241), so the canvas, the cards on it and the controls on those read as one body of water getting lighter towards the surface. Azure is where the light falls: the next action, the current selection, the thing in motion.

People work in this for a whole shift, so the atmosphere stays in the material and out of the way. The frame is thin and never moves, pages follow a small set of fixed patterns, and type is compact and even. Components are soft and solid: filled shapes with generous corners, pill buttons, and few outlines.

The system is HeroUI 3 with a Bluu theme, dark only. This file describes the v2.0 look, taken from finished pages (the `FINISHED` list in `src/eslint.config.mjs`). Pages outside that list, and the Creator Mini App, still show the older look and are not a reference. Colour values are normative in `src/app/globals.css`. Where this file and `REDESIGN.md` §3–§4 disagree, the plan wins.

**Key Characteristics:**
- One hue for every neutral, one azure accent
- Depth from lighter surfaces, not from shadows
- Pill buttons, 24px cards, 12px fields
- Compact 14px type at medium weight, with tabular figures
- A thin, constant frame around six page patterns

### The Reference

![The component reference: fields, buttons, controls, cards, a menu, an alert and a dialog on the dark theme](documentation/design/component-reference.png)

**The Reference Rule.** This image is the measure of the whole system. Every component, on every surface, must look like it belongs in this picture. One that doesn't is not done, whatever else passes.

- **It sets how components look:** shape, corner size, fill, spacing, type weight and state. If this file describes a component differently from the image, the image wins, and this file is corrected.
- **It sets the character of everything else:** dark ground, soft filled shapes, one blue, quiet secondary text, room around each thing. Judge a component the image doesn't show by whether it could sit beside the ones it does.
- **It does not set colour values, content or features.** Colours come from the theme in `src/app/globals.css`. The names, copy and logos in the image are not Bluu's.
- **How to check:** put a screenshot of the finished screen beside the image. They should look like the same app.

Keep the file at `documentation/design/component-reference.png`. Never edit, crop or replace it without the user's decision.

## Colors

A single blue hue runs from near-black to near-white, with azure as the only accent and three status colours that each keep one meaning.

### Primary
- **Bluu Azure** (`--accent`): the primary button, checked controls, the focus ring, the main chart series and work in progress. It is a fill with dark text on it.
- **Azure Ink** (`--accent-foreground`): text and icons on Bluu Azure. White on azure is wrong here.
- **Azure Soft Text** (`--accent-soft-foreground`): azure as text, on secondary buttons and soft chips.

### Neutral
- **Midnight** (`--background`): the canvas, the sidebar and the page header.
- **Slate Blue** (`--surface`, `--overlay`, `--field-background`): cards, dialogs, menus and fields.
- **Slate Blue Raised** and **Slate Blue High** (`--surface-secondary`, `--surface-tertiary`): a layer inside a card, and the frame and header of a table.
- **Control Slate** (`--default`): neutral buttons and chips, and the active sidebar item.
- **Segment Slate** (`--segment`): the selected tab.
- **Foreground** (`--foreground`): body text and headings. **Control Foreground** (`--default-foreground`) is its untinted twin, on Control Slate.
- **Muted** (`--muted`): labels, hints, column headings, placeholders and inactive tabs. It is the only step down from Foreground.
- **Separator** and **Border** (`--separator`, `--border`): dividers and decoration. They are too faint to be the edge of a control.
- **Field Edge** (in `--field-shadow`): the 1px ring around inputs, selects, checkboxes and radios.

### Status
- **Success** (`--success`): finished, approved, paid.
- **Warning** (`--warning`): waiting on something, or about to be a problem.
- **Danger** (`--danger`): failed, rejected, or an action that destroys something. As text it is always `--danger-soft-foreground`.

### Named Rules

**The One Light Rule.** Azure marks the action, the selection or the thing in progress. One primary button per context; if two things glow, neither is lit. The one exception is the logo itself: on signed-out screens the two u's are drawn large in the logo's own azure (`#00b8ff`, `components/brand/BluuMark`), static and decorative. The desktop app's update window shows the same mark, small, beside its progress bar, and the one-time v2.0 welcome window shows it large, drawing itself once.

**The Never Alone Rule.** Colour never carries a state by itself. A word, an icon or a shape says it too.

**The Exact Value Rule.** Colours stay in `oklch()` as written. Danger clears AA under its button text by 0.03 (4.53:1), so rounding it or converting it to hex can fail it.

## Typography

**Display Font:** Google Sans (with the system sans stack)
**Body Font:** Google Sans (with the system sans stack)
**Mono Font:** the system monospace, for codes such as CR0001

**Character:** One friendly, rounded family at compact sizes. Hierarchy comes from weight and from Foreground against Muted more than from size.

### Hierarchy
- **Display** (600, 24px, 1.333): the headline figure of a stat tile. The largest type on an ordinary internal page.
- **Signed-out heading** (600, 30px, 1.2): the heading of the login and the other signed-out screens only.
- **Headline** (600, 20px, 1.4): the heading of an onboarding card or a public notice.
- **Title** (600, 16px, 1.5): the page title in the header. A card's title is smaller: 14px at 500.
- **Body** (500, 14px, 1.5): everything read or typed on internal pages. Running text keeps a readable maximum (about 65ch).
- **Label** (500, 12px, 1.333): column headings, chips, hints and chart labels, usually in Muted. Sentence case.

### Named Rules

**The Tabular Rule.** Money, counts, times and percentages use tabular figures, so columns line up and a ticking clock does not shake.

**The Weight Before Size Rule.** To raise something, first give it weight or Foreground instead of Muted. Reach for a larger size last.

## Layout

One frame surrounds every internal page: a sidebar (256px, or a 56px icon rail when collapsed) and a 48px header holding the title, page actions, Go to, the shift timer and notifications. Both sit on Midnight and are divided from the page by a single separator line. The frame never remounts, and nothing in it moves between pages.

Page content has 24px padding, so work starts 72px from the top. Spacing steps are 4, 8, 12, 16 and 24px: 8px within a control group, 12px within a card, 16–24px between cards and sections. Tables and schedules use the full width; forms and text keep a maximum.

Each page follows one of six patterns, always in the same order of regions:

- **Today:** what needs action, then my figures, then what is coming up.
- **Report:** period and filters, key figures, main chart, the table behind it.
- **Index:** filter bar, table or list, the record in a drawer.
- **Queue:** oldest first, with the evidence and the verdict buttons on the row.
- **Schedule:** range and filters, the grid, gaps stated in words.
- **Form:** sections, fields, then save, with unsaved changes shown.

At 1024px, side columns drop below the main column in order of urgency, and tables scroll sideways inside their own box. Signed-out screens have no card: flat Midnight, the words and the action in a 352px column on the left, and the two u's of the logo large on the right (above the words below 1024px). The browser page that hands back to the app after Google shows the words only, centred. Onboarding keeps its card, on the same flat Midnight. Public forms are phone-first, with 16px field text and targets of at least 44px.

## Elevation & Depth

Depth is tonal. Midnight is the bottom, Slate Blue sits on it, and Slate Blue Raised and High sit inside that. Lighter means nearer. Shadows only finish an edge; they never lift a card off the page.

### Shadow Vocabulary
- **Surface edge** (`box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.14), 0 1px 2px 0 rgba(0, 0, 0, 0.4)`): the hairline around cards and the selected tab.
- **Field edge** (`box-shadow: 0 0 0 1px oklch(58.00% 0.0135 241.02), 0 1px 2px 0 rgba(0, 0, 0, 0.4)`): the clear ring around every field, at least 3.49:1 on every dark surface.
- **Overlay edge** (`box-shadow: 0 0 1px 0 rgba(255, 255, 255, 0.3) inset`): dialogs, menus, popovers and tooltips. Dialogs and drawers also dim the page with a 60% black backdrop.

### Named Rules

**The Rising Light Rule.** To bring something forward, move it one surface step lighter. Never add a drop shadow or a glow.

**The Edge Is A Shadow Rule.** Cards and fields already draw their edge in the shadow token. Adding a border shows it twice, and setting the token to `none` also removes the focus ring.

## Shapes

Corners are generous and get rounder as things get larger. Checkboxes are 6px, sidebar items 8px, fields and tooltips 12px, chips and menu items 16px, tables 20px, and cards, dialogs and popovers 24px. Buttons, tabs and toggles use the same 24px radius at 32–40px high, which makes them pills. Avatars and icon wells are circles. A drawer on the side is square, because it belongs to the window's edge.

Shapes are filled. The outline button exists for the few places where a fill would compete with its surroundings.

Icons are Lucide, 16px beside text and 20px in an icon well.

## Components

Components are soft and solid: filled, rounded, and plain about what they do. They are HeroUI components as shipped, themed through tokens.

### Buttons
- **Shape:** pill (24px radius), 36px high with 16px side padding; small is 32px with 12px, large is 40px. Below 768px each is 4px taller.
- **Primary:** Bluu Azure with Azure Ink. One per context.
- **Secondary:** Control Slate with azure text, for the alternative action.
- **Tertiary:** Control Slate with white text, for cancel and dismiss, and for Sign in with Google, whose blue is lost on azure.
- **Ghost:** no fill until hover, for toolbar and icon buttons. An icon-only button always has a label for assistive tech.
- **Danger and soft danger:** solid red for the confirming step, soft red for the button that leads to it.
- **Hover / Focus:** the fill shifts slightly in 100ms and the button gives a little when pressed. Focus is a 2px azure ring. Under reduced motion neither transition runs.

### Chips
- **Style:** 16px radius, 12px medium text. Soft chips have a 15% tint of their colour behind a lighter text of the same colour.
- **State:** the colour is the meaning (default for not started or over, azure for moving, green for finished, amber for waiting, red for failed), and the word is always there. Attributes that are not states, such as group names, stay neutral.

### Cards / Containers
- **Corner Style:** 24px.
- **Background:** Slate Blue on Midnight. A nested layer uses Slate Blue Raised, without a shadow.
- **Shadow Strategy:** the surface edge only (see Elevation & Depth).
- **Border:** none.
- **Internal Padding:** 16px, with 12px between parts.

### Inputs / Fields
- **Style:** Slate Blue fill, 12px radius, the Field Edge ring. Label above, description or error below, a red asterisk when required.
- **Variant:** always the default one, inside cards too. The secondary variant removes the ring and leaves the field with no visible edge.
- **Focus:** azure ring.
- **Error / Disabled:** a red ring with a message in soft danger text; disabled drops to 50% opacity.

### Token Picker
The one way to choose people, creators, groups, tags or types: anything where the choice is a set of named things. Modelled on Notion's property menu.
- **Opens over its control**, not below it, at the control's width or 320px, whichever is wider. 16px radius.
- **Search row:** what is chosen sits first as tokens (28px, round, 24px picture, a cross to remove), and the cursor follows the last one. The row is Slate Blue Raised with a separator under it.
- **List:** a 12px Muted hint ("Select as many as you like", "Select one"), then only what is *not* chosen, each with its picture. Choosing a row turns it into a token and clears the search. There are no checkmarks.
- **Keyboard:** typing highlights the first match, Enter takes it, Backspace in an empty search removes the last token, Escape closes.
- **Saving:** choices are handed over once, when it closes by any route. A surface that saves on change makes one write and shows one toast. `Select one` closes on the first choice.
- **New labels:** where they can be coined, the last row is Create “…”.
- **Closed:** the field shows the tokens without crosses, or the one picture and name. Never list the same choices again under the field, unless each needs its own control (a shift's accounts and their pay basis).
- **In code:** `components/pickers/TokenPicker`, through `PersonPicker`, `CreatorCombobox` or `GroupSelect` where one fits. Do not build another.
- **Not for:** a short fixed choice such as a status or period (Select or segmented toggle), filters with counts (Filter Bar), or free typing with suggestions (fan, country, timezone: ComboBox).

### Navigation
- **Sidebar:** 36px rows, 14px text, 16px icons, in three parts. Home and the org-wide pages (Resources, Tasks) come first, then **Quick Access**: the five pages opened last, latest first, under a 12px heading. Each of the five is 40px high and names its portal in full (CA Portal) on a Muted 12px line above. A small down-and-right arrow starts under the portal's first letter and points at the page's name, which follows it. The page's icon is centred on the two lines. Both stay fixed. The portal groups sit at the bottom under collapsible 12px headings with no gap between them, and only they scroll. They are collapsed at every app start-up, and opening a page collapses its group. Hover is a faint white wash; the current page is a Control Slate fill with medium weight. Collapsed, it shows icons with the full page name in a tooltip, and a Quick Access icon carries its portal's icon, 11px and Muted, in a notch at its lower right.
- **Tabs:** a tinted track with a Segment Slate pill that slides to the selected tab in 250ms. Two to four choices inside a page use a segmented toggle.
- **Breadcrumbs:** the header's title is the end of a trail. Portal pages read portal, then page; record pages read portal, page, record. The portal is Muted text, not a link, because it has no page of its own. Home, Resources, Tasks and Settings show the title alone.

### Tables
- **Style:** a Slate Blue Raised frame (20px radius) around Slate Blue rows. Column headings are 12px Muted, cells 14px with 12px by 16px padding, and rows are split by a faint line.
- **Behaviour:** click a row to open its record in a drawer. Buttons on a row act without opening it. Several people in one cell are an avatar stack: 32px, overlapping, five at most, then `+N`. When the cell edits that list, the stack itself opens the Token Picker: a 14px azure plus sits on the lower right of its last circle, and an empty one is a blank person in a circle with the same plus. Pinned columns have an opaque background.

### Filter Bar
Search, then one menu per filter, in one row above the results. Each choice shows how many rows it would give. Active filters sit below as removable tags with Clear filters. `/` focuses search.

### Dialogs and Drawers
A drawer opens a record, a modal holds a short task, and an alert dialog warns before something is lost. Modals and alert dialogs are 24px-rounded Slate Blue with 24px padding. A modal never opens another modal.

### Empty and Failed States
A 40px icon well, one medium line, one muted line and an action, centred. An empty list says what will appear, a filtered one offers Clear filters, and a failed one turns the well red and offers Retry.

### Charts
Labels are 12px Muted, grid lines use Separator, and axes have no rules or ticks. The main series is Bluu Azure and comparisons are neutral. The tooltip is a small overlay card with tabular figures.

## Do's and Don'ts

### Do:
- **Do** open `documentation/design/component-reference.png` before designing or changing any component, and compare the result with it.
- **Do** use a HeroUI component as shipped before composing or building one.
- **Do** colour through theme tokens (`bg-surface`, `text-muted`), never through palette classes, hex or white and black overlays.
- **Do** put Azure Ink, not white, on Bluu Azure.
- **Do** keep one primary button per context.
- **Do** give every state a word or a shape as well as its colour.
- **Do** load with skeletons in the shape of the content while the frame, title and filters stay in place.
- **Do** respect reduced motion, and use motion only to show a change of state.

### Don't:
- **Don't** add a refresh button to a page. Reload in the shell's bar is the only one. Retry on a failed load is not a refresh button, and neither is a control that buys new data (Growth Tracking's **Refresh all**), which must confirm first and state the price.
- **Don't** add a border to a card or field; the edge is already in its shadow.
- **Don't** use drop shadows, glows or gradients to create depth.
- **Don't** use the secondary field variant.
- **Don't** set solid Danger as text; use the soft danger text colour.
- **Don't** show a failed load as an empty list.
- **Don't** repeat the page title in the page body, or add a welcome line under it.
- **Don't** copy styling from a page that is not on the finished list.
- **Don't** build a light theme; the light values in the stylesheet are unused.
