"use client";

import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * What the shadcn pages used to inherit from `SidebarProvider`: Radix `Tooltip`
 * throws without a `TooltipProvider` above it, and `delayDuration={0}` is the
 * delay the pages were written against (ShiftCalendar documents it). Deleted
 * with the last shadcn page in Phase 10. It lives outside `components/frame/`
 * on purpose — that folder is HeroUI-only.
 */
export function LegacyPageProviders({ children }: { children: React.ReactNode }) {
  return <TooltipProvider delayDuration={0}>{children}</TooltipProvider>;
}
