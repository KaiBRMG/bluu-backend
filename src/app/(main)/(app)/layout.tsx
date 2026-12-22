import AppFrame from "@/components/frame/AppFrame";
import { LegacyPageProviders } from "@/components/LegacyPageProviders";

/**
 * The frame, mounted once for every page that has one. A route group, so URLs are
 * unchanged; `auth/*` and `onboarding/*` sit beside it in `(main)/` and get no
 * frame. Because this is a layout, a navigation swaps only `children` — the
 * sidebar, header and their state survive it (final-redesign.md step 2).
 */
export default function AppGroupLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppFrame>
      <LegacyPageProviders>{children}</LegacyPageProviders>
    </AppFrame>
  );
}
