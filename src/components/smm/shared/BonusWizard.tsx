'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { Button, Input, Label, Modal, TextField, toast } from '@heroui/react';
import { useSmmBonus, type SubmitBonusResult } from '@/hooks/useSmmBonus';
import { formatMoney } from '@/lib/smm/format';
import type { SmmPost } from '@/types/firestore';

type Step = 'submit' | 'done';

/**
 * "💰 Submit for Bonus". Collects the like count + screenshot and shows the
 * server's computed payout — all bonus math is server-side.
 *
 * The viral-copy question is NOT asked here: it is answered when the post is
 * scheduled (see {@link ViralCopyDialog}) and stored on the post, so the
 * halving is already decided by the time an SMM applies.
 */
export function BonusWizard({
  post,
  open,
  onOpenChange,
  onSubmitted,
}: {
  post: SmmPost | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmitted?: () => void; // fired after a successful submit so the caller can refresh (e.g. the 💰 marker)
}) {
  const { submitBonus } = useSmmBonus();

  const [step, setStep] = useState<Step>('submit');
  const [numLikes, setNumLikes] = useState('');
  const [screenshotLink, setScreenshotLink] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SubmitBonusResult | null>(null);

  // A fresh form for each post and each opening.
  const [seeded, setSeeded] = useState<{ post: SmmPost | null; open: boolean }>({ post: null, open: false });
  if (seeded.post !== post || seeded.open !== open) {
    setSeeded({ post, open });
    if (open) {
      setStep('submit');
      setNumLikes('');
      setScreenshotLink('');
      setResult(null);
    }
  }

  if (!post) return null;

  const doSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await submitBonus({
        accountId: post.accountId,
        postId: post.id,
        numLikes: Number(numLikes),
        screenshotLink: screenshotLink || undefined,
      });
      setResult(res);
      setStep('done');
      // The submit flagged the post's bonusSubmission server-side; let the caller
      // refetch so the calendar's 💰 marker appears without a manual reload.
      onSubmitted?.();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to submit bonus');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange} isDismissable={!submitting}>
      <Modal.Container size="md" scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          {step === 'submit' && (
            <>
              <Modal.Header>
                <Modal.Heading>Submit your post information</Modal.Heading>
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-3 text-foreground">
                <div className="space-y-1 rounded-lg border border-border p-3 text-sm">
                  <p className="break-words"><span className="text-muted">Post link: </span>{post.postLink || '—'}</p>
                  <p>
                    <span className="text-muted">Post date: </span>
                    {post.postDate ? format(new Date(post.postDate), 'PPp') : '—'}
                  </p>
                  <p>
                    <span className="text-muted">Uploaded from: </span>
                    {post.sourceAccName || 'not recorded — no network bonus'}
                  </p>
                  {post.isViralCopy && (
                    <>
                      <p className="break-words">
                        <span className="text-muted">Original Link: </span>{post.originalLink}
                      </p>
                      <p className="text-xs text-muted">
                        Declared as a copied viral post when scheduled — this bonus is halved.
                      </p>
                    </>
                  )}
                </div>
                <TextField fullWidth autoFocus variant="secondary" type="number" value={numLikes} onChange={setNumLikes}>
                  <Label>Likes generated</Label>
                  <Input min={0} placeholder="e.g. 12000" />
                </TextField>
                <TextField fullWidth variant="secondary" value={screenshotLink} onChange={setScreenshotLink}>
                  <Label>Screenshot link</Label>
                  <Input placeholder="https://..." />
                </TextField>
              </Modal.Body>
              <Modal.Footer>
                <Button variant="tertiary" onPress={() => onOpenChange(false)} isDisabled={submitting}>Cancel</Button>
                <Button onPress={doSubmit} isPending={submitting} isDisabled={!numLikes}>Submit</Button>
              </Modal.Footer>
            </>
          )}

          {step === 'done' && result && (
            <>
              <Modal.Header>
                <Modal.Heading>Bonus submitted</Modal.Heading>
                <p className="text-sm text-muted">Your submission is awaiting admin approval.</p>
              </Modal.Header>
              <Modal.Body className="text-foreground">
                <div className="space-y-1 rounded-lg border border-border p-4 text-center">
                  <p className="text-sm text-muted">{result.status}</p>
                  <p className="text-2xl font-semibold tabular-nums">{formatMoney(result.bonusAmount)}</p>
                  {result.suggestionShareCreated && (
                    <p className="text-xs text-muted">
                      A $2 share was sent to the SMM who suggested this creator page.
                    </p>
                  )}
                </div>
              </Modal.Body>
              <Modal.Footer>
                <Button onPress={() => onOpenChange(false)}>Done</Button>
              </Modal.Footer>
            </>
          )}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
