'use client';

import dynamic from 'next/dynamic';

/** Client-only: everything it does depends on the shell's bridge. */
export default dynamic(() => import('./HostRunner'), { ssr: false });
