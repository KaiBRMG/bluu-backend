"use client";

import { useState, useRef, useLayoutEffect, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { House, ChevronLeft, ChevronDown } from "lucide-react";
import type { ResolvedAccess } from "@/types/firestore";
import type { TeamspaceDef, UniversalPageDef } from "@/lib/definitions";
import { meetsMinVersion } from "@/lib/appVersion";
import { readAppVersion } from "@/hooks/useAppVersion";
import { SNIPPING_TOOL_MIN_APP_VERSION } from "@/lib/snips";
import {
  Sidebar as SidebarPrimitive,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { NavUser } from "@/components/sidebar/NavUser";
import { PageIcon } from "@/components/PageIcon";
import { auth } from "@/firebase-config";
import { toast } from "sonner";

// AppLayout (and thus this Sidebar) is mounted per-page, so it remounts on every
// navigation. Persist the scroll offset of the content area at module scope so it
// survives those remounts and the sidebar doesn't jump back to the top.
let savedScrollTop = 0;

/**
 * Pages that do **not** navigate: each spawns its own Electron window, and
 * `main.js` re-checks the page permission server-side (against `accessPath` for
 * that prefix) before the window is created.
 *
 * `route` doubles as the in-window fallback. Two things can send us down it, and
 * both mean "this installed build is older than the feature": the IPC is absent
 * entirely, or main rejects the path because its `SATELLITE_PREFIXES` predates
 * this entry. Either way the surface still works — just inside the main window,
 * with the sidebar rendered around it — while the fleet updates.
 */
const SATELLITE_PAGES: Record<string, { route: string; key: string; minVersion?: string }> = {
  "apps-ofmanager": { route: "/of-manager", key: "of-manager" },
  // GoLogin has no in-window fallback: it needs main-process code that no
  // earlier build has — the Orbita downloader and the session lock's lease. A
  // pre-0.12.0 shell renders the page fine and then cannot launch anything,
  // which is worse than a clean refusal. See `minVersion` below.
  "apps-gologin": { route: "/gologin", key: "gologin", minVersion: "0.12.0" },
};

/**
 * Navigable pages that need a minimum shell, keyed by pageId.
 *
 * Distinct from `SATELLITE_PAGES` above because these pages *do* navigate — they
 * are ordinary routes inside this window, not their own Electron window — so
 * there is no `openSatellite` call for main to refuse. The refusal has to happen
 * here, on the click.
 *
 * **This rail is not the enforcement.** A route is reachable by deep link, by a
 * notification `actionUrl`, and by typing it; the page itself re-checks the
 * floor and renders its own "update required" state. This is what stops a user
 * walking into that state from the one place the app invites them to.
 */
const MIN_VERSION_PAGES: Record<string, string> = {
  // Capture is entirely main-process work (global shortcut, tray item, selection
  // surfaces, desktopCapturer). A pre-0.13.0 shell renders the library fine and
  // then cannot capture anything.
  "apps-snipping-tool": SNIPPING_TOOL_MIN_APP_VERSION,
};

/**
 * A page that navigates normally once the shell is new enough, and refuses with
 * a toast when it is not.
 *
 * It asks for the version on the **click** rather than on render. Two reasons:
 * this tree remounts on every navigation (see the app-shell note in CLAUDE.md),
 * so a render-time check would be an IPC round trip per navigation for a value
 * that cannot change without a restart; and `useAppVersion` memoises the answer
 * at module scope, so the await here is free after the first one.
 */
function VersionGatedPageButton({
  href,
  title,
  icon,
  minVersion,
  isActive,
}: {
  href: string;
  title: string;
  icon?: string | null;
  minVersion: string;
  isActive: boolean;
}) {
  const router = useRouter();

  const open = useCallback(async () => {
    const version = await readAppVersion().catch(() => null);
    if (!meetsMinVersion(version, minVersion)) {
      toast.error(`${title} needs app version ${minVersion} or newer.`, {
        description: "Update the desktop app to use it.",
      });
      return;
    }
    router.push(href);
  }, [href, minVersion, router, title]);

  return (
    <SidebarMenuButton onClick={open} isActive={isActive} tooltip={title}>
      <PageIcon name={icon ?? undefined} />
      <span>{title}</span>
    </SidebarMenuButton>
  );
}

function SatelliteButton({
  pageId,
  title,
  icon,
}: {
  pageId: string;
  title: string;
  icon?: string | null;
}) {
  const router = useRouter();
  const target = SATELLITE_PAGES[pageId];

  const open = useCallback(async () => {
    if (!target) return;
    const api = window.electronAPI?.window;

    // A build too old to run this satellite is refused outright — before the
    // permission check, because it is not a permission problem and there is
    // nothing on the other side of it to show. The page can be granted to
    // someone who has not updated yet; this is what they see.
    if (target.minVersion) {
      const version = await window.electronAPI?.app?.getVersion?.().catch(() => null);
      if (!meetsMinVersion(version, target.minVersion)) {
        toast.error("Access denied");
        return;
      }
    }

    // `onlyfans.openWindow` is the legacy channel, kept for builds that predate
    // the generalised one. It reaches the same handler in main.js.
    const openSatellite =
      api?.openSatellite ??
      (pageId === "apps-ofmanager" ? window.electronAPI?.onlyfans?.openWindow : undefined);
    if (!openSatellite) {
      router.push(target.route);
      return;
    }
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        toast.error("Session expired — sign in again.");
        return;
      }
      const result = await openSatellite(idToken, { path: target.route, key: target.key, title });
      // An older shell doesn't know this prefix. For a satellite with no version
      // floor that is harmless — open it in-window rather than claiming the
      // feature is broken. For one with a floor, the in-window copy would be
      // just as unusable, so it is refused the same way.
      if (result?.error === "invalid-path") {
        if (target.minVersion) toast.error("Access denied");
        else router.push(target.route);
        return;
      }
      // 'already-opening' is a double-click while the access check is in flight —
      // the window is on its way, so saying "could not open" would be wrong.
      if (!result?.success && result?.error !== "already-opening") {
        toast.error(
          result?.error === "forbidden"
            ? `You do not have access to ${title}.`
            : `Could not open ${title}.`,
        );
      }
    } catch {
      toast.error(`Could not open ${title}.`);
    }
  }, [pageId, router, target, title]);

  return (
    <SidebarMenuButton onClick={open} tooltip={title}>
      <PageIcon name={icon ?? undefined} />
      <span>{title}</span>
    </SidebarMenuButton>
  );
}

interface SidebarProps {
  teamspaces: TeamspaceDef[];
  accessiblePages: ResolvedAccess[];
  /** The pages that need no permission, already filtered for this person. */
  universalPages: UniversalPageDef[];
  userData: {
    name: string;
    groupName: string;
    photoURL?: string | null;
  };
}

export default function Sidebar({ teamspaces, accessiblePages, universalPages, userData }: SidebarProps) {
  const pathname = usePathname();
  const { state, toggleSidebar } = useSidebar();

  const sortedTeamspaces = teamspaces
    .slice()
    .sort((a, b) => a.order - b.order)
    .filter((ts) => accessiblePages.some((p) => p.teamspaceId === ts.id));

  const STORAGE_KEY = "sidebar_teamspace_open";

  // Keep the raw persisted map (keyed by teamspace id) rather than deriving it
  // from sortedTeamspaces: teamspaces load asynchronously, so at first mount the
  // list is often empty and deriving here would drop every stored preference.
  // Absence means "expanded" (the default) — see `openMap[ts.id] ?? true` below.
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    } catch {
      return {};
    }
  });

  const toggle = (id: string) =>
    setOpenMap((prev) => {
      // Toggle against the displayed default (expanded) so the first click on a
      // never-toggled teamspace actually collapses it instead of no-op'ing.
      const next = { ...prev, [id]: !(prev[id] ?? true) };
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
      return next;
    });

  // Restore the persisted scroll offset before paint so the remount on navigation
  // doesn't visibly jump to the top; keep it updated as the user scrolls.
  const contentRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = savedScrollTop;
  }, []);

  return (
    <SidebarPrimitive collapsible="icon">
      {/* Header: logo + trigger */}
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <div className="flex items-center justify-between">
              <SidebarMenuButton size="lg" asChild>
                {state === "collapsed" ? (
                  <button onClick={toggleSidebar} className="flex items-center">
                    <Image src="/logo/bluu_uu.svg" alt="Bluu" width={20} height={20} priority style={{ height: '1.25rem', width: 'auto' }} />
                  </button>
                ) : (
                  <Link href="/" prefetch={false}>
                    <Image src="/logo/bluu_long.svg" alt="Bluu" width={120} height={28} priority style={{ height: '1.75rem', width: 'auto' }} />
                  </Link>
                )}
              </SidebarMenuButton>
              {state === "expanded" && (
                <SidebarTrigger className="ml-1 shrink-0" />
              )}
            </div>
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={pathname === "/"}
              tooltip="Home"
            >
              {/* prefetch={false} — rule 9i. Every link in this sidebar sits in
                  the viewport, so Next prefetches the whole menu on mount, and
                  `AppLayout` remounts this tree on every navigation, so it did
                  that again on every click. That treadmill was the single
                  largest source of Fast Origin Transfer. */}
              <Link href="/" prefetch={false}>
                <House />
                <span>Home</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {/* Org-wide pages sit alongside Home, above the teamspaces. They carry
              no page permission, so there is nothing to check here —
              there is no `accessiblePages` entry to look them up in. */}
          {universalPages.map((page) => (
            <SidebarMenuItem key={page.href}>
              <SidebarMenuButton
                asChild
                isActive={pathname.startsWith(page.href)}
                tooltip={page.title}
              >
                {/* prefetch={false} — rule 9i, same reason as Home above. */}
                <Link href={page.href} prefetch={false}>
                  <PageIcon name={page.icon} />
                  <span>{page.title}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent
        ref={contentRef}
        onScroll={(e) => { savedScrollTop = e.currentTarget.scrollTop; }}
      >
        {/* Teamspace groups */}
        {sortedTeamspaces.map((ts) => {
          // `!p.parentPageId` drops sub-items (see PageDef): they are grants on
          // a capability inside another page, with no href to navigate to.
          const pages = accessiblePages
            .filter((p) => p.teamspaceId === ts.id && !p.parentPageId)
            .sort((a, b) => a.order - b.order);
          const isOpen = openMap[ts.id] ?? true;

          return (
            <Collapsible key={ts.id} open={isOpen} onOpenChange={() => toggle(ts.id)}>
              <SidebarGroup>
                <SidebarGroupLabel asChild>
                  <CollapsibleTrigger className="flex w-full items-center justify-between">
                    <span>{ts.name}</span>
                    {isOpen
                      ? <ChevronDown className="size-3.5 shrink-0 opacity-50" />
                      : <ChevronLeft className="size-3.5 shrink-0 opacity-50" />
                    }
                  </CollapsibleTrigger>
                </SidebarGroupLabel>
                <CollapsibleContent>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      {pages.map((page) => (
                        <SidebarMenuItem key={page.pageId}>
                          {SATELLITE_PAGES[page.pageId] ? (
                            <SatelliteButton
                              pageId={page.pageId}
                              title={page.title}
                              icon={page.icon}
                            />
                          ) : page.href && MIN_VERSION_PAGES[page.pageId] ? (
                            <VersionGatedPageButton
                              href={page.href}
                              title={page.title}
                              icon={page.icon}
                              minVersion={MIN_VERSION_PAGES[page.pageId]}
                              isActive={pathname === page.href}
                            />
                          ) : (
                            <SidebarMenuButton
                              asChild
                              isActive={!!page.href && pathname === page.href}
                              tooltip={page.title}
                            >
                              {/* prefetch={false} — rule 9i. This is the big
                                  one: every teamspace page a user can reach is
                                  rendered here, so the default behaviour
                                  prefetched ~25 routes per shell mount. */}
                              <Link href={page.href ?? "#"} prefetch={false}>
                                <PageIcon name={page.icon ?? undefined} />
                                <span>{page.title}</span>
                              </Link>
                            </SidebarMenuButton>
                          )}
                        </SidebarMenuItem>
                      ))}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          );
        })}

      </SidebarContent>

      <SidebarFooter>
        <NavUser user={userData} />
      </SidebarFooter>
      <SidebarRail />
    </SidebarPrimitive>
  );
}
