'use client';

/**
 * The installer page — `/download`, public and unauthenticated (allowlisted in
 * `src/middleware.ts`). Read by a new colleague on a machine with no app on it,
 * and — via `APP_UPDATE.downloadUrl` — by a Windows shell too old to update
 * itself, opened in the system browser. Both want the same thing: the file.
 *
 * **Every button is a direct download.** It points at `/api/download/[platform]`,
 * which 302s to the newest published installer on GitHub Releases — no folder to
 * browse, no "take the newest file", nothing to bump on release. The version on
 * the button is read from `/api/download`, the same lookup the click follows, so
 * the chip can never describe a different file from the one handed over.
 *
 * **No certificate step.** Windows builds are signed through Azure Artifact
 * Signing from v1.0, so there is nothing to trust by hand any more.
 *
 * The Mac decision has a wrong answer with a long tail: the x64 `.dmg` carries
 * no arch suffix, so an Apple Silicon user who takes it runs under Rosetta and
 * keeps taking x64 updates from then on. That is what "Not sure which Mac you
 * have?" is for, and why it sits beside the button rather than in a support doc.
 *
 * The page is written to be skimmed. Everything that is not the instruction, the
 * file, or the decision has been cut.
 */

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, Download, Monitor } from 'lucide-react';
import { Alert, Card, Description, Disclosure, Label, Radio, RadioGroup, buttonVariants } from '@heroui/react';
import { PlatformMark, type Platform } from '@/components/brand/PlatformMark';
import { BrandLogo } from '@/components/public/BrandLogo';
import {
  INSTALLER_PLATFORMS,
  installerHref,
  type InstallerPlatform,
  type InstallerVersions,
} from '@/lib/installers';

const ISSUE_URL = 'https://forms.gle/QPs5gjzvX5TPg2zLA';
const CONTACT_URL = 'https://t.me/KaiJN';

/* ── Platform ───────────────────────────────────────────────────────────── */

/**
 * OS only. Chip architecture is not knowable from the user agent — asking is.
 *
 * `mobile` is checked first because an iPhone's UA says "like Mac OS X", which
 * used to preselect Apple Silicon and offer a phone a `.dmg`. iPadOS reports a
 * desktop Mac UA, so a Mac with touch points is treated as a tablet too.
 */
function detectOs(): 'windows' | 'mac' | 'mobile' | null {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return 'mobile';
  if (/Mac/i.test(ua) && navigator.maxTouchPoints > 1) return 'mobile';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Mac/i.test(ua)) return 'mac';
  return null;
}

/** Detection never changes during a session, so there is nothing to subscribe to. */
const NEVER_CHANGES = () => () => {};

const PLATFORMS: Record<
  InstallerPlatform,
  { name: string; spec: string; mark: Platform; cta: string }
> = {
  windows: {
    name: 'Windows',
    spec: 'Windows 10 or 11 · 64-bit',
    mark: 'win',
    cta: 'Download for Windows',
  },
  // The names are deliberately short. "macOS · Apple Silicon" wrapped to two or
  // three lines between 640 and ~800px and left the row ragged; the Apple mark
  // beside it already says macOS, and the version floor belongs on the spec line.
  'mac-arm': {
    name: 'Apple Silicon',
    spec: 'macOS 12+ · M1 and newer',
    mark: 'mac',
    cta: 'Download for Apple Silicon',
  },
  'mac-intel': {
    name: 'Intel Mac',
    spec: 'macOS 12+ · before 2020',
    mark: 'mac',
    cta: 'Download for Intel Mac',
  },
};

/* ── Pieces ─────────────────────────────────────────────────────────────── */

/** Quotes a control or a filename the reader has to find on their own screen. */
function Ui({ children }: { children: React.ReactNode }) {
  return <span className="rounded-md bg-default px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-foreground">{children}</span>;
}

const LINK = 'rounded-sm font-medium text-link underline underline-offset-4 outline-none focus-visible:status-focused';

/**
 * The download button. A plain same-tab link: the redirect ends in a file, so
 * the browser downloads it and the page stays put.
 *
 * `version` is three-state. `undefined` — the lookup has not answered — holds
 * the chip's width with an invisible placeholder, so the button does not widen
 * (and shove the instruction beside it) when the number lands. `null` — no
 * answer — drops the chip; a version is never guessed.
 */
function DownloadButton({
  platform,
  version,
  onClick,
}: {
  platform: InstallerPlatform;
  version: string | null | undefined;
  onClick: () => void;
}) {
  return (
    <a href={installerHref(platform)} onClick={onClick} className={`${buttonVariants({ size: 'lg' })} w-full sm:w-auto`}>
      <Download className="size-4" aria-hidden />
      {PLATFORMS[platform].cta}
      {version === undefined ? (
        <span aria-hidden className="invisible tabular-nums">v0.0.0</span>
      ) : (
        version && <span className="tabular-nums">v{version}</span>
      )}
    </a>
  );
}

const NO_VERSIONS: InstallerVersions = { windows: null, 'mac-arm': null, 'mac-intel': null };

/* ── Page ───────────────────────────────────────────────────────────────── */

export default function DownloadPage() {
  const detected = useSyncExternalStore(NEVER_CHANGES, detectOs, () => null);

  // An explicit pick always wins; until there is one the detected OS decides,
  // and Windows is the answer when nothing is known. A Mac preselects Apple
  // Silicon because that is the safer wrong guess — see the file header.
  const [picked, setPicked] = useState<InstallerPlatform | null>(null);
  const choice: InstallerPlatform = picked ?? (detected === 'mac' ? 'mac-arm' : 'windows');

  // `null` while the lookup is in flight — see `DownloadButton`.
  const [versions, setVersions] = useState<InstallerVersions | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/download')
      .then((res) => (res.ok ? (res.json() as Promise<InstallerVersions>) : null))
      .then((data) => {
        if (!cancelled) setVersions({ ...NO_VERSIONS, ...data });
      })
      .catch(() => {
        // The buttons work without it — only the version chip is missing.
        if (!cancelled) setVersions(NO_VERSIONS);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // The link 302s to a ~100 MB file and the page itself never changes, so
  // without this a click looks like it did nothing and gets repeated — two
  // copies in Downloads. Keyed by platform so switching tabs does not carry it.
  const [started, setStarted] = useState<InstallerPlatform | null>(null);

  const isMac = choice !== 'windows';

  return (
    <main className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-10 sm:px-6 sm:py-14">
        <header className="flex flex-col gap-6 pb-4">
          <BrandLogo />
          <h1 className="text-2xl font-semibold text-balance">Download Bluu Backend</h1>
        </header>

        {/* The link usually arrives in a chat app, so a phone is a common first
            visit. The choice stays (it may be for later), but they are told first
            that nothing here installs on the device in hand. */}
        {detected === 'mobile' && (
          <Alert status="accent">
            <Alert.Indicator><Monitor className="size-4" aria-hidden /></Alert.Indicator>
            <Alert.Content>
              <Alert.Title>Bluu Backend is a desktop app</Alert.Title>
              <Alert.Description>Open this page on your Windows PC or Mac to install it.</Alert.Description>
            </Alert.Content>
          </Alert>
        )}

        <Card className="gap-6 p-5 sm:p-6">
          <RadioGroup value={choice} onChange={(value) => setPicked(value as InstallerPlatform)}>
            <Label>Your computer</Label>
            <div className="mt-1 grid gap-3 md:grid-cols-3">
              {INSTALLER_PLATFORMS.map((id) => (
                <Radio
                  key={id}
                  value={id}
                  className="mt-0 rounded-2xl border border-border p-3 transition-colors hover:bg-default data-[selected=true]:border-accent data-[selected=true]:bg-accent-soft"
                >
                  <Radio.Content className="w-full">
                    <Radio.Control><Radio.Indicator /></Radio.Control>
                    <PlatformMark platform={PLATFORMS[id].mark} className="size-4" />
                    {PLATFORMS[id].name}
                  </Radio.Content>
                  <Description>{PLATFORMS[id].spec}</Description>
                </Radio>
              ))}
            </div>
          </RadioGroup>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
            <DownloadButton
              platform={choice}
              version={versions === null ? undefined : versions[choice]}
              onClick={() => setStarted(choice)}
            />
            <p className="text-sm text-muted">
              {isMac ? (
                <>Open the <Ui>.dmg</Ui> and drag Bluu Backend into Applications.</>
              ) : (
                <>Run the installer. If Windows warns you, choose <Ui>More info</Ui> and then <Ui>Run anyway</Ui>.</>
              )}
            </p>
          </div>

          {/* Mounted from the first paint so assistive tech is already watching
              the region when the message arrives. */}
          <p role="status" className="flex gap-2 text-sm text-muted empty:hidden">
            {started === choice && (
              <>
                <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
                Your download is starting. It will be in your browser’s downloads when it finishes.
              </>
            )}
          </p>

          {/* Without scripting the choice cannot be changed, so every installer
              stays reachable as a plain link. */}
          <noscript>
            <div className="flex flex-col gap-2 text-sm">
              {INSTALLER_PLATFORMS.map((id) => (
                <a key={id} href={installerHref(id)} className={LINK}>{PLATFORMS[id].name}</a>
              ))}
            </div>
          </noscript>
        </Card>

        {isMac && (
          <Card className="p-0">
            <Disclosure>
              <Disclosure.Heading>
                <Disclosure.Trigger className="flex min-h-13 w-full items-center justify-between gap-4 rounded-3xl px-5 sm:px-6 text-left text-sm font-medium">
                  Not sure which Mac you have?
                  <Disclosure.Indicator />
                </Disclosure.Trigger>
              </Disclosure.Heading>
              <Disclosure.Content>
                <Disclosure.Body className="flex flex-col gap-4 px-3 pt-1 pb-4 text-sm text-muted sm:px-4">
                  <p>Open the Apple menu at the top left of the screen, then <Ui>About This Mac</Ui>.</p>
                  <dl className="grid gap-x-5 gap-y-2 sm:grid-cols-[auto_1fr] sm:items-baseline">
                    <dt>It says <Ui>Chip</Ui>: Apple M1 or newer</dt>
                    <dd className="font-medium text-foreground">Apple Silicon</dd>
                    <dt>It says <Ui>Processor</Ui>: an Intel Core chip</dt>
                    <dd className="font-medium text-foreground">Intel Mac</dd>
                  </dl>
                  <p>
                    The Intel version also installs on an Apple Silicon Mac, but it runs slower and keeps
                    updating itself to the Intel version.
                  </p>
                </Disclosure.Body>
              </Disclosure.Content>
            </Disclosure>
          </Card>
        )}

        <footer className="mt-10 flex flex-col gap-2 border-t border-separator pt-4 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <span>© 2026 Bluu Rock · Internal use only, not for distribution.</span>
          <span>
            Trouble installing?{' '}
            <a href={ISSUE_URL} target="_blank" rel="noopener noreferrer" className={LINK}>Log an issue</a>{' '}or{' '}
            <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer" className={LINK}>message us</a>.
          </span>
        </footer>
      </div>
    </main>
  );
}
