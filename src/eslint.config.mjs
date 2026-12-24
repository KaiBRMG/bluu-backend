import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// ─── v2.0 HeroUI migration guard rails (REDESIGN.md §3.5, final-redesign.md §8.6)
// A folder joins FINISHED when its page has been redesigned on HeroUI (§3.8
// step 5). Inside it, shadcn, Radix, Sonner and Tabler imports, raw form/table
// elements, and hard-coded colours (palette classes, white/black overlays, hex)
// are errors, so they cannot slip back. Starts empty in Phase 0.
const FINISHED = [
  // The app frame (Phase 1). `LegacyPageProviders` deliberately sits outside it.
  "components/frame/**",
  "app/(main)/(app)/layout.tsx",
  // The Phase 2 pilot pages and the shared parts they use.
  "app/(main)/(app)/applications/settings/**",
  "app/(main)/(app)/applications/apps-resources/**",
  "components/settings/**",
  "components/people/**",
  "components/states/**",
  "components/creators/CreatorChip.tsx",
  // Phase 3: Home (Today) and the parts only it uses, plus the Clock Out
  // button and its guard (Home and Time Tracking share them).
  "app/(main)/(app)/page.tsx",
  "components/home/**",
  "components/tasks/TasksHomeWidget.tsx",
  "components/ClockOutButton.tsx",
  "hooks/useClockOutGuard.tsx",
  // Phase 3: Tasks (Index) and the rich-text editor it shares with Prompt Library.
  "app/(main)/(app)/applications/apps-tasks/**",
  "components/rich-text/**",
  "lib/taskStatus.ts",
  // Phase 3: Snipping Tool (Index; the grid stays a grid).
  "app/(main)/(app)/applications/snipping-tool/**",
  // Phase 3: Time Tracking (Today).
  "app/(main)/(app)/applications/time-tracking/**",
  "app/(main)/(app)/applications/apps-prompt-library/**",
  "app/(main)/(app)/applications/visual-caption-library/**",
  "components/prompt-library/**",
  "app/(main)/onboarding/**",
  "app/(main)/(app)/admin-portal/sharing/**",
  "components/admin/sharing/**",
  "app/(main)/(app)/admin-portal/notifications/**", "components/admin/notifications/**",
  "app/(main)/(app)/admin-portal/training/**", "components/admin/training/**", "components/tables/**",
  'components/filters/**',
  'components/pickers/**',
  'components/smm/**',
  'app/(main)/(app)/smm-portal/dashboard/**',
  'app/(main)/(app)/smm-portal/admin/**',
  'app/(main)/(app)/smm-portal/xaccounts/**',
  'components/admin/user-management/**',
  'app/(main)/(app)/admin-portal/user-management/**',
  "components/time-tracking/{BreakButton,ShiftRing,TimeInstrument,TodaySessions,SegmentSwatch}.tsx",
  "components/time-tracking/useTodayModel.ts",
  "components/timesheet/**",
  // Phase 4: Shift Management (Schedule) and the shared chart parts.
  "components/charts/**",
  "components/admin/shift-management/**",
  "app/(main)/(app)/admin-portal/shift-management/**",
  // Phase 4: Growth Tracking (Report).
  "components/growth/**",
  "app/(main)/(app)/smm-portal/growth-tracking/**",
  // Phase 5: Creator Management (Index).
  "components/admin/creators/**",
  "app/(main)/(app)/creator-portal/creator-management/**",
  "app/(main)/(app)/creator-portal/onboarding/**",
  "app/(main)/(app)/creator-portal/content-planning/**",
  // Creator Earnings (Report) and the parts the analytics and sales pages share.
  "app/(main)/(app)/creator-portal/onlyfans-analytics/**",
  "components/analytics/**",
  "components/onlymonster/**",
  // Phase 6: Campaigns (Index) and the parts it shares with Custom Requests.
  "app/(main)/(app)/creator-portal/custom-requests/**",
  "app/(main)/(app)/ca-portal/campaigns/**",
  "app/(main)/(app)/ca-portal/shift-calendar/**",
  "app/(main)/(app)/ca-portal/chatter-analytics/**",
  "components/ca-shift-calendar/**",
  "app/(main)/(app)/ca-portal/custom-requests/**",
  "components/campaign/{DecisionBar,EntriesByCreator,EntryDrawer,EntryFields,NewEntryDialog,RequestList,TransferEntryDialog,entryUi,useEntryActions}.tsx",
  "app/(main)/(app)/ca-portal/fan-analytics/**",
  "components/fans/**",
  "components/Hint.tsx",
  "app/(main)/(app)/ca-portal/dashboard/salary/**",
  "components/salary/**",
  "app/(main)/(app)/ca-portal/dashboard/page.tsx",
  "components/shifts/**",
  // The dashboard's disputes column and its dialogs (Queue).
  "components/disputes/**",
  // CA Admin, tab by tab.
  "app/(main)/(app)/ca-portal/admin/**",
  "components/ca-admin/AdminOverview.tsx",
  "components/ca-admin/AdminRates.tsx",
  "components/ca-admin/AdminSalaries.tsx",
  "components/ca-admin/AdminSales.tsx",
  "components/ca-admin/DisputeMovesFeed.tsx",
  "components/ca-admin/OnlyMonsterMappingSection.tsx",
  "components/ca-admin/sales/**",
  // Phase 7: the GoLogin window.
  "app/gologin/**",
  "components/brand/**",
  "components/welcome/**",
  "hooks/useGoLogin{Pins,Sessions}.ts",
  // Phase 8: the public pages.
  "components/public/**",
  "app/{desktop-only,download,join,model-submissions,p,s,terms,training,raffle}/**",
  // Phase 3: login and the signed-out screens (one AuthScreen).
  "components/Login.tsx",
  "components/auth/**",
  "app/(main)/auth/**",
];

const PALETTE =
  "(?:^|\\s|:)(?:bg|text|border|ring|fill|stroke|from|via|to|outline|divide|shadow|decoration|placeholder|caret|accent)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\\d{2,3})?(?:\\x2F\\d+)?(?:\\s|$)|#[0-9a-fA-F]{3,8}\\b";

const PALETTE_MESSAGE =
  "No palette, white/black overlay or hex colours: use theme tokens (bg-surface, text-muted).";

const finishedRules = FINISHED.length
  ? [
      {
        files: FINISHED,
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                { group: ["@/components/ui/*"], message: "Finished pages use @heroui/react, not shadcn (REDESIGN.md §3.5)." },
                { group: ["@radix-ui/*", "radix-ui", "cmdk", "vaul", "react-day-picker"], message: "Finished pages use HeroUI / React Aria." },
                { group: ["sonner"], message: "Use HeroUI Toast in finished pages." },
                { group: ["@tabler/icons-react"], message: "Lucide only (REDESIGN.md §3.1)." },
              ],
            },
          ],
          "no-restricted-syntax": [
            "error",
            {
              selector: "JSXOpeningElement[name.name=/^(button|input|select|textarea|table)$/]",
              message: "Use the HeroUI component, or register a custom one (REDESIGN.md §3.6).",
            },
            {
              selector: `JSXAttribute[name.name='className'] Literal[value=/${PALETTE}/]`,
              message: PALETTE_MESSAGE,
            },
            {
              selector: `JSXAttribute[name.name='className'] TemplateElement[value.raw=/${PALETTE}/]`,
              message: PALETTE_MESSAGE,
            },
            {
              // Any string, not only className: tones are often kept in lookup tables.
              selector: "Literal[value=/(?:^|\\s|:)text-danger(?:\\s|$)/]",
              message: "Red text is text-danger-soft-foreground; --danger fails contrast as text (REDESIGN.md §3.4).",
            },
          ],
        },
      },
    ]
  : [];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    rules: {
      // React Compiler advice. The compiler is off, and most hits are hooks that
      // load data on mount: worth reading, not worth failing on.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      // `{ secret: _secret, ...rest }` is how a field is kept out of a response.
      "@typescript-eslint/no-unused-vars": ["warn", { ignoreRestSiblings: true }],
    },
  },
  {
    // Plain Node scripts, run by hand; next.config loads its analyzer the same way.
    files: ["scripts/**", "next.config.ts"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  ...finishedRules,
]);

export default eslintConfig;
