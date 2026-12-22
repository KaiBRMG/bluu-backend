'use client';

import { Pagination } from '@heroui/react';

/** Page numbers with gaps past seven pages. Nothing for a single page. */
export function Pages({ page, totalPages, onPageChange }: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;

  const numbers = Array.from({ length: totalPages }, (_, i) => i + 1)
    .filter(p => totalPages <= 7 || p === 1 || p === totalPages || Math.abs(p - page) <= 1);

  return (
    <Pagination className="justify-center">
      <Pagination.Content>
        <Pagination.Item>
          <Pagination.Previous isDisabled={page === 1} onPress={() => onPageChange(page - 1)}>
            <Pagination.PreviousIcon />
            <span>Previous</span>
          </Pagination.Previous>
        </Pagination.Item>
        {numbers.flatMap((p, i) => [
          ...(i > 0 && p - numbers[i - 1] > 1
            ? [<Pagination.Item key={`gap-${p}`}><Pagination.Ellipsis /></Pagination.Item>]
            : []),
          <Pagination.Item key={p}>
            <Pagination.Link isActive={p === page} onPress={() => onPageChange(p)}>{p}</Pagination.Link>
          </Pagination.Item>,
        ])}
        <Pagination.Item>
          <Pagination.Next isDisabled={page === totalPages} onPress={() => onPageChange(page + 1)}>
            <span>Next</span>
            <Pagination.NextIcon />
          </Pagination.Next>
        </Pagination.Item>
      </Pagination.Content>
    </Pagination>
  );
}
