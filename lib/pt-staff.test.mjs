import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ptStaffReissueBlockReason, resolvePtStaffScope } from './pt-staff.ts';

const ptA = { id: 'pt-a', fullName: 'Trainer Alpha', ptRatePerSession: '700' };
const ptB = { id: 'pt-b', fullName: 'Trainer Beta', ptRatePerSession: '900' };

describe('resolvePtStaffScope', () => {
  it('auto-selects and locks logged-in PT Staff to their own profile only', () => {
    const scope = resolvePtStaffScope({ id: 'pt-a', role: 'STAFF' }, [ptA]);
    assert.equal(scope.isLockedToSelf, true);
    assert.deepEqual(scope.selfPtStaff, ptA);
    assert.deepEqual(scope.visiblePtStaff, [ptA]);
    assert.equal(scope.defaultPtStaffId, 'pt-a');
  });

  it('never leaks other trainers even if caller receives extra options for PT Staff', () => {
    const scope = resolvePtStaffScope({ id: 'pt-a', role: 'STAFF' }, [ptA, ptB]);
    assert.equal(scope.isLockedToSelf, true);
    assert.deepEqual(scope.visiblePtStaff, [ptA]);
    assert.equal(scope.defaultPtStaffId, 'pt-a');
  });

  it('preserves full editable dropdown for normal Staff (not in PT list)', () => {
    const scope = resolvePtStaffScope({ id: 'desk-1', role: 'STAFF' }, [ptA, ptB]);
    assert.equal(scope.isLockedToSelf, false);
    assert.equal(scope.selfPtStaff, null);
    assert.deepEqual(scope.visiblePtStaff, [ptA, ptB]);
    assert.equal(scope.defaultPtStaffId, '');
  });

  it('preserves full editable dropdown for normal Staff even when only one PT Staff exists', () => {
    const scope = resolvePtStaffScope({ id: 'desk-1', role: 'STAFF' }, [ptA]);
    assert.equal(scope.isLockedToSelf, false);
    assert.equal(scope.selfPtStaff, null);
    assert.deepEqual(scope.visiblePtStaff, [ptA]);
    assert.equal(scope.defaultPtStaffId, '');
  });

  it('preserves full editable dropdown for Admin', () => {
    const scope = resolvePtStaffScope({ id: 'admin-1', role: 'ADMIN' }, [ptA, ptB]);
    assert.equal(scope.isLockedToSelf, false);
    assert.equal(scope.selfPtStaff, null);
    assert.deepEqual(scope.visiblePtStaff, [ptA, ptB]);
    assert.equal(scope.defaultPtStaffId, '');
  });

  it('handles empty PT list and null user cleanly', () => {
    assert.deepEqual(resolvePtStaffScope({ id: 'pt-a', role: 'STAFF' }, []), {
      selfPtStaff: null,
      visiblePtStaff: [],
      isLockedToSelf: false,
      defaultPtStaffId: '',
    });
    assert.deepEqual(resolvePtStaffScope(null, [ptA]), {
      selfPtStaff: null,
      visiblePtStaff: [ptA],
      isLockedToSelf: false,
      defaultPtStaffId: '',
    });
  });
});

describe('ptStaffReissueBlockReason', () => {
  it('blocks PT Staff from reissuing an old receipt assigned to another trainer', () => {
    const reason = ptStaffReissueBlockReason({
      selfPtStaff: ptA,
      isReissue: true,
      originalPtStaffId: 'pt-b',
      originalPtStaffName: 'Trainer Beta',
      currentPtStaffId: 'pt-b',
    });
    assert.ok(reason?.includes('Trainer Beta'));
    assert.ok(reason?.includes('Admin'));
  });

  it('blocks PT Staff from reissuing a legacy unassigned PT receipt', () => {
    const reason = ptStaffReissueBlockReason({
      selfPtStaff: ptA,
      isReissue: true,
      originalPtStaffId: null,
      currentPtStaffId: null,
    });
    assert.ok(reason?.includes('legacy'));
  });

  it('allows PT Staff to reissue their own PT receipt or a non-PT receipt', () => {
    assert.equal(
      ptStaffReissueBlockReason({
        selfPtStaff: ptA,
        isReissue: true,
        originalPtStaffId: 'pt-a',
        currentPtStaffId: 'pt-a',
      }),
      undefined,
    );
    assert.equal(
      ptStaffReissueBlockReason({
        selfPtStaff: ptA,
        isReissue: true,
        originalPtStaffId: undefined,
        currentPtStaffId: 'pt-a',
      }),
      undefined,
    );
  });

  it('asks PT Staff to re-toggle PT if mid-session promotion leaves another trainer selected on a new receipt', () => {
    const reason = ptStaffReissueBlockReason({
      selfPtStaff: ptA,
      isReissue: false,
      currentPtStaffId: 'pt-b',
    });
    assert.ok(reason?.includes('Turn Personal Training off and back on'));
  });

  it('never blocks Admin or normal Staff', () => {
    assert.equal(
      ptStaffReissueBlockReason({
        selfPtStaff: null,
        isReissue: true,
        originalPtStaffId: 'pt-b',
        currentPtStaffId: 'pt-b',
      }),
      undefined,
    );
  });
});
