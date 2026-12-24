'use client';

import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';
import { createPortal } from 'react-dom';

export type FloatingDropdownCloseReason = 'outside' | 'escape' | 'focus';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Viewport-aware portal dropdown that escapes overflow-clipping ancestors such as
 * `.panel::details-content { overflow: clip }` and `.modal { overflow-y: auto }`.
 *
 * When rendered inside an open `<dialog>` modal, it portals into that `<dialog>` so
 * it stays in the browser Top Layer above the modal backdrop while still positioning
 * with `position: fixed` relative to the viewport.
 */
export function FloatingDropdown({
  open,
  anchorEl,
  boundaryEl,
  onClose,
  children,
  className = '',
  id,
  role,
  ariaLabel,
  preferredMaxHeight = 260,
  minWidth = 0,
  maxWidth,
  matchAnchorWidth = true,
  align = 'left',
  gap = 4,
  margin = 8,
}: {
  open: boolean;
  anchorEl: HTMLElement | null;
  boundaryEl?: HTMLElement | null;
  onClose: (reason: FloatingDropdownCloseReason) => void;
  children: ReactNode;
  className?: string;
  id?: string;
  role?: string;
  ariaLabel?: string;
  preferredMaxHeight?: number;
  minWidth?: number;
  maxWidth?: number;
  matchAnchorWidth?: boolean;
  align?: 'left' | 'right';
  gap?: number;
  margin?: number;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const portalTarget =
    open && anchorEl
      ? ((anchorEl.closest('dialog[open]') as HTMLElement | null) ?? document.body)
      : null;

  useIsomorphicLayoutEffect(() => {
    if (!open || !anchorEl) return;

    const measure = () => {
      const el = popoverRef.current;
      if (!el) return;

      const rect = anchorEl.getBoundingClientRect();
      const vv = window.visualViewport;
      const vpTop = vv ? vv.offsetTop : 0;
      const vpLeft = vv ? vv.offsetLeft : 0;
      const vpWidth = vv ? vv.width : window.innerWidth;
      const vpHeight = vv ? vv.height : window.innerHeight;
      const vpBottom = vpTop + vpHeight;
      const vpRight = vpLeft + vpWidth;

      if (
        (rect.width === 0 && rect.height === 0) ||
        rect.bottom <= 0 ||
        rect.top >= window.innerHeight ||
        rect.right <= 0 ||
        rect.left >= window.innerWidth
      ) {
        el.style.visibility = 'hidden';
        el.style.pointerEvents = 'none';
        return;
      }

      const availWidth = Math.max(0, vpWidth - margin * 2);
      const baseWidth = matchAnchorWidth ? Math.max(rect.width, minWidth) : minWidth || rect.width;
      const cappedWidth = maxWidth ? Math.min(baseWidth, maxWidth) : baseWidth;
      const width = Math.min(cappedWidth, availWidth);

      let left = align === 'right' ? rect.right - width : rect.left;
      left = Math.max(vpLeft + margin, Math.min(left, vpRight - margin - width));

      const spaceBelow = vpBottom - rect.bottom - gap - margin;
      const spaceAbove = rect.top - vpTop - gap - margin;
      const openUpward = spaceBelow < preferredMaxHeight && spaceAbove > spaceBelow;
      const availableSpace = openUpward ? spaceAbove : spaceBelow;
      const clampedMaxHeight = Math.min(preferredMaxHeight, Math.max(48, availableSpace));

      el.style.left = `${Math.round(left)}px`;
      el.style.width = `${Math.round(width)}px`;
      el.style.maxHeight = `${Math.round(clampedMaxHeight)}px`;

      if (openUpward) {
        el.style.top = 'auto';
        el.style.bottom = `${Math.round(window.innerHeight - rect.top + gap)}px`;
        el.dataset.placement = 'top';
      } else {
        el.style.bottom = 'auto';
        el.style.top = `${Math.round(rect.bottom + gap)}px`;
        el.dataset.placement = 'bottom';
      }

      el.style.visibility = 'visible';
      el.style.pointerEvents = 'auto';
    };

    measure();

    let rafId = 0;
    const scheduleMeasure = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        measure();
      });
    };

    const vv = window.visualViewport;
    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('scroll', scheduleMeasure, { capture: true, passive: true });
    vv?.addEventListener('resize', scheduleMeasure);
    vv?.addEventListener('scroll', scheduleMeasure);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleMeasure) : null;
    resizeObserver?.observe(anchorEl);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, { capture: true });
      vv?.removeEventListener('resize', scheduleMeasure);
      vv?.removeEventListener('scroll', scheduleMeasure);
      resizeObserver?.disconnect();
    };
  }, [open, anchorEl, preferredMaxHeight, minWidth, maxWidth, matchAnchorWidth, align, gap, margin]);

  useEffect(() => {
    if (!open || !anchorEl) return;

    const insideContainer = boundaryEl ?? anchorEl;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (insideContainer.contains(target) || popoverRef.current?.contains(target)) return;
      onCloseRef.current('outside');
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (insideContainer.contains(target) || popoverRef.current?.contains(target)) return;
      onCloseRef.current('focus');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onCloseRef.current('escape');
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('focusin', onFocusIn, true);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('focusin', onFocusIn, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, anchorEl, boundaryEl]);

  if (!open || !portalTarget) return null;

  return createPortal(
    <div
      ref={popoverRef}
      id={id}
      role={role}
      aria-label={ariaLabel}
      style={{ position: 'fixed', top: 0, left: 0, visibility: 'hidden' }}
      className={`z-[45] flex flex-col overflow-hidden print:hidden ${className}`}
    >
      {children}
    </div>,
    portalTarget,
  );
}
