import { Suspense } from "react";
import { AuthProvider } from "@/components/AuthProvider";
import { NetworkStatusProvider } from "@/contexts/NetworkStatusContext";
import { UserDataProvider } from "@/hooks/useUserData";
import { BootLoaderProvider } from "@/contexts/BootLoaderContext";
import AuthWrapper from "@/components/AuthWrapper";
import MachineReporters from "@/lib/presence/MachineReporters";
import UpdateAvailableBanner from "@/components/UpdateAvailableBanner";
import EmailMigrationDialog from "@/components/migration/EmailMigrationDialog";
import InputMonitoringPrompt from "@/components/time-tracking/InputMonitoringPrompt";
import WelcomeV2 from "@/components/welcome/WelcomeV2";
import AnnouncementCard from "@/components/announcements/AnnouncementCard";
import DeploymentRefresher from "@/components/DeploymentRefresher";
import TermsUpdateSignOut from "@/components/TermsUpdateSignOut";
import ShellUpdateSignOut from "@/components/ShellUpdateSignOut";
import NavigationWatchdog from "@/components/NavigationWatchdog";
import NavigationProgress from "@/components/NavigationProgress";
import DeepLinkRouter from "@/components/DeepLinkRouter";
import CreatorRosterPrefetch from "@/components/CreatorRosterPrefetch";
import SnipController from "@/components/snips/SnipController";
import LazyProviders from "@/components/LazyProviders";
import FrameSkeleton from "@/components/frame/FrameSkeleton";
import StartLoader from "@/components/StartLoader";
import V2ShellCover from "@/components/V2ShellCover";
import V2ShellGate from "@/components/V2ShellGate";
import { PAGE_LOAD_SCRIPT } from "@/lib/pageLoad";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/next";

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* TEMPORARY (lib/v2Gate.ts): a black window in any shell before 2.0. */}
      <V2ShellCover />
      {/* First, and outside every provider: this is what a new tab or a reload
          paints while the bundles load (lib/pageLoad.ts). */}
      <script dangerouslySetInnerHTML={{ __html: PAGE_LOAD_SCRIPT }} />
      <FrameSkeleton />
      <StartLoader />
      <AuthProvider>
        <NetworkStatusProvider>
          <UserDataProvider>
            {/* Presence, app version and timezone. Outside LazyProviders on
                purpose: "the app is open" and "which zone is this" are true from
                the first paint and while clocked out, so they must not sit behind
                anything that reads clock state. Renders nothing. */}
            <MachineReporters />
            {/* Outside LazyProviders on purpose: it needs no context, and a
                navigation can be clicked (and stall) before the lazily-imported
                providers have finished loading. Mounted on the layout, not in
                AppFrame, so the timer survives navigations instead of being torn
                down with the page. */}
            <NavigationWatchdog />
            {/* Outside LazyProviders for the same reason as the watchdog: a
                `bluu://` link can arrive before the lazily-imported providers
                have loaded — a cold launch from a shared prompt link is exactly
                that case. Renders nothing; it only routes. */}
            <DeepLinkRouter />
            {/* Reads the watchdog's state, so it must sit outside LazyProviders
                with it — a slow navigation is exactly when the lazily-imported
                providers may not have arrived yet, and that is the moment the
                user most needs to be told something is loading.

                The Suspense boundary is required, not decorative: it subscribes
                to an external store, which Cache Components counts as uncached
                dynamic data, and prerendering the route fails outright without a
                boundary to stream it into. `null` is the right fallback — there
                is nothing to show before the first navigation anyway. */}
            <Suspense fallback={null}>
              <NavigationProgress />
            </Suspense>
            {/* Outside LazyProviders so the roster request leaves as early as
                possible — it is a head start on every creator avatar in the app,
                and it needs no context but auth. The Suspense boundary is for the
                same reason as NavigationProgress's: it reads an external store,
                which Cache Components treats as uncached dynamic data. */}
            <Suspense fallback={null}>
              <CreatorRosterPrefetch />
            </Suspense>
            {/* Outside LazyProviders on purpose: it arms a global keyboard
                shortcut and a menu-bar/tray item, which have to work with no page
                open and regardless of clock state — a snip is not a shift
                activity. It needs nothing but auth + the user snapshot, and it
                renders nothing. */}
            <SnipController />
            <LazyProviders>
              <V2ShellGate>
              <BootLoaderProvider>
                <AuthWrapper>
                  {children}
                </AuthWrapper>
                {/* Inside BootLoaderProvider because it waits for the start-up cover
                    to lift. Shown once, to people who updated to a 2.x shell. */}
                <WelcomeV2 />
              </BootLoaderProvider>
              {/* Inside LazyProviders because it reads clock state — the card must
                  never interrupt a shift. Renders nothing unless the user's cohort
                  is armed in emailMigrationConfig.ts. */}
              <EmailMigrationDialog />
              {/* Inside LazyProviders because it reads clock state — its
                  "Restart Bluu" step is only offered while clocked out. Renders
                  nothing off macOS, or unless the user's time-tracking settings
                  turn input monitoring on. */}
              <InputMonitoringPrompt />
              {/* Inside LazyProviders because it reads clock state — a clock-out
                  is what re-arms a "remind me later". Mounted on the layout, not
                  in AppFrame, so the card persists across navigations instead of
                  being torn down with the page. Renders nothing unless an entry
                  in announcementConfig.ts is armed for this user. */}
              <AnnouncementCard />
              {/* Inside LazyProviders because it reads clock state — it only ever
                  signs out a CLOCKED-OUT user, and only after a period of
                  inactivity in this window, when the Terms of Use have been
                  updated since they last signed in. Main window only. */}
              <TermsUpdateSignOut />
              </V2ShellGate>
              {/* Signs out on the first start after a desktop update. Inside
                  LazyProviders because it clocks out an open shift first. */}
              <ShellUpdateSignOut />
              {/* Outside the gate: it decides when the gate opens. */}
              <UpdateAvailableBanner />
              {/* Also inside LazyProviders, and for the same reason: it reads
                  clock state to make sure a forced reload never lands mid-shift.
                  Main window only — a satellite must not reload under an
                  operator. */}
              <DeploymentRefresher />
              <SpeedInsights />
              <Analytics />
            </LazyProviders>
          </UserDataProvider>
        </NetworkStatusProvider>
      </AuthProvider>
    </>
  );
}
