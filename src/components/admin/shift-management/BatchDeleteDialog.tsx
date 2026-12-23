'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Checkbox, CheckboxGroup, Label, Modal, Skeleton, toast } from '@heroui/react';
import { DateRangeField } from '@/components/filters/DateRangeField';
import { LoadError } from '@/components/states/LoadError';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useBasicUsers } from '@/hooks/useBasicUsers';

/**
 * Delete several people's screenshots over a range of days. Choosing and
 * confirming are two steps of one dialog: a dialog never opens another.
 */
export function BatchDeleteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [deleting, setDeleting] = useState(false);
  return (
    <Modal.Backdrop
      isOpen={open}
      onOpenChange={next => { if (!next && !deleting) onClose(); }}
      isKeyboardDismissDisabled={deleting}
    >
      <Modal.Container size="md">
        <Modal.Dialog>
          <BatchDeleteForm deleting={deleting} setDeleting={setDeleting} onClose={onClose} />
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function BatchDeleteForm({ deleting, setDeleting, onClose }: {
  deleting: boolean;
  setDeleting: (deleting: boolean) => void;
  onClose: () => void;
}) {
  const authFetch = useAuthFetch();
  const { users, loading: usersLoading } = useBasicUsers();
  const today = new Date().toLocaleDateString('en-CA');

  const [selected, setSelected] = useState<string[]>([]);
  const [range, setRange] = useState({ start: '', end: '' });
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [countsError, setCountsError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The ids, not the array: the hook hands over a new array when it re-reads its
  // cache, and every count here is a query per person.
  const userIds = users.map(u => u.uid).join(',');
  const loadCounts = useCallback(async () => {
    if (!userIds) return;
    setCountsError(null);
    try {
      const data = await authFetch(`/api/time-tracking/screenshots/counts?userIds=${encodeURIComponent(userIds)}`);
      setCounts(data.counts ?? {});
    } catch (err) {
      setCountsError(err instanceof Error ? err.message : 'Unknown error');
    }
  }, [authFetch, userIds]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the last error before a refetch
  useEffect(() => { void loadCounts(); }, [loadCounts]);

  // Archived people stay listed: their screenshots are still in storage.
  const withScreenshots = useMemo(
    () => users
      .filter(u => (counts?.[u.uid] ?? 0) > 0)
      .sort((a, b) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' })),
    [users, counts],
  );

  const canDelete = selected.length > 0 && !!range.start && range.start <= range.end;
  const people = `${selected.length} employee${selected.length === 1 ? '' : 's'}`;

  const remove = async () => {
    if (!canDelete) return;
    setDeleting(true);
    setError(null);
    try {
      await authFetch('/api/time-tracking/screenshots/batch-delete', {
        method: 'POST',
        body: JSON.stringify({ userIds: selected, startDate: range.start, endDate: range.end }),
      });
      toast.success(`Screenshots deleted for ${people}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.');
      setConfirming(false);
    } finally {
      setDeleting(false);
    }
  };

  if (confirming) {
    return (
      <>
        <Modal.Header><Modal.Heading>Delete these screenshots?</Modal.Heading></Modal.Header>
        <Modal.Body>
          <p className="text-sm">
            Every screenshot from <strong>{range.start}</strong> to <strong>{range.end}</strong> for{' '}
            <strong>{people}</strong> will be permanently deleted. This cannot be undone.
          </p>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="tertiary" onPress={() => setConfirming(false)} isDisabled={deleting}>Back</Button>
          <Button variant="danger" onPress={() => void remove()} isPending={deleting}>
            {deleting ? 'Deleting…' : 'Delete screenshots'}
          </Button>
        </Modal.Footer>
      </>
    );
  }

  return (
    <>
      <Modal.CloseTrigger />
      <Modal.Header><Modal.Heading>Delete screenshots in bulk</Modal.Heading></Modal.Header>
      <Modal.Body className="flex flex-col gap-5">
        <DateRangeField
          label="Days"
          start={range.start}
          end={range.end}
          max={today}
          onChange={(start, end) => setRange({ start, end })}
        />

        {countsError ? (
          <LoadError message={`Screenshot counts: ${countsError}`} onRetry={loadCounts} />
        ) : usersLoading || !counts ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading employees">
            {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-8 w-full rounded-xl" />)}
          </div>
        ) : withScreenshots.length === 0 ? (
          <p className="text-sm text-muted">No employees have screenshots in storage.</p>
        ) : (
          <CheckboxGroup value={selected} onChange={setSelected} className="gap-0">
            <Label>Employees</Label>
            <div className="mt-2 flex max-h-56 flex-col gap-3 overflow-y-auto p-1">
              {withScreenshots.map(u => (
                <Checkbox key={u.uid} value={u.uid}>
                  <Checkbox.Content className="w-full">
                    <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                    <span className="min-w-0 flex-1 truncate">{u.displayName}{u.isArchived && ' (archived)'}</span>
                    <span className="text-xs tabular-nums text-muted">{counts[u.uid]} in storage</span>
                  </Checkbox.Content>
                </Checkbox>
              ))}
            </div>
          </CheckboxGroup>
        )}

        {error && (
          <Alert status="danger" role="alert">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Nothing was confirmed deleted</Alert.Title>
              <Alert.Description>{error}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="tertiary" onPress={onClose}>Cancel</Button>
        <Button variant="danger" onPress={() => setConfirming(true)} isDisabled={!canDelete}>
          Delete screenshots…
        </Button>
      </Modal.Footer>
    </>
  );
}
