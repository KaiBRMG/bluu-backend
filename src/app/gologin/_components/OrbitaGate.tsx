'use client';

import { AlertDialog } from '@heroui/react';
import type { GoLoginOrbitaState } from '@/types/electron';
import OrbitaProgress from './OrbitaProgress';

/**
 * Covers the window while Orbita is downloading or installing.
 *
 * Orbita is the browser the profiles run in, and its version comes from each
 * profile's own user agent, so a download can begin in the middle of an ordinary
 * Launch. Every other control leads somewhere that fails until it finishes, so
 * there is nothing to dismiss: no Escape, no outside press, no button.
 */
export default function OrbitaGate({ state }: { state: GoLoginOrbitaState }) {
  const downloading = state.phase === 'downloading';
  return (
    <AlertDialog.Backdrop isOpen variant="blur" isDismissable={false} isKeyboardDismissDisabled>
      <AlertDialog.Container size="md">
        <AlertDialog.Dialog aria-busy>
          <AlertDialog.Header>
            <AlertDialog.Heading>
              {downloading ? 'Downloading' : 'Installing'} the Orbita browser
              {state.version ? <span className="font-normal text-muted"> v{state.version}</span> : null}
            </AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body className="flex flex-col gap-4">
            <p>
              {downloading
                ? 'GoLogin profiles run in their own browser. This happens once per version and takes a few minutes.'
                : 'Unpacking and checking it. Almost there. Do not quit Bluu.'}
            </p>
            <OrbitaProgress state={state} />
          </AlertDialog.Body>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
