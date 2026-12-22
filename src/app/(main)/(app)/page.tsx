"use client";

import { useState } from "react";
import { Alert } from "@heroui/react";
import { useUserData } from "@/hooks/useUserData";
import { useNotifications } from "@/hooks/useNotifications";
import { isFreelancer } from "@/lib/userAccess";
// TEMP ANALYTICS — remove after data collection (see src/lib/temp-analytics/).
import {
  useTempAnalyticsScreenshot,
  TEMP_ANALYTICS_HOME_UIDS,
} from "@/lib/temp-analytics/useTempAnalyticsScreenshot";
import { canUseGrowthTracking } from "@/lib/growth/access";
import { GrowthHomeWidget } from "@/components/growth/GrowthHomeWidget";
import { TasksHomeWidget } from "@/components/tasks/TasksHomeWidget";
import { HomeAnnouncements } from "@/components/home/HomeAnnouncements";
import { ShiftCard } from "@/components/home/ShiftCard";
import { NotificationsCard } from "@/components/home/NotificationsCard";
import { LocalTimeCard } from "@/components/home/LocalTimeCard";
import { PinnedResourcesCard } from "@/components/home/PinnedResourcesCard";

/**
 * Home, the Today pattern (REDESIGN.md §4.4): what needs the reader leads —
 * announcements, then their shift, tasks and unread notifications — with
 * their clocks and pins beside it. No greeting: the header names the page.
 *
 * Every async part gates the boot loader with its own `home-*` phase
 * (boot-loading-screen.md); the group lives in the user menu, and so does the
 * feedback link the old Welcome card carried.
 */
export default function Home() {
  const { userData } = useUserData();
  const { notifications } = useNotifications();

  // TEMP ANALYTICS — one-off home-screen capture, allowlisted to specific users
  // (not the whole roster, unlike the CA-portal pages). Fires once per user, ever.
  useTempAnalyticsScreenshot('home', { onlyUids: TEMP_ANALYTICS_HOME_UIDS });

  // Expiry is judged against the moment Home opened (render must stay pure).
  const [now] = useState(Date.now);
  const announcements = notifications.filter(
    (n) => n.announcement === true && !n.dismissedByUser &&
      (!n.announcementExpiry || n.announcementExpiry.toMillis() > now),
  );

  const freelancer = isFreelancer(userData);
  const showTimeTracking = userData?.permittedPageIds?.includes('time-tracking') ?? false;
  // The same pages `checkGrowthAccess` accepts, so the widget never renders for
  // someone whose every request would be refused.
  const showGrowth = canUseGrowthTracking(userData?.permittedPageIds);
  // Waiting for an admin, not an error the user caused (the explanation is at
  // the end of onboarding, /onboarding/done). Only once the doc has arrived, so
  // it never flashes during boot.
  const isUnassigned = !!userData && !freelancer && (userData.groups?.[0] || 'unassigned') === 'unassigned';

  return (
    <div className="flex flex-col gap-6">
      <HomeAnnouncements announcements={announcements} />

      {isUnassigned && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>You are not in a group yet</Alert.Title>
            <Alert.Description>An admin will add you to one. Pages that come with your group appear once they do.</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        {/* What needs the reader now. */}
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          {showTimeTracking && <ShiftCard />}
          <TasksHomeWidget />
          <NotificationsCard />
        </div>

        {/* Their figures and shortcuts. */}
        <div className="flex min-w-0 flex-col gap-6">
          <LocalTimeCard />
          {!freelancer && <PinnedResourcesCard />}
          {showGrowth && <GrowthHomeWidget />}
        </div>
      </div>
    </div>
  );
}
