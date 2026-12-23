import { PlatformMark, isPlatform } from '@/components/brand/PlatformMark';
import { goLoginOsLabel } from '@/lib/gologin/types';

/**
 * A profile's OS as its platform mark. The full label (Windows 10 or 11, Apple
 * M1 or Intel) is the accessible name and the hover title. Any other OS renders
 * nothing: this team uses only these two, and a guessed mark is worse than none.
 */
export default function OsIcon({ os, osSpec = '', className = 'size-3.5' }: {
  os: string;
  osSpec?: string;
  className?: string;
}) {
  if (!isPlatform(os)) return null;
  const label = goLoginOsLabel(os, osSpec);
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex shrink-0 items-center">
      <PlatformMark platform={os} className={className} />
    </span>
  );
}
