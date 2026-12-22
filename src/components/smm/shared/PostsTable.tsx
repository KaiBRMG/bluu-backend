'use client';

import { format } from 'date-fns';
import { FileTextIcon } from 'lucide-react';
import { Button, Popover, Skeleton } from '@heroui/react';
import { LinkWithCopy } from '@/components/smm/shared/LinkWithCopy';
import { RowMenu } from '@/components/smm/shared/RowMenu';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { Pages } from '@/components/tables/Pages';
import { PlainTable } from '@/components/tables/PlainTable';
import type { SmmPost } from '@/types/firestore';

export type PostColumnKey = 'accountName' | 'postDate' | 'postLink' | 'caption';

const COLUMN_LABELS: Record<PostColumnKey, string> = {
  accountName: 'Account',
  postDate: 'Post Date',
  postLink: 'Post Link',
  caption: 'Caption',
};

export type PostAction = 'view' | 'edit' | 'delete' | 'bonus';

const ACTION_LABELS: Record<PostAction, string> = {
  view: 'View',
  edit: 'Edit',
  delete: 'Delete',
  bonus: '💰 Submit for Bonus',
};

/** A long caption is cut short; pressing it shows the whole of it. */
function CaptionCell({ caption }: { caption: string }) {
  if (!caption) return <span className="text-muted">—</span>;
  if (caption.length <= 30) return <span>{caption}</span>;
  return (
    <Popover>
      <Button variant="ghost" size="sm" className="px-1 font-normal">{caption.slice(0, 30)}…</Button>
      <Popover.Content className="max-w-80">
        <Popover.Dialog aria-label="Full caption">
          <p className="text-sm break-words whitespace-pre-wrap">{caption}</p>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

/**
 * Column-configurable posts table shared by "Show All Posts" and the account
 * dialog's Content tab. Pagination renders only when totalPages is provided.
 */
export function PostsTable({
  posts,
  columns,
  actions,
  loading,
  error,
  onRetry,
  page,
  totalPages,
  onPageChange,
  onAction,
}: {
  posts: SmmPost[];
  columns: PostColumnKey[];
  actions: PostAction[];
  loading: boolean;
  /** Why the load failed; a failed load never reads as "no posts". */
  error?: string | null;
  onRetry: () => unknown;
  page?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  onAction: (action: PostAction, post: SmmPost) => void;
}) {
  if (loading) {
    return (
      <div className="flex flex-col gap-2" role="status" aria-label="Loading posts">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-10 w-full rounded-lg" />)}
      </div>
    );
  }
  if (error) return <LoadError message={error} onRetry={onRetry} />;
  if (posts.length === 0) return <PageEmptyState icon={FileTextIcon} title="No posts found" />;

  const cellValue = (post: SmmPost, col: PostColumnKey) => {
    switch (col) {
      case 'accountName':
        return <span className="font-medium">{post.accountName}</span>;
      case 'postDate':
        return (
          <span className="whitespace-nowrap">
            {post.postDate ? format(new Date(post.postDate), 'PPp') : '—'}
          </span>
        );
      case 'postLink':
        return post.postLink
          ? <LinkWithCopy url={post.postLink} className="max-w-48" />
          : <span className="text-muted">—</span>;
      case 'caption':
        return <CaptionCell caption={post.caption} />;
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <PlainTable aria-label="Posts">
        <thead className="table__header">
          <tr>
            {columns.map(col => <th key={col} className="table__column">{COLUMN_LABELS[col]}</th>)}
            {actions.length > 0 && <th className="table__column w-12"><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody className="table__body">
          {posts.map(post => (
            <tr key={`${post.accountId}-${post.id}`} className="table__row">
              {columns.map(col => <td key={col} className="table__cell">{cellValue(post, col)}</td>)}
              {actions.length > 0 && (
                <td className="table__cell text-right">
                  <RowMenu
                    label={`Actions for the ${post.accountName} post`}
                    actions={actions.map(a => ({ id: a, label: ACTION_LABELS[a], danger: a === 'delete' }))}
                    onAction={id => onAction(id as PostAction, post)}
                  />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </PlainTable>
      {page !== undefined && totalPages !== undefined && onPageChange && (
        <Pages page={page} totalPages={totalPages} onPageChange={onPageChange} />
      )}
    </div>
  );
}
