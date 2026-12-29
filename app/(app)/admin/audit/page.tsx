'use client';

import { useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { ListSkeleton, UpdatingIndicator } from '@/components/skeletons';
import { api } from '@/lib/api/client';
import { receiptDate, receiptTime } from '@/lib/format';
import { useApi } from '@/lib/use-api';

const ACTIONS = [
  '',
  'LOGIN',
  'LOGOUT',
  'LOGIN_LOCKED_OUT',
  'RECEIPT_CREATED',
  'RECEIPT_REISSUED',
  'RECEIPT_VOIDED',
  'RECEIPT_DELETED',
  'RECEIPT_DOWNLOADED',
  'RECEIPT_PRINTED',
  'MEMBER_CREATED',
  'MEMBER_UPDATED',
  'MEMBER_RENEWED',
  'MEMBER_ARCHIVED',
  'MEMBER_RESTORED',
  'PLAN_CREATED',
  'PLAN_UPDATED',
  'PLAN_ARCHIVED',
  'PLAN_RESTORED',
  'CATALOGUE_CREATED',
  'CATALOGUE_UPDATED',
  'SETTINGS_UPDATED',
  'PAPER_SETTINGS_UPDATED',
  'MEMBER_ID_SETTINGS_UPDATED',
  'PT_SETTINGS_UPDATED',
  'LOGO_UPDATED',
  'LOGO_REMOVED',
  'ASSET_UPLOADED',
  'ASSET_REMOVED',
  'STAFF_CREATED',
  'STAFF_UPDATED',
  'STAFF_PT_UPDATED',
  'STAFF_ACTIVATED',
  'STAFF_DEACTIVATED',
  'STAFF_PASSWORD_RESET',
  'ADMIN_CREATED',
  'ADMIN_UPDATED',
  'ADMIN_ACTIVATED',
  'ADMIN_DEACTIVATED',
  'ADMIN_PASSWORD_RESET',
];

export default function AuditLogPage() {
  const { isAdmin } = useAuth();
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);

  const list = useApi(
    (signal) =>
      isAdmin
        ? api.listAuditLogs({ action: action || undefined, page, pageSize: 30 }, { signal })
        : Promise.resolve(null),
    isAdmin ? `audit:${action}:${page}` : '',
  );

  if (!isAdmin) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#302B27]">Activity Log</h1>
          <p className="text-xs text-[#6E654E]">
            Security and billing audit events (Asia/Kolkata IST).
          </p>
        </div>
        <select
          aria-label="Filter by action"
          className="input w-full sm:w-56"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All actions</option>
          {ACTIONS.filter(Boolean).map((a) => (
            <option key={a} value={a}>
              {a.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
      </div>

      {list.error ? (
        <div className="alert space-y-2" role="alert">
          <p>{list.error}</p>
          <button type="button" className="btn" onClick={list.reload}>
            Retry
          </button>
        </div>
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.data.length === 0 ? (
        <p className="card py-8 text-center text-sm text-[#6E654E]">
          No activity logs found.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="card overflow-hidden p-0">
            <ul className="divide-y divide-[#EEE9DC]">
              {list.data.data.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="chip bg-[#E2DCC7] text-[11px] text-[#51463F]">
                        {log.action.replaceAll('_', ' ')}
                      </span>
                      {log.actorRole && (
                        <span className="chip bg-[#F1F0E9] text-[10px] text-[#6E654E]">
                          {log.actorRole}
                        </span>
                      )}
                      <span className="font-medium text-[#302B27]">
                        {log.actorName ?? 'System'}
                      </span>
                    </div>
                    <p className="break-words text-xs text-[#51463F]">{log.summary}</p>
                  </div>
                  <span className="shrink-0 text-xs text-[#6E654E]">
                    {receiptDate(log.createdAt)}, {receiptTime(log.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#6E654E]">
            <span className="flex flex-wrap items-center gap-2">
              <span>
                Page {list.data.page} of {list.data.totalPages} · {list.data.total} event(s)
              </span>
              {list.loading && <UpdatingIndicator />}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn"
                disabled={page >= list.data.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
