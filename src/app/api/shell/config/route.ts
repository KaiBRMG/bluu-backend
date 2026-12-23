import { NextResponse } from 'next/server';
import { withAuth } from '@/lib/middleware/withAuth';
import { getUserById } from '@/lib/services/userService';
import { resolveShellConfigFor, SHELL_SERVICES, SHELL_TABS } from '@/lib/shellServicesConfig';

/**
 * On a developer's own machine (`npm run dev`) everyone gets tabs, so the shell
 * can be tried without adding anyone to a cohort. A deployment is always built
 * for production and never takes that branch.
 */
const TABS = process.env.NODE_ENV === 'development' ? { ...SHELL_TABS, allUsers: true } : SHELL_TABS;

/**
 * Which services this user runs in the desktop shell's service host. Read over
 * HTTP so a renderer that is weeks old still gets the live answer (rule 9c). A
 * client that cannot reach it leaves everything where it is.
 *
 * **Cacheability (rule 9i): `no-store`.** Per-user, and a rollout switch: a
 * stale "on" would undo a rollback. One small request per page load, sent only
 * by shells that have a host. Returns booleans for the caller alone.
 */
export const GET = withAuth(async (_request, token) => {
  const user = await getUserById(token.uid);
  return NextResponse.json(
    resolveShellConfigFor({ uid: token.uid, groups: user?.groups ?? [] }, SHELL_SERVICES, TABS),
    { headers: { 'Cache-Control': 'no-store' } },
  );
});
