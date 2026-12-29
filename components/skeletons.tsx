'use client';

import { Icon } from './icon';

/** Subtle inline indicator shown while refreshing data that is already on screen. */
export function UpdatingIndicator({ label = 'Updating…' }: { label?: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full bg-[#E2DCC7]/80 px-2.5 py-0.5 text-[11px] font-medium text-[#51463F]"
      role="status"
      aria-live="polite"
    >
      <Icon name="spinner" className="size-3 animate-spin text-[#51463F]" />
      <span>{label}</span>
    </span>
  );
}

/** Compact skeleton rows for lazy-loaded panels and expandable accordion lists. */
export function PanelRowSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 py-2 sm:col-span-2" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-10 w-full rounded-lg" />
      ))}
    </div>
  );
}

/** Generic list placeholder preserving BAR N BOX warm palette. */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="card space-y-3 py-5" role="status" aria-label="Loading">
      <div className="skeleton h-4 w-36" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-12 w-full rounded-lg" />
      ))}
    </div>
  );
}

/** Matches Receipt Maker 2-column desktop editor + receipt preview + mobile sticky bottom bar. */
export function ReceiptMakerSkeleton() {
  return (
    <div
      className="grid items-start gap-6 pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:gap-6 lg:pb-0"
      role="status"
      aria-label="Loading receipt maker"
    >
      <div className="space-y-3">
        <div className="card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="space-y-1.5">
              <div className="skeleton h-4 w-24" />
              <div className="skeleton h-3 w-40" />
            </div>
            <div className="skeleton size-5 rounded-full" />
          </div>
          <div className="flex flex-wrap gap-2 border-t border-[#EEE9DC] pt-3">
            <div className="skeleton h-9 w-44 rounded-lg" />
            <div className="skeleton h-9 w-32 rounded-lg" />
          </div>
        </div>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="card flex items-center gap-3 py-3.5">
            <div className="skeleton size-9 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="skeleton h-4 w-40 max-w-[70%]" />
              <div className="skeleton h-3 w-28 max-w-[50%]" />
            </div>
            <div className="skeleton size-5 shrink-0 rounded-full" />
          </div>
        ))}
      </div>

      <div className="hidden space-y-3 lg:block">
        <div className="card flex items-center gap-1.5 p-2.5">
          <div className="skeleton h-9 w-20 rounded-lg" />
          <div className="skeleton h-9 flex-1 rounded-lg" />
          <div className="skeleton h-9 w-24 rounded-lg" />
          <div className="skeleton h-9 w-16 rounded-lg" />
          <div className="skeleton h-9 w-24 rounded-lg" />
        </div>
        <div className="rounded-2xl border border-[#DDD6C5] bg-[#E2DCC7]/65 p-6">
          <div className="mx-auto w-[100mm] max-w-full space-y-4 rounded-sm bg-[#D8CCB4]/75 p-6">
            <div className="skeleton mx-auto h-5 w-44 bg-[#C9BD96]/70" />
            <div className="skeleton mx-auto h-3 w-52 bg-[#C9BD96]/55" />
            <div className="skeleton h-px w-full bg-[#C9BD96]/70" />
            <div className="flex justify-between">
              <div className="skeleton h-3 w-24 bg-[#C9BD96]/60" />
              <div className="skeleton h-3 w-24 bg-[#C9BD96]/60" />
            </div>
            <div className="skeleton h-px w-full bg-[#C9BD96]/70" />
            <div className="space-y-2">
              <div className="skeleton h-3 w-36 bg-[#C9BD96]/60" />
              <div className="skeleton h-3 w-28 bg-[#C9BD96]/55" />
              <div className="skeleton h-3 w-40 bg-[#C9BD96]/55" />
            </div>
            <div className="skeleton h-36 w-full bg-[#C9BD96]/35" />
          </div>
        </div>
      </div>

      {/* Mobile sticky footer placeholder matching Receipt Maker bottom bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#DDD6C5] bg-white/95 pt-2.5 pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.625rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="skeleton h-2.5 w-10" />
            <div className="skeleton h-4 w-20" />
          </div>
          <div className="skeleton h-11 w-24 rounded-lg" />
          <div className="skeleton h-11 w-20 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

/** Matches Saved Receipts desktop table (lg+) and mobile/tablet cards (<lg). */
export function SavedReceiptsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading saved receipts">
      <div className="card hidden overflow-hidden p-0 lg:block">
        <div className="border-b border-[#DDD6C5] bg-[#E2DCC7]/40 px-4 py-3">
          <div className="grid grid-cols-8 gap-3">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="skeleton h-3 w-full" />
            ))}
          </div>
        </div>
        <div className="divide-y divide-[#EEE9DC]">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="grid grid-cols-8 items-center gap-3 px-4 py-3.5">
              <div className="skeleton h-3.5 w-24" />
              <div className="skeleton h-4 w-28" />
              <div className="skeleton h-3.5 w-16" />
              <div className="skeleton h-4 w-16" />
              <div className="skeleton h-3.5 w-12" />
              <div className="skeleton h-3.5 w-20" />
              <div className="skeleton h-3.5 w-24" />
              <div className="skeleton ml-auto h-8 w-14 rounded-lg" />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3 lg:hidden">
        {Array.from({ length: Math.min(rows, 4) }, (_, i) => (
          <div key={i} className="card flex items-center justify-between gap-3 py-3.5">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="skeleton h-3 w-28" />
              <div className="skeleton h-4 w-44 max-w-[85%]" />
              <div className="skeleton h-3 w-36 max-w-[75%]" />
            </div>
            <div className="skeleton h-5 w-16 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Matches inline expanded receipt details (metadata + actions + thermal preview silhouette). */
export function ReceiptDetailInlineSkeleton() {
  return (
    <div
      className="grid gap-4 border-t border-[#DDD6C5] bg-[#F1F0E9]/60 p-4 lg:grid-cols-[minmax(0,1fr)_auto]"
      role="status"
      aria-label="Loading receipt details"
    >
      <div className="space-y-4">
        <div className="grid gap-3 rounded-lg border border-[#DDD6C5] bg-white p-3 sm:grid-cols-2">
          <div className="skeleton h-3.5 w-36" />
          <div className="skeleton h-3.5 w-32" />
          <div className="skeleton h-3.5 w-28" />
          <div className="skeleton h-3.5 w-24" />
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="skeleton h-10 w-32 rounded-lg" />
          <div className="skeleton h-10 w-20 rounded-lg" />
          <div className="skeleton h-10 w-28 rounded-lg" />
        </div>
      </div>
      <div className="hidden rounded-xl border border-[#DDD6C5] bg-[#E2DCC7]/60 p-3 sm:block">
        <div className="skeleton h-64 w-56 rounded-sm bg-[#D8CCB4]/75" />
      </div>
    </div>
  );
}

/** Matches Dashboard KPI strip + Saved Receipts filter card + table/cards. */
export function DashboardSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading dashboard">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <div className="skeleton h-6 w-32" />
          <div className="skeleton h-3 w-56" />
        </div>
        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto">
          <div className="skeleton h-10 w-full rounded-lg sm:w-36" />
          <div className="skeleton h-10 w-full rounded-lg sm:w-28" />
          <div className="skeleton h-10 w-full rounded-lg sm:w-32" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className={`card space-y-2.5 ${i === 0 ? 'border-l-4 border-l-[#B6A369]' : ''}`}
          >
            <div className="skeleton h-3 w-24" />
            <div className="skeleton h-8 w-16" />
            <div className="skeleton h-3 w-32" />
          </div>
        ))}
      </div>

      <div className="space-y-4">
        <div className="space-y-1.5">
          <div className="skeleton h-5 w-32" />
          <div className="skeleton h-3 w-64 max-w-full" />
        </div>
        <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          <div className="skeleton h-10 w-full rounded-lg sm:col-span-2 lg:col-span-4 xl:col-span-2" />
          <div className="skeleton h-10 w-full rounded-lg" />
          <div className="skeleton h-10 w-full rounded-lg" />
          <div className="skeleton h-10 w-full rounded-lg" />
          <div className="skeleton h-10 w-full rounded-lg" />
        </div>
        <SavedReceiptsSkeleton rows={5} />
      </div>
    </div>
  );
}

/** Matches Members desktop table (lg+) and mobile/tablet cards (<lg). */
export function MembersTableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading members">
      <div className="card hidden overflow-hidden p-0 lg:block">
        <div className="border-b border-[#DDD6C5] bg-[#E2DCC7]/40 px-4 py-3">
          <div className="grid grid-cols-8 gap-3">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="skeleton h-3 w-full" />
            ))}
          </div>
        </div>
        <div className="divide-y divide-[#EEE9DC]">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="grid grid-cols-8 items-center gap-3 px-4 py-3.5">
              <div className="skeleton h-3.5 w-20" />
              <div className="skeleton h-4 w-28" />
              <div className="skeleton h-3.5 w-24" />
              <div className="skeleton h-3.5 w-20" />
              <div className="skeleton h-3.5 w-16" />
              <div className="skeleton h-3.5 w-16" />
              <div className="skeleton h-5 w-16 rounded-full" />
              <div className="skeleton ml-auto h-8 w-28 rounded-lg" />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3 lg:hidden">
        {Array.from({ length: Math.min(rows, 4) }, (_, i) => (
          <div key={i} className="card space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="skeleton h-3 w-20" />
                <div className="skeleton h-5 w-40 max-w-[80%]" />
                <div className="skeleton h-3 w-28" />
              </div>
              <div className="skeleton h-5 w-16 shrink-0 rounded-full" />
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-[#EEE9DC] pt-2">
              <div className="skeleton h-8 w-full" />
              <div className="skeleton h-8 w-full" />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="skeleton h-9 w-full rounded-lg" />
              <div className="skeleton h-9 w-full rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Matches Staff desktop table (lg+) and mobile/tablet cards (<lg). */
export function StaffListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading staff">
      <div className="card hidden overflow-hidden p-0 lg:block">
        <div className="border-b border-[#DDD6C5] bg-[#E2DCC7]/40 px-4 py-3">
          <div className="grid grid-cols-9 gap-3">
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i} className="skeleton h-3 w-full" />
            ))}
          </div>
        </div>
        <div className="divide-y divide-[#EEE9DC]">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="grid grid-cols-9 items-center gap-3 px-4 py-3.5">
              <div className="skeleton h-4 w-24" />
              <div className="skeleton h-3.5 w-28" />
              <div className="skeleton h-3.5 w-20" />
              <div className="skeleton h-5 w-14 rounded-full" />
              <div className="skeleton h-5 w-20 rounded-full" />
              <div className="skeleton h-3.5 w-16" />
              <div className="skeleton h-3.5 w-20" />
              <div className="skeleton ml-auto h-3.5 w-8" />
              <div className="skeleton ml-auto h-8 w-28 rounded-lg" />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3 lg:hidden">
        {Array.from({ length: Math.min(rows, 4) }, (_, i) => (
          <div key={i} className="card space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="skeleton h-5 w-36" />
                <div className="skeleton h-3 w-44 max-w-[85%]" />
              </div>
              <div className="skeleton h-5 w-14 shrink-0 rounded-full" />
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-[#EEE9DC] pt-2">
              <div className="skeleton h-8 w-full" />
              <div className="skeleton h-8 w-full" />
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-[#EEE9DC] pt-2">
              <div className="skeleton h-9 w-full rounded-lg" />
              <div className="skeleton h-9 w-full rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Matches Admin Settings tabbed workspace + live sample receipt preview. */
export function SettingsSkeleton() {
  return (
    <div
      className="grid items-start gap-6 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]"
      role="status"
      aria-label="Loading settings"
    >
      <div className="min-w-0 space-y-5">
        <div className="space-y-3">
          <div className="skeleton h-6 w-28" />
          <div className="flex flex-wrap gap-1.5">
            {[116, 108, 96, 128, 144, 132, 124].map((w, i) => (
              <div key={i} className="skeleton h-9 rounded-lg" style={{ width: w }} />
            ))}
          </div>
        </div>
        <div className="card space-y-4">
          <div className="skeleton h-5 w-40" />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="skeleton h-10 w-full rounded-lg" />
            <div className="skeleton h-10 w-full rounded-lg" />
            <div className="skeleton h-20 w-full rounded-lg sm:col-span-2" />
            <div className="skeleton h-10 w-full rounded-lg" />
            <div className="skeleton h-10 w-full rounded-lg" />
            <div className="skeleton h-10 w-full rounded-lg" />
            <div className="skeleton h-10 w-full rounded-lg" />
          </div>
          <div className="flex justify-end gap-2">
            <div className="skeleton h-10 w-24 rounded-lg" />
            <div className="skeleton h-10 w-32 rounded-lg" />
          </div>
        </div>
      </div>

      <div className="hidden rounded-2xl border border-[#DDD6C5] bg-[#E2DCC7]/65 p-6 lg:block">
        <div className="skeleton mx-auto mb-3 h-3 w-36 bg-[#C9BD96]/60" />
        <div className="skeleton mx-auto h-96 w-72 rounded-sm bg-[#D8CCB4]/75" />
      </div>
    </div>
  );
}

/** Matches Membership Plans list/table inside card. */
export function PlanTableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading membership plans">
      <div className="hidden overflow-hidden rounded-xl border border-[#DDD6C5] bg-white sm:block">
        <div className="border-b border-[#DDD6C5] bg-[#E2DCC7]/40 px-4 py-3">
          <div className="grid grid-cols-5 gap-3">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="skeleton h-3 w-full" />
            ))}
          </div>
        </div>
        <div className="divide-y divide-[#EEE9DC]">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="grid grid-cols-5 items-center gap-3 px-4 py-3.5">
              <div className="skeleton h-4 w-32" />
              <div className="skeleton h-4 w-16" />
              <div className="skeleton h-3.5 w-10" />
              <div className="skeleton h-3.5 w-16" />
              <div className="skeleton ml-auto h-8 w-14 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
      <div className="divide-y divide-[#EEE9DC] rounded-xl border border-[#DDD6C5] bg-white sm:hidden">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center justify-between gap-3 px-3.5 py-3">
            <div className="space-y-1.5">
              <div className="skeleton h-4 w-32" />
              <div className="skeleton h-3 w-24" />
            </div>
            <div className="skeleton h-9 w-14 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Matches Products / Catalogue item rows inside CatalogueManager. */
export function CatalogueSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      className="divide-y divide-[#EEE9DC] rounded-lg border border-[#DDD6C5] bg-white"
      role="status"
      aria-label="Loading catalogue items"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-3 px-3 py-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="skeleton h-4 w-40 max-w-[75%]" />
            <div className="skeleton h-3 w-16" />
          </div>
          <div className="flex shrink-0 gap-1.5">
            <div className="skeleton h-9 w-14 rounded-lg" />
            <div className="skeleton h-9 w-20 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Matches Member Details and Staff Details header + 4-stat strip + tab content. */
export function DetailSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading details">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="skeleton h-3 w-28" />
          <div className="flex flex-wrap items-center gap-2">
            <div className="skeleton h-6 w-44" />
            <div className="skeleton h-5 w-20 rounded-full" />
            <div className="skeleton h-5 w-16 rounded-full" />
          </div>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <div className="skeleton h-10 w-full rounded-lg sm:w-20" />
          <div className="skeleton h-10 w-full rounded-lg sm:w-32" />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card space-y-2">
            <div className="skeleton h-3 w-20" />
            <div className="skeleton h-5 w-28" />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-1.5">
        <div className="skeleton h-9 w-24 rounded-lg" />
        <div className="skeleton h-9 w-36 rounded-lg" />
        <div className="skeleton h-9 w-32 rounded-lg" />
      </div>

      <div className="card grid gap-4 sm:grid-cols-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="space-y-1.5">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton h-4 w-40" />
          </div>
        ))}
      </div>
    </div>
  );
}
