import test from 'node:test';
import assert from 'node:assert/strict';
import { unitLabel } from '../src/lib/procurement/unit-label.ts';

test('procurement changes only the display label of the exact legacy unit', () => {
  assert.equal(unitLabel('پک'), 'سبد آماده');
  for (const unit of ['سبد آماده', 'بسته', 'تتراپک', 'پک سفارشی', '', null, undefined]) {
    assert.equal(unitLabel(unit), unit);
  }
});
