'use client';

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="card space-y-3 py-5" role="status" aria-label="Loading">
      <div className="h-4 w-36 animate-pulse rounded bg-slate-200" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-12 w-full animate-pulse rounded-lg bg-slate-100" />
      ))}
    </div>
  );
}

export function ReceiptMakerSkeleton() {
  return (
    <div
      className="grid items-start gap-6 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:gap-8"
      role="status"
      aria-label="Loading receipt maker"
    >
      <div className="space-y-3">
        <div className="card h-56 animate-pulse bg-white" />
        <div className="card h-14 animate-pulse bg-white" />
        <div className="card h-14 animate-pulse bg-white" />
      </div>
      <div className="space-y-4">
        <div className="card h-16 animate-pulse bg-white" />
        <div className="h-96 animate-pulse rounded-2xl border border-stone-200 bg-stone-100" />
      </div>
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading details">
      <div className="card h-28 animate-pulse bg-white" />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card h-44 animate-pulse bg-white" />
        <div className="card h-44 animate-pulse bg-white" />
      </div>
    </div>
  );
}
