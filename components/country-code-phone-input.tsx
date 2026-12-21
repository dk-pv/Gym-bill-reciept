'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  type Country,
  DEFAULT_COUNTRY,
  filterCountries,
  formatInternationalPhone,
  getCountryByIso,
  parseInternationalPhone,
} from '@/lib/countries';
import { Icon } from './icon';

/**
 * Reusable international phone input:
 * [🇮🇳 +91 ▼] [Mobile Number]
 *
 * - Defaults to India (+91).
 * - Searchable dropdown covering country name, ISO code / aliases, and dialing code.
 * - Auto-detects pasted international numbers (e.g. "+971 501234567") and prevents duplicate codes.
 * - Emits consistent international format (e.g. "+91 9876543210", "+971 501234567") or "" when empty.
 */
export function CountryCodePhoneInput({
  id,
  value,
  onChange,
  disabled = false,
  required = false,
  error,
  ariaLabel,
  onCountryChange,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  ariaLabel?: string;
  onCountryChange?: (country: Country) => void;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const listboxId = `${inputId}-countries`;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const [selectedIso, setSelectedIso] = useState<string>(() =>
    value.trim() ? parseInternationalPhone(value).country.iso : DEFAULT_COUNTRY.iso,
  );
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const parsed = useMemo(
    () => parseInternationalPhone(value, selectedIso),
    [value, selectedIso],
  );
  const activeCountry = value.trim() ? parsed.country : getCountryByIso(selectedIso);
  const nationalDigits = parsed.national;

  const filtered = useMemo(() => filterCountries(query), [query]);

  // Close dropdown on outside click.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  // Focus search input and flip upward when near bottom of viewport / modal.
  useEffect(() => {
    if (!open) return;
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 280 && rect.top > 280);
    }
    const raf = requestAnimationFrame(() => searchRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  function selectCountry(country: Country) {
    setSelectedIso(country.iso);
    setOpen(false);
    setQuery('');
    onCountryChange?.(country);
    if (nationalDigits) {
      onChange(formatInternationalPhone(country, nationalDigits));
    }
  }

  function handleDigitsChange(raw: string) {
    const trimmed = raw.trimStart();

    // If user pastes/types a full international number starting with "+" or "00",
    // detect its country code automatically rather than duplicating the selected code.
    if (trimmed.startsWith('+') || trimmed.startsWith('00')) {
      const detected = parseInternationalPhone(trimmed, activeCountry.iso);
      setSelectedIso(detected.country.iso);
      onCountryChange?.(detected.country);
      const maxLen = Math.max(0, 15 - detected.country.dialCode.slice(1).length);
      const clamped = detected.national.slice(0, maxLen);
      onChange(clamped ? formatInternationalPhone(detected.country, clamped) : '');
      return;
    }

    let digits = raw.replace(/\D/g, '');
    // Prevent duplicate India code when "919876543210" is entered with +91 already selected.
    if (activeCountry.iso === 'IN' && /^91[6-9]\d{9}$/.test(digits)) {
      digits = digits.slice(2);
    }
    if (activeCountry.iso === 'IN' && /^0[6-9]\d{9}$/.test(digits)) {
      digits = digits.slice(1);
    }

    const maxLen = Math.max(0, 15 - activeCountry.dialCode.slice(1).length);
    const clamped = digits.slice(0, maxLen);
    onChange(clamped ? formatInternationalPhone(activeCountry, clamped) : '');
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // Keep parent <dialog> open when dismissing dropdown.
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[activeIndex] ?? filtered[0];
      if (target) selectCountry(target);
    }
  }

  const borderClass = error
    ? 'border-red-400 focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-100'
    : 'border-[#DDD6C5] focus-within:border-[#B6A369] focus-within:ring-2 focus-within:ring-[#E2DCC7]';

  return (
    <div ref={wrapperRef} className="relative min-w-0">
      <div
        className={`flex min-h-10 w-full items-stretch overflow-hidden rounded-lg border bg-white transition-colors ${borderClass} ${
          disabled ? 'bg-[#F1F0E9] text-[#6E654E]' : ''
        }`}
      >
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-label={`Country code ${activeCountry.name} ${activeCountry.dialCode}`}
          onClick={() => {
            setQuery('');
            setActiveIndex(0);
            setOpen((prev) => !prev);
          }}
          className="flex shrink-0 items-center gap-1 border-r border-[#DDD6C5] bg-[#F7F5EE] px-2 text-sm font-medium text-[#302B27] whitespace-nowrap transition-colors hover:bg-[#E2DCC7]/65 focus:bg-[#E2DCC7]/65 focus:outline-none disabled:cursor-not-allowed disabled:opacity-70 sm:gap-1.5 sm:px-2.5"
        >
          <span className="text-base leading-none" aria-hidden="true">
            {activeCountry.flag}
          </span>
          <span className="font-mono text-xs font-semibold tabular-nums sm:text-sm">
            {activeCountry.dialCode}
          </span>
          <Icon
            name="chevron"
            className={`size-3.5 text-[#887E63] transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>

        <input
          id={inputId}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          disabled={disabled}
          required={required}
          aria-label={ariaLabel}
          aria-invalid={!!error}
          value={nationalDigits}
          onChange={(e) => handleDigitsChange(e.target.value)}
          className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-sm text-[#302B27] outline-none disabled:cursor-not-allowed disabled:text-[#6E654E] sm:px-3"
        />
      </div>

      {open && (
        <div
          className={`absolute left-0 z-50 w-full min-w-[15rem] max-w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-[#C9BD96] bg-white shadow-xl ${
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          <div className="border-b border-[#EEE9DC] bg-[#F7F5EE] p-2">
            <div className="relative">
              <Icon
                name="search"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-[#887E63]"
              />
              <input
                ref={searchRef}
                type="text"
                role="searchbox"
                aria-label="Search country or code"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleSearchKeyDown}
                className="min-h-9 w-full rounded-lg border border-[#DDD6C5] bg-white py-1.5 pr-3 pl-8 text-sm text-[#302B27] outline-none focus:border-[#B6A369] focus:ring-2 focus:ring-[#E2DCC7]"
              />
            </div>
          </div>

          <ul
            id={listboxId}
            role="listbox"
            aria-label="Countries"
            className="max-h-56 divide-y divide-[#F1F0E9] overflow-y-auto overscroll-contain"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-sm text-[#6E654E]">
                No country found.
              </li>
            ) : (
              filtered.map((country, idx) => {
                const selected = country.iso === activeCountry.iso;
                const highlighted = idx === activeIndex;
                return (
                  <li key={country.iso} role="option" aria-selected={selected}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectCountry(country)}
                      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors ${
                        selected
                          ? 'bg-[#E2DCC7]/70 font-semibold text-[#302B27]'
                          : highlighted
                            ? 'bg-[#F7F5EE] text-[#302B27]'
                            : 'text-[#51463F] hover:bg-[#F7F5EE]'
                      }`}
                    >
                      <span className="shrink-0 text-base leading-none" aria-hidden="true">
                        {country.flag}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{country.name}</span>
                      <span className="shrink-0 font-mono text-xs text-[#6E654E] tabular-nums">
                        {country.dialCode}
                      </span>
                      {selected && (
                        <Icon name="check" className="size-3.5 shrink-0 text-[#51463F]" />
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
