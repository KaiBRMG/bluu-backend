"use client";

import dynamic from "next/dynamic";

const loadTimeTracking = () => import("@/contexts/TimeTrackingContext").then((m) => m.TimeTrackingProvider);
const loadNotifications = () => import("@/hooks/useNotifications").then((m) => m.NotificationsProvider);

// Nested, so on their own the second would start downloading only once the first
// had arrived and rendered. The whole app waits for both: ask for them together.
if (typeof window !== "undefined") {
  // A failure is reported by the render below, which asks again.
  loadTimeTracking().catch(() => {});
  loadNotifications().catch(() => {});
}

const TimeTrackingProvider = dynamic(loadTimeTracking, { ssr: false });
const NotificationsProvider = dynamic(loadNotifications, { ssr: false });

export default function LazyProviders({ children }: { children: React.ReactNode }) {
  return (
    <NotificationsProvider>
      <TimeTrackingProvider>
        {children}
      </TimeTrackingProvider>
    </NotificationsProvider>
  );
}
