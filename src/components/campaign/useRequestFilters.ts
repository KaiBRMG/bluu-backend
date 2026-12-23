'use client';

import { useCallback, useEffect, useState } from 'react';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';

export interface RequestFilters {
  /** Whose requests: a creator's or a chat agent's, never both. */
  creator: string | null;
  agent: string | null;
  types: string[];
  q: string;
  completed: boolean;
  /** Archived requests instead of the rest. */
  archived: boolean;
}

/** The full list's filters, kept in the address. */
export function useRequestFilters() {
  const [filters, setFilters] = useState<RequestFilters>(() => {
    const params = readUrlParams();
    const creator = params.get('creator');
    return {
      creator, agent: creator ? null : params.get('agent'), types: params.getAll('type'), q: params.get('q') ?? '',
      completed: params.get('completed') === '1', archived: params.get('archived') === '1',
    };
  });

  useEffect(() => {
    const params = new URLSearchParams();
    if (filters.creator) params.set('creator', filters.creator);
    if (filters.agent) params.set('agent', filters.agent);
    filters.types.forEach(type => params.append('type', type));
    if (filters.q) params.set('q', filters.q);
    if (filters.completed) params.set('completed', '1');
    if (filters.archived) params.set('archived', '1');
    writeUrlParams(params);
  }, [filters]);

  const change = useCallback((changes: Partial<RequestFilters>) => setFilters(prev => ({ ...prev, ...changes })), []);
  return [filters, change] as const;
}
