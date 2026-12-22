'use client';

import { useCallback, useEffect, useState } from 'react';
import { Modal } from '@heroui/react';
import { PostsTable, type PostAction } from '@/components/smm/shared/PostsTable';
import { useSmmPosts } from '@/hooks/useSmmPosts';
import type { SmmPost } from '@/types/firestore';

/**
 * Large dialog listing every post the caller has scheduled, paginated.
 * Row actions bubble up to the dashboard, which owns the post/bonus dialogs.
 */
export function ShowAllPostsDialog({
  open,
  onOpenChange,
  refreshKey,
  onAction,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  refreshKey: number; // bumped by the parent after a mutation to force a reload
  onAction: (action: PostAction, post: SmmPost) => void;
}) {
  const { fetchAllPosts } = useSmmPosts();
  const [posts, setPosts] = useState<SmmPost[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (p: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAllPosts(p);
      setPosts(data.posts);
      setTotalPages(data.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load posts');
    } finally {
      setLoading(false);
    }
  }, [fetchAllPosts]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a fetch: the loading state is set as it starts
    if (open) load(page);
  }, [open, page, load, refreshKey]);

  // Reset to the first page whenever the dialog is opened afresh.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setPage(1);
  }

  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className="sm:max-w-4xl">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>All posts</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="text-foreground">
            <PostsTable
              posts={posts}
              columns={['accountName', 'postDate', 'postLink', 'caption']}
              actions={['view', 'edit', 'delete', 'bonus']}
              // A refresh keeps the rows: swapping them for a skeleton drops focus
              // out of the dialog, and Escape with it.
              loading={loading && posts.length === 0}
              error={error}
              onRetry={() => load(page)}
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
              onAction={onAction}
            />
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
