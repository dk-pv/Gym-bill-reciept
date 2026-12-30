import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  isReceiptDesignDirty,
  isSameReceiptDesignDraft,
  toReceiptDesignDraft,
} from './receipt-design-draft.ts';

test('toReceiptDesignDraft normalizes defaults cleanly', () => {
  assert.deepEqual(toReceiptDesignDraft({}), {
    receiptHeading: '',
    validityLabel: 'MEMBERSHIP VALID THRU',
    thankYouMessage: '',
    receiptFooter: '',
    showLogo: true,
    logoSizePercent: 100,
  });
  assert.deepEqual(
    toReceiptDesignDraft({
      receiptHeading: 'OFFICIAL RECEIPT',
      validityLabel: 'VALID TILL',
      thankYouMessage: 'Thanks!',
      receiptFooter: 'Salem',
      showLogo: false,
      logoSizePercent: 140,
    }),
    {
      receiptHeading: 'OFFICIAL RECEIPT',
      validityLabel: 'VALID TILL',
      thankYouMessage: 'Thanks!',
      receiptFooter: 'Salem',
      showLogo: false,
      logoSizePercent: 140,
    },
  );
});

test('isSameReceiptDesignDraft and isReceiptDesignDirty detect real edits and reset back to saved baseline', () => {
  const saved = toReceiptDesignDraft({ logoSizePercent: 100, showLogo: true });
  assert.equal(isSameReceiptDesignDraft(saved, toReceiptDesignDraft({})), true);
  assert.equal(isReceiptDesignDirty(saved, toReceiptDesignDraft({})), false);

  const edited = { ...saved, logoSizePercent: 140 };
  assert.equal(isSameReceiptDesignDraft(saved, edited), false);
  assert.equal(isReceiptDesignDirty(edited, saved), true);

  // Returning the slider back to saved value clears dirty state.
  const reverted = { ...edited, logoSizePercent: 100 };
  assert.equal(isReceiptDesignDirty(reverted, saved), false);
});

test('ReceiptDesignFormInner never calls onDraftChange inside a setForm updater or render body, and AdminSettingsPage uses a memoized handler', () => {
  const formsSrc = readFileSync(new URL('../components/admin-forms.tsx', import.meta.url), 'utf8');
  const start = formsSrc.indexOf('function ReceiptDesignFormInner');
  const end = formsSrc.indexOf('function AssetSlot');
  assert.ok(start > 0 && end > start, 'Could not locate ReceiptDesignFormInner');
  const fnBody = formsSrc.slice(start, end);

  // No updater callback invoking onDraftChange.
  assert.doesNotMatch(fnBody, /setForm\s*\(\s*\([^)]*\)\s*=>[\s\S]*?onDraftChange/);
  // No inline onDraftChange arrow in AdminSettingsPage.
  const settingsSrc = readFileSync(
    new URL('../app/(app)/admin/settings/page.tsx', import.meta.url),
    'utf8',
  );
  assert.doesNotMatch(settingsSrc, /onDraftChange=\{\s*\(/);
  assert.match(settingsSrc, /onDraftChange=\{handleDesignDraftChange\}/);
  assert.match(settingsSrc, /useCallback\(/);
});
