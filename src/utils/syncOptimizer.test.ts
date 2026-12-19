import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRowDeletionShift,
  extractRowIndexFromUpdatedRange,
  hasAllRequiredSheetIds,
  runWithConcurrency,
  shouldSkipAutoSync,
  upsertRowItem,
} from './syncOptimizer';

test('hasAllRequiredSheetIds returns true only when all 6 required tabs have numeric IDs', () => {
  assert.equal(hasAllRequiredSheetIds(undefined), false);
  assert.equal(hasAllRequiredSheetIds({ ThuChi: 0, CongViec: 1 }), false);
  assert.equal(
    hasAllRequiredSheetIds({
      ThuChi: 0,
      CongViec: 1,
      MucTieu: 2,
      TaiKhoan: 3,
      VayNo: 4,
      LichSuTraNo: 5,
    }),
    true
  );
});

test('extractRowIndexFromUpdatedRange parses A1 ranges from Google Sheets append responses', () => {
  assert.equal(extractRowIndexFromUpdatedRange("'ThuChi'!A42:H42"), 42);
  assert.equal(extractRowIndexFromUpdatedRange('VayNo!A2:J2'), 2);
  assert.equal(extractRowIndexFromUpdatedRange("'Lich Su Tra No'!A105:G109"), 105);
  assert.equal(extractRowIndexFromUpdatedRange('A7:H7'), 7);
  assert.equal(extractRowIndexFromUpdatedRange(''), null);
  assert.equal(extractRowIndexFromUpdatedRange('invalid'), null);
});

test('applyRowDeletionShift removes target row and decrements rowIndex for rows below it', () => {
  const rows = [
    { id: 'a', rowIndex: 2 },
    { id: 'b', rowIndex: 3 },
    { id: 'c', rowIndex: 4 },
    { id: 'd', rowIndex: 5 },
  ];

  const after = applyRowDeletionShift(rows, 3);
  assert.deepEqual(after, [
    { id: 'a', rowIndex: 2 },
    { id: 'c', rowIndex: 3 },
    { id: 'd', rowIndex: 4 },
  ]);

  // Never modifies header row 1
  assert.deepEqual(applyRowDeletionShift(rows, 1), rows);
});

test('upsertRowItem updates existing item in place or appends new item cleanly', () => {
  const initial = [
    { id: 'tx_1', rowIndex: 2, amount: 100 },
    { id: 'tx_2', rowIndex: 3, amount: 200 },
  ];

  const updated = upsertRowItem(initial, { id: 'tx_2', rowIndex: 3, amount: 250 });
  assert.equal(updated.length, 2);
  assert.equal(updated[1].amount, 250);

  const appended = upsertRowItem(updated, { id: 'tx_3', rowIndex: 4, amount: 500 });
  assert.equal(appended.length, 3);
  assert.equal(appended[2].rowIndex, 4);
});

test('runWithConcurrency preserves order and enforces concurrency bound', async () => {
  let active = 0;
  let maxActive = 0;
  const inputs = [1, 2, 3, 4, 5, 6, 7];

  const results = await runWithConcurrency(inputs, 3, async (n) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 8));
    active -= 1;
    return n * 10;
  });

  assert.deepEqual(results, [10, 20, 30, 40, 50, 60, 70]);
  assert.ok(maxActive <= 3 && maxActive >= 2);
});

test('shouldSkipAutoSync prevents rapid duplicate background syncs within cooldown window', () => {
  assert.equal(shouldSkipAutoSync(0, 100_000), false);
  assert.equal(shouldSkipAutoSync(95_000, 100_000, 12_000), true);
  assert.equal(shouldSkipAutoSync(80_000, 100_000, 12_000), false);
});
