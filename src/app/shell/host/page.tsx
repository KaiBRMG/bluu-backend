import HostRunnerLoader from './_components/HostRunnerLoader';

/**
 * The desktop shell's hidden service host. Never shown and never linked to: the
 * shell loads it in a window of its own (documentation/electron.md, "The
 * service host"). No app frame, notifications or onboarding.
 */
export default function ShellHostPage() {
  return <HostRunnerLoader />;
}
