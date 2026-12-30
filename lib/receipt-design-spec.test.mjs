import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  normalizeBrandLabel,
  normalizeGstRateDisplay,
  RECEIPT_DESIGN_SPEC,
  resolveLogoSizePercent,
  resolvePaperWidthMm,
} from './receipt-design-spec.ts';

describe('canonical receipt design spec parity', () => {
  it('matches backend/src/receipts/receipt-design-spec.ts token-for-token', () => {
    const feSource = readFileSync(new URL('./receipt-design-spec.ts', import.meta.url), 'utf8');
    const beSource = readFileSync(
      new URL('../../backend/src/receipts/receipt-design-spec.ts', import.meta.url),
      'utf8',
    );
    const extractBlock = (src) => {
      const m = src.match(/export const RECEIPT_DESIGN_SPEC = \{[\s\S]*?\} as const;/);
      assert.ok(m, 'RECEIPT_DESIGN_SPEC block not found');
      return m[0].replace(/\r\n/g, '\n');
    };
    assert.equal(extractBlock(feSource), extractBlock(beSource));
  });

  it('matches .bnb-receipt CSS rules in app/globals.css', () => {
    const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
    assert.match(css, new RegExp(`background:\\s*${RECEIPT_DESIGN_SPEC.paperColor}`, 'i'));
    assert.match(css, new RegExp(`color:\\s*${RECEIPT_DESIGN_SPEC.inkColor}`, 'i'));
    for (const width of [80, 100, 120]) {
      const p = RECEIPT_DESIGN_SPEC.papers[width];
      assert.match(css, new RegExp(`width:\\s*${p.widthMm}mm;`));
      assert.match(css, new RegExp(`padding:\\s*${p.paddingMm}mm;`));
      assert.match(css, new RegExp(`font-size:\\s*${p.baseSizePt}pt;`));
      assert.match(css, new RegExp(`line-height:\\s*${p.lineHeight};`));
      assert.match(css, new RegExp(`max-height:\\s*${p.logoMaxHeightMm}mm;`));
    }
    assert.match(css, /font-synthesis:\s*none;/);
    assert.match(css, /-webkit-text-stroke:\s*calc\(1em \/ 28\)\s*currentColor;/);
    assert.match(css, new RegExp(`margin-top:\\s*${RECEIPT_DESIGN_SPEC.gapHeightEm}em;`));
    assert.match(css, new RegExp(`margin-top:\\s*${RECEIPT_DESIGN_SPEC.itemGapEm}em;`));
    assert.match(css, new RegExp(`height:\\s*${RECEIPT_DESIGN_SPEC.ruleHeightEm}em;`));
    assert.match(css, new RegExp(`height:\\s*${RECEIPT_DESIGN_SPEC.solidHeightEm}em;`));
    assert.match(css, new RegExp(`stroke-width:\\s*${RECEIPT_DESIGN_SPEC.ruleStrokePt}pt;`));
    assert.match(
      css,
      new RegExp(`stroke-dasharray:\\s*${RECEIPT_DESIGN_SPEC.ruleDashPt}pt\\s*${RECEIPT_DESIGN_SPEC.ruleDashGapPt}pt;`),
    );
  });

  it('normalizes shared receipt helpers identically to backend', () => {
    assert.equal(resolvePaperWidthMm(80), 80);
    assert.equal(resolvePaperWidthMm(120), 120);
    assert.equal(resolvePaperWidthMm(undefined), 100);
    assert.equal(resolveLogoSizePercent(undefined), 100);
    assert.equal(resolveLogoSizePercent(10), 50);
    assert.equal(resolveLogoSizePercent(220), 180);
    assert.equal(normalizeBrandLabel('— BAR N BOX —'), 'bar n box');
    assert.equal(normalizeGstRateDisplay('18.00'), '18');
    assert.equal(normalizeGstRateDisplay('2.50'), '2.5');
    assert.equal(normalizeGstRateDisplay('0.00'), '0');
  });
});
