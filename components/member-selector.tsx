'use client';

import { useState } from 'react';
import { api } from '@/lib/api/client';
import type { BillingMember } from '@/lib/api/types';
import { formatDisplayPhone } from '@/lib/countries';
import { receiptDay } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { useDebounced } from '@/lib/use-debounced';
import { CountryCodePhoneInput } from './country-code-phone-input';
import { FloatingDropdown } from './floating-dropdown';
import { Icon } from './icon';

/**
 * Client section for Receipt Maker:
 * Select Existing Member or + New Member. Member selection is mandatory before saving a receipt.
 */
export function MemberDetailsFields({
  memberCode,
  memberName,
  memberPhone,
  phoneError,
  selectedMember,
  onFieldChange,
  onSelectMember,
  onCreateMemberClick,
}: {
  memberCode: string;
  memberName: string;
  memberPhone: string;
  phoneError?: string;
  selectedMember: BillingMember | null;
  onFieldChange: (
    patch: Partial<{
      memberCode: string;
      memberName: string;
      memberPhone: string;
    }>,
  ) => void;
  onSelectMember: (member: BillingMember | null) => void;
  onCreateMemberClick: () => void;
}) {
  const [searching, setSearching] = useState(false);
  const [search, setSearch] = useState('');
  const [focused, setFocused] = useState(false);
  const [searchBoxEl, setSearchBoxEl] = useState<HTMLDivElement | null>(null);

  const trimmed = search.trim();
  const debounced = useDebounced(searching && !selectedMember ? trimmed : '', 200);
  const matches = useApi(
    (signal) =>
      debounced.length >= 2
        ? api.searchBillingMembers(debounced, { signal })
        : Promise.resolve([] as BillingMember[]),
    debounced.length >= 2 ? `billing-member-search:${debounced}` : '',
  );

  const list = matches.data ?? [];
  const showResults =
    searching &&
    !selectedMember &&
    focused &&
    debounced.length >= 2 &&
    !matches.loading &&
    !matches.error;

  return (
    <>
      <div className="sm:col-span-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={searching && !selectedMember}
            onClick={() => {
              if (selectedMember) {
                onSelectMember(null);
                setSearching(true);
              } else {
                setSearching((open) => !open);
                setSearch('');
              }
            }}
            className={`min-h-9 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              searching && !selectedMember
                ? 'border-[#51463F] bg-[#51463F] text-white'
                : 'border-[#DDD6C5] bg-white text-[#51463F] hover:bg-[#F7F5EE]'
            }`}
          >
            Select Existing Member
          </button>
          <button
            type="button"
            className="btn min-h-9 border-[#B6A369] bg-[#E2DCC7]/60 px-3 py-1.5 text-sm font-semibold text-[#302B27] hover:bg-[#E2DCC7]"
            onClick={() => {
              setSearching(false);
              setSearch('');
              onCreateMemberClick();
            }}
          >
            <Icon name="plus" className="size-3.5" />
            New Member
          </button>
        </div>
      </div>

      {searching && !selectedMember && (
        <div className="relative sm:col-span-2">
          <label className="label" htmlFor="memberSearch">Member ID, Name or WhatsApp Number</label>
          <div ref={setSearchBoxEl} className="relative">
            <Icon
              name="search"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#887E63]"
            />
            <input
              id="memberSearch"
              className="input pl-9 pr-9"
              maxLength={80}
              autoComplete="off"
              autoFocus
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showResults}
              aria-controls={showResults && list.length > 0 ? 'member-search-results' : undefined}
              value={search}
              onFocus={() => setFocused(true)}
              onClick={() => setFocused(true)}
              onChange={(e) => {
                setFocused(true);
                setSearch(e.target.value);
              }}
            />
            {matches.loading && debounced.length >= 2 && (
              <Icon
                name="spinner"
                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-[#887E63]"
              />
            )}
          </div>

          {matches.error && (
            <p className="mt-1 text-xs text-red-700" role="alert">
              {matches.error}
            </p>
          )}

          <FloatingDropdown
            open={showResults}
            anchorEl={searchBoxEl}
            onClose={() => setFocused(false)}
            preferredMaxHeight={240}
            minWidth={240}
            className="rounded-lg border border-[#DDD6C5] bg-white shadow-lg"
          >
            {list.length > 0 ? (
              <ul
                id="member-search-results"
                className="min-h-0 flex-1 divide-y divide-[#EEE9DC] overflow-y-auto overscroll-contain"
                role="listbox"
              >
                {list.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-[#F7F5EE]"
                      onClick={() => {
                        setFocused(false);
                        setSearching(false);
                        setSearch('');
                        onSelectMember(m);
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-[#302B27]">
                          {m.name}
                        </span>
                        <span className="block truncate text-xs text-[#6E654E]">
                          <span className="font-mono font-semibold text-[#51463F]">
                            {m.memberCode}
                          </span>
                          {m.mobile && <span> · {formatDisplayPhone(m.mobile)}</span>}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                        <span className="rounded bg-[#E2DCC7] px-1.5 py-0.5 text-[11px] font-medium text-[#51463F]">
                          {m.status}
                        </span>
                        {m.membershipPlanName && (
                          <span className="max-w-28 truncate text-[11px] text-[#6E654E]">
                            {m.membershipPlanName}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
                <span className="text-[#6E654E]">No member found.</span>
                <button
                  type="button"
                  className="btn-primary min-h-8 px-3 py-1 text-xs"
                  onClick={() => {
                    setFocused(false);
                    setSearching(false);
                    setSearch('');
                    onCreateMemberClick();
                  }}
                >
                  + New Member
                </button>
              </div>
            )}
          </FloatingDropdown>
        </div>
      )}

      {selectedMember && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[#C9BD96] bg-[#E2DCC7]/55 px-3 py-2.5 text-sm text-[#302B27] sm:col-span-2">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="min-w-0">
                <span className="font-mono font-semibold">{selectedMember.memberCode}</span>
                {' · '}
                <span className="font-medium">{selectedMember.name}</span>
                {selectedMember.mobile && (
                  <span className="text-[#51463F]"> · {formatDisplayPhone(selectedMember.mobile)}</span>
                )}
              </div>
              <div className="space-y-0.5 text-xs text-[#6E654E]">
                <p>
                  <span className="font-medium text-[#51463F]">Current Membership:</span>{' '}
                  {selectedMember.membershipPlanName ? (
                    <>
                      <span className="font-medium text-[#302B27]">
                        {selectedMember.membershipPlanName}
                      </span>
                      {' · '}
                      <span className="font-semibold text-[#51463F]">{selectedMember.status}</span>
                    </>
                  ) : (
                    'No active plan'
                  )}
                </p>
                {(selectedMember.membershipStartDate || selectedMember.membershipExpiryDate) && (
                  <p>
                    {selectedMember.membershipStartDate && (
                      <>
                        <span className="font-medium text-[#51463F]">Start:</span>{' '}
                        {receiptDay(selectedMember.membershipStartDate)}
                      </>
                    )}
                    {selectedMember.membershipStartDate && selectedMember.membershipExpiryDate && ' · '}
                    {selectedMember.membershipExpiryDate && (
                      <>
                        <span className="font-medium text-[#51463F]">Expiry:</span>{' '}
                        {receiptDay(selectedMember.membershipExpiryDate)}
                      </>
                    )}
                  </p>
                )}
                {selectedMember.upcomingMemberships && selectedMember.upcomingMemberships.length > 0 && (
                  <div className="pt-1">
                    <p className="font-medium text-[#51463F]">
                      Upcoming Memberships ({selectedMember.upcomingMemberships.length}):
                    </p>
                    <ul className="mt-0.5 space-y-0.5">
                      {selectedMember.upcomingMemberships.map((u) => (
                        <li key={u.id} className="text-[11px] text-[#51463F]">
                          {u.planName} · {receiptDay(u.startDate)} → {receiptDay(u.expiryDate)} ·{' '}
                          <span className="font-semibold">{u.status}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              className="shrink-0 text-xs font-medium text-[#51463F] underline underline-offset-2"
              onClick={() => {
                onSelectMember(null);
                setSearching(false);
                setSearch('');
              }}
            >
              Change
            </button>
          </div>

          <div>
            <label className="label" htmlFor="memberCode">Member ID</label>
            <input
              id="memberCode"
              className="input bg-[#F1F0E9]"
              readOnly
              value={memberCode}
            />
          </div>

          <div>
            <label className="label" htmlFor="memberName">Member Name</label>
            <input
              id="memberName"
              className="input bg-[#F1F0E9]"
              readOnly
              value={memberName}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="label" htmlFor="memberPhone">WhatsApp Number</label>
            <CountryCodePhoneInput
              id="memberPhone"
              value={memberPhone}
              error={phoneError}
              onChange={(next) => onFieldChange({ memberPhone: next })}
            />
            {phoneError && (
              <p className="mt-1 text-xs text-red-700" role="alert">
                {phoneError}
              </p>
            )}
          </div>
        </>
      )}
    </>
  );
}
