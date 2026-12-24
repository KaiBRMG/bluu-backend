import { Unlink } from 'lucide-react';
import { NoticePage } from '@/components/public/NoticePage';

/**
 * A shared prompt that does not resolve: unknown token, revoked link, archived
 * or deleted prompt. One message for every refusal, on purpose: telling them
 * apart would let a stranger probe which tokens once existed.
 */
export default function SharedPromptNotFound() {
  return (
    <NoticePage icon={<Unlink />} title="This link is no longer available" footer="Shared from the Bluu Rock MGMT prompt library.">
      The person who shared this prompt can stop sharing it at any point. Ask whoever sent it to share a new link.
    </NoticePage>
  );
}
