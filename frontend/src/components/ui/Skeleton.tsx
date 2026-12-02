import React from 'react';
import { cn } from '../../lib/utils';

export interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className }) => (
  <div
    aria-hidden="true"
    className={cn('rounded-xl bg-paper-3 motion-safe:animate-pulse', className)}
  />
);

/** Esqueleto estándar para transiciones de ruta dentro de AppShell. */
export const SkeletonPagina: React.FC = () => (
  <div role="status" aria-label="Cargando pantalla…" className="space-y-4">
    <div className="s-card rounded-2xl p-5 sm:p-6 space-y-3">
      <Skeleton className="h-3.5 w-28" />
      <Skeleton className="h-7 w-56 max-w-full" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
      <div className="s-card rounded-2xl p-4 space-y-2.5">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-7 w-20" />
      </div>
      <div className="s-card rounded-2xl p-4 space-y-2.5">
        <Skeleton className="h-3.5 w-28" />
        <Skeleton className="h-7 w-24" />
      </div>
      <div className="s-card rounded-2xl p-4 space-y-2.5">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-7 w-20" />
      </div>
    </div>
    <div className="s-card rounded-2xl p-5 space-y-3">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-5/6" />
    </div>
  </div>
);

/** Esqueleto del cuerpo del expediente mientras carga el detalle de un miembro. */
export const SkeletonExpediente: React.FC = () => (
  <div role="status" aria-label="Cargando expediente…" className="grid grid-cols-1 @3xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-6 items-start">
    <div className="rounded-2xl border border-rule bg-paper-2/40 p-4 sm:p-5 space-y-4">
      <Skeleton className="h-4 w-44" />
      <Skeleton className="h-14 w-full" />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    </div>
    <div className="space-y-4 @3xl:border-l @3xl:border-rule @3xl:pl-6">
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Skeleton className="h-36 w-full rounded-2xl" />
    </div>
  </div>
);
