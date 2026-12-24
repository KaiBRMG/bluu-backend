import { START_LOADER_SCRIPT } from '@/lib/pageLoad';

/**
 * The start-up loader: a plain screen with the animation. In the page's HTML, so
 * it paints before any bundle, and hidden unless <html> says this is the app
 * starting (lib/pageLoad.ts). `BootLoaderProvider` lifts it. A 1.2.0+ shell
 * draws its own instead and this stays hidden, with nothing downloaded.
 */
export default function StartLoader() {
  return (
    <>
      <div className="fixed inset-0 z-[100] hidden items-center justify-center bg-background [html[data-page-load=start]_&]:flex">
        <video
          data-start-loader
          className="size-24 object-contain"
          muted
          loop
          playsInline
          aria-label="Loading Bluu"
          suppressHydrationWarning
        />
      </div>
      <script dangerouslySetInnerHTML={{ __html: START_LOADER_SCRIPT }} />
    </>
  );
}
