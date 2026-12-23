import { BootPhase } from "@/contexts/BootLoaderContext";

/**
 * The instant before the frame's own layout (or an `auth/*` / `onboarding/*`
 * page) resolves. It draws nothing: it keeps whatever already covers the window,
 * the boot animation or the frame's skeleton, up until there is a frame.
 */
export default function Loading() {
  return <BootPhase name="route" />;
}
