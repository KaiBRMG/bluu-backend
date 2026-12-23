'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { Button, Card, Skeleton, cardVariants } from '@heroui/react';
import { TextQuestion } from '@/components/public/FormFields';
import { LoadError } from '@/components/states/LoadError';
import { getModule } from '@/lib/training/modules';
import type { MeResponse, ModuleSummary, TestSummary } from '@/lib/training/types';
import { api, ApiError, useServerClock } from '../_lib/api';
import { TERMINAL } from '../_lib/format';
import { Shell } from '../_components/Shell';
import { SignedInAside } from '../_components/SignedInAside';
import { StateChip } from '../_components/StateChip';

/** The test to talk about on a card: the live one, else the open one, else the next to come, else the last. */
function focusTest(module: ModuleSummary): TestSummary {
  return (
    module.tests.find((t) => t.state === 'in-progress') ??
    module.tests.find((t) => t.state === 'open') ??
    module.tests.find((t) => !TERMINAL.has(t.state)) ??
    module.tests[module.tests.length - 1]
  );
}

function NameStep({ onSaved }: { onSaved: () => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/training/name', { method: 'POST', body: { name } });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="flex max-w-md flex-col gap-6 pt-12 sm:pt-20">
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Welcome to training</h1>
        <p className="text-base leading-relaxed text-muted">
          Before you start, tell us your full name. It is how the team will know your work.
        </p>
      </div>
      <TextQuestion
        label="Full name"
        value={name}
        onChange={(v) => { setName(v); setError(''); }}
        error={error}
        autoComplete="name"
        maxLength={80}
        autoFocus
      />
      <Button type="submit" size="lg" className="self-start" isPending={busy} isDisabled={name.trim().length < 2}>
        {busy ? 'Saving…' : 'Continue'}
      </Button>
    </form>
  );
}

/**
 * `/training/home` — what is on for this candidate.
 *
 * First visit asks for a name (once, ever). After that: one row per module,
 * the whole row a link, saying in a line what is next. The list is built for
 * more modules than the one that exists today.
 */
export default function TrainingHomePage() {
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [error, setError] = useState('');
  const { sync } = useServerClock();

  const [refreshKey, setRefreshKey] = useState(0);
  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    api<MeResponse>('/api/training/me')
      .then((data) => {
        if (cancelled) return;
        sync(data.nowMs);
        // One module is the whole product for this person: go straight in. The module's own
        // "Your training" link comes back with `?list=1`, which is the only way to see this list.
        const only = data.modules.length === 1 ? getModule(data.modules[0].id) : null;
        if (data.name && only && !new URLSearchParams(window.location.search).has('list')) {
          router.replace(`/training/${only.path}`);
          return;
        }
        setMe(data);
        setError('');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/training');
          return;
        }
        setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [router, sync, refreshKey]);

  return (
    <Shell aside={me ? <SignedInAside name={me.name} email={me.email} /> : null}>
      {error ? (
        <div className="pt-16"><LoadError message={error} onRetry={reload} /></div>
      ) : !me ? (
        <div className="flex flex-col gap-4 pt-16" aria-busy="true">
          <span className="sr-only" role="status">Loading…</span>
          <Skeleton className="h-9 w-48 rounded-xl" />
          <Skeleton className="mt-6 h-24 rounded-3xl" />
        </div>
      ) : !me.name ? (
        <NameStep onSaved={reload} />
      ) : (
        <div className="pt-12 pb-20 sm:pt-16">
          <h1 className="text-2xl font-semibold text-balance sm:text-3xl">Hi {me.name.split(' ')[0]}</h1>
          {me.modules.length === 0 ? (
            <Card className="mt-8 gap-2 p-6">
              {/* True whether the module is off, this address was removed, or it was never added: say what is true for all three. */}
              <h2 className="text-base font-semibold">There is no training open to you right now</h2>
              <p className="text-sm text-muted">
                If you were told a test is running, check that you are signed in with the email address the team added.
                {me.email && <> You are signed in as <span className="break-all text-foreground">{me.email}</span>.</>} To
                use a different address, sign out and sign in again.
              </p>
            </Card>
          ) : (
            <>
              <p className="mt-3 text-base text-muted">Here is what is open to you.</p>
              <ul className="mt-8 flex flex-col gap-3">
                {me.modules.map((module) => {
                  const def = getModule(module.id);
                  const test = focusTest(module);
                  if (!def || !test) return null;
                  return (
                    <li key={module.id}>
                      <Link
                        href={`/training/${def.path}`}
                        prefetch={false}
                        className={`${cardVariants().base()} group flex-row items-center gap-4 p-5 transition-colors outline-none hover:bg-surface-secondary focus-visible:status-focused`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                            <h2 className="text-lg font-semibold">{def.title}</h2>
                            <StateChip state={test.state} />
                          </div>
                          <p className="mt-1.5 text-sm text-muted">{test.id} · {test.title}</p>
                        </div>
                        <ArrowRight className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </Shell>
  );
}
