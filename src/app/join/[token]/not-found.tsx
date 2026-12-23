import { Unlink } from 'lucide-react';
import { NoticePage } from '@/components/public/NoticePage';

/**
 * A link that does not resolve: mistyped, or replaced by a newer invite (a
 * re-send rotates the link and the old one stops working). One message for
 * every refusal, deliberately — telling a stranger WHY a token failed would let
 * them probe which ones exist.
 */
export default function JoinNotFound() {
  return (
    <NoticePage icon={<Unlink />} title="This link isn’t active">
      Onboarding links are personal, and a new one replaces the old. Open the most recent
      “Welcome to BLUU ROCK” email, or reply to it and we’ll send you a fresh link.
    </NoticePage>
  );
}
