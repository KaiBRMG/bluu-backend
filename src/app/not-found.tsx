import type { Metadata } from 'next';
import { buttonVariants } from '@heroui/styles';
import { Compass } from 'lucide-react';
import { NoticePage } from '@/components/public/NoticePage';

export const metadata: Metadata = { title: 'Page not found · Bluu Rock' };

/**
 * An address with no page behind it. In a browser `/` is the front door, which
 * sends each visitor on; in the desktop app it is Home.
 */
export default function NotFound() {
  return (
    <NoticePage
      icon={<Compass />}
      title="There is no page here"
      // eslint-disable-next-line @next/next/no-html-link-for-pages -- a document request, so the middleware can choose the front door
      action={<a href="/" className={`${buttonVariants({ size: 'lg' })} w-full`}>Go to the start</a>}
    >
      The address may have been typed wrong or cut short. If someone sent you this link, ask them to send it again.
    </NoticePage>
  );
}
