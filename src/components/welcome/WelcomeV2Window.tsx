import { ArrowLeft, ArrowRight, RotateCw } from 'lucide-react';
import { Button, Kbd, Modal } from '@heroui/react';
import { BluuMark } from '@/components/brand/BluuMark';

const CONTROLS = [
  { name: 'Back', key: '[', Icon: ArrowLeft },
  { name: 'Forward', key: ']', Icon: ArrowRight },
  { name: 'Reload', key: 'R', Icon: RotateCw },
];

export function WelcomeV2Window({ isOpen, onClose, version, isMac, hasTabs }: {
  isOpen: boolean;
  onClose: () => void;
  version: string;
  isMac: boolean;
  /** Whether this person may open several pages; the bar is described accordingly. */
  hasTabs: boolean;
}) {
  return (
    // Shown once ever, so a stray click outside must not close it. Esc does.
    <Modal.Backdrop isOpen={isOpen} onOpenChange={open => { if (!open) onClose(); }} isDismissable={false}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className="p-0">
          <Modal.Body className="m-0 p-0">
            <Graphic version={version} isMac={isMac} />
            <div className="px-6 pt-6">
              <Modal.Heading className="text-balance text-xl font-semibold">Welcome to Bluu Backend v2.0</Modal.Heading>
              <p className="mt-2 text-pretty text-sm text-muted">
                Bluu has a new look, with the same clear layout from page to page.
              </p>
              <p className="mt-3 text-pretty text-sm text-muted">
                There is also a new bar along the top of the window.{' '}
                {hasTabs
                  ? 'Each page you open gets its own tab there, and these buttons act on the tab you are in:'
                  : 'It names the page you are on, and its buttons move you around:'}
              </p>
              <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-sm">
                {CONTROLS.map(({ name, key, Icon }) => (
                  <li key={name} className="flex items-center gap-2">
                    <Icon className="size-4 text-muted" aria-hidden="true" />
                    {name}
                    <Kbd>
                      <Kbd.Abbr keyValue={isMac ? 'command' : 'ctrl'} />
                      <Kbd.Content>{key}</Kbd.Content>
                    </Kbd>
                  </li>
                ))}
              </ul>
            </div>
          </Modal.Body>
          <Modal.Footer className="m-0 p-6">
            <Button autoFocus onPress={onClose}>Get started</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

/**
 * The top of the v2.0 window: the two u's draw themselves, then the bar comes
 * down over them and its three buttons light in turn. Plays once (globals.css,
 * "The v2.0 welcome"). The bar copies electron/shell-bar.css.
 */
function Graphic({ version, isMac }: { version: string; isMac: boolean }) {
  return (
    <div className="relative h-64 shrink-0 overflow-hidden bg-background" aria-hidden="true">
      <div className="welcome-bar absolute inset-x-0 top-0 flex h-11 items-center gap-2 px-4 text-[13px] font-medium">
        {isMac && (
          <span className="mr-2 flex gap-2">
            {[0, 1, 2].map(i => <span key={i} className="size-3 rounded-full bg-default" />)}
          </span>
        )}
        <span className="flex">
          {CONTROLS.map(({ name, Icon }) => (
            <span key={name} className="welcome-control grid size-7 place-items-center rounded-lg">
              <Icon className="size-4" />
            </span>
          ))}
        </span>
        <span className="flex h-7 w-44 items-center gap-2 rounded-lg bg-surface-secondary pl-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- the app icon the bar shows */}
          <img src="/favicon.ico" alt="" width={20} height={20} className="size-5 rounded-[5px]" />
          Home
        </span>
        <span className="ml-auto tabular-nums text-muted">{version}</span>
      </div>
      <div className="absolute inset-x-0 bottom-0 top-11 grid place-items-center">
        <BluuMark drawn className="h-40 w-auto" />
      </div>
    </div>
  );
}
