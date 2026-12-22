import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import ModuleAdmin from '@/components/admin/training/ModuleAdmin';
import ModuleSkeleton from '@/components/admin/training/ModuleSkeleton';
import { getModule, type TrainingModuleId } from '@/lib/training/modules';

/**
 * One training module — `/admin-portal/training/[moduleId]`, inheriting the
 * `training` page permission by path.
 *
 * The id is read here, on the server, and passed down: under Cache Components
 * `params` must be awaited inside `<Suspense>` (same split as
 * `fan-analytics/[fanKey]`). Everything that moves lives in `ModuleAdmin`.
 */
export default function AdminTrainingModulePage({ params }: { params: Promise<{ moduleId: string }> }) {
  return (
    <>
      <Suspense fallback={<ModuleSkeleton />}>
        <ResolvedModule params={params} />
      </Suspense>
    </>
  );
}

async function ResolvedModule({ params }: { params: Promise<{ moduleId: string }> }) {
  const { moduleId } = await params;
  if (!getModule(moduleId)) notFound();
  return <ModuleAdmin moduleId={moduleId as TrainingModuleId} />;
}
