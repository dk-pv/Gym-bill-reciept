import type { AdminRole, PtStaffOption } from './api/types';

export interface PtStaffScope {
  /** Non-null only when the signed-in user is a STAFF account present in the server-filtered PT list. */
  selfPtStaff: PtStaffOption | null;
  /** Options allowed to be displayed in the PT Staff selector. */
  visiblePtStaff: PtStaffOption[];
  /** True when selection must be locked to the logged-in PT Staff member. */
  isLockedToSelf: boolean;
  /** Default ptStaffId when enabling Personal Training on a receipt. */
  defaultPtStaffId: string;
}

/**
 * Determines whether the PT Staff selector must lock to the currently logged-in
 * PT-enabled STAFF user or preserve the full dropdown for ADMIN and normal STAFF.
 * Relies on the server-filtered `/billing/pt-staff` response so mid-session role/PT
 * updates take effect immediately on reload.
 */
export function resolvePtStaffScope(
  user: { id: string; role: AdminRole } | null | undefined,
  ptStaff: PtStaffOption[],
): PtStaffScope {
  const selfPtStaff =
    user?.role === 'STAFF'
      ? (ptStaff.find((s) => s.id === user.id) ?? null)
      : null;
  if (selfPtStaff) {
    return {
      selfPtStaff,
      visiblePtStaff: [selfPtStaff],
      isLockedToSelf: true,
      defaultPtStaffId: selfPtStaff.id,
    };
  }
  return {
    selfPtStaff: null,
    visiblePtStaff: ptStaff,
    isLockedToSelf: false,
    defaultPtStaffId: '',
  };
}

/**
 * Returns a blocking message when a logged-in PT Staff account attempts to reissue
 * an older receipt assigned to a different (or unassigned legacy) trainer, or when
 * an in-progress line still references another trainer after a mid-session PT toggle.
 * Never silently replaces the trainer ID.
 */
export function ptStaffReissueBlockReason(opts: {
  selfPtStaff: PtStaffOption | null;
  isReissue: boolean;
  /** `undefined` when the original receipt had no PT line; `null` for legacy unassigned PT lines. */
  originalPtStaffId?: string | null;
  originalPtStaffName?: string | null;
  currentPtStaffId?: string | null;
}): string | undefined {
  const {
    selfPtStaff,
    isReissue,
    originalPtStaffId,
    originalPtStaffName,
    currentPtStaffId,
  } = opts;
  if (!selfPtStaff) return undefined;
  if (isReissue) {
    if (originalPtStaffId && originalPtStaffId !== selfPtStaff.id) {
      return originalPtStaffName
        ? `This receipt was originally assigned to ${originalPtStaffName} and cannot be reissued by your PT Staff account. Please ask an Admin to reissue it.`
        : 'This receipt was originally assigned to another PT staff member and cannot be reissued by your PT Staff account. Please ask an Admin to reissue it.';
    }
    if (originalPtStaffId === null) {
      return 'This legacy PT receipt has no PT staff assigned. Please ask an Admin to reissue it.';
    }
  }
  if (currentPtStaffId && currentPtStaffId !== selfPtStaff.id) {
    return 'Your account is restricted to your own PT profile. Turn Personal Training off and back on to use your profile.';
  }
  return undefined;
}
