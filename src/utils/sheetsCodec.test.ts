import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSpreadsheetId,
  normalizeSheetDate,
  parseAccountProfileRows,
  parseGoalsRows,
  parseSheetBoolean,
  parseSheetNumber,
  parseTasksRows,
  parseTransactionsRows,
  serializeAccountProfileRows,
  serializeGoalRow,
  serializeTaskRow,
  serializeTransactionRow,
} from './sheetsCodec';

test('extractSpreadsheetId parses full Google Sheets URLs and raw IDs', () => {
  assert.equal(
    extractSpreadsheetId(
      'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0'
    ),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(
    extractSpreadsheetId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(extractSpreadsheetId('short'), null);
  assert.equal(extractSpreadsheetId('   '), null);
});

test('parseSheetNumber handles VND formatting, commas, dots, and symbols', () => {
  assert.equal(parseSheetNumber('150.000 ₫'), 150000);
  assert.equal(parseSheetNumber('1.250.000'), 1250000);
  assert.equal(parseSheetNumber('250,000'), 250000);
  assert.equal(parseSheetNumber('12,5'), 12.5);
  assert.equal(parseSheetNumber(45000), 45000);
  assert.equal(parseSheetNumber(''), 0);
});

test('normalizeSheetDate converts DD/MM/YYYY and YYYY/MM/DD to YYYY-MM-DD', () => {
  assert.equal(normalizeSheetDate('17/12/2026', '2026-01-01'), '2026-12-17');
  assert.equal(normalizeSheetDate('2026/5/9', '2026-01-01'), '2026-05-09');
  assert.equal(normalizeSheetDate('2026-12-17', '2026-01-01'), '2026-12-17');
  assert.equal(normalizeSheetDate('invalid', '2026-12-17'), '2026-12-17');
});

test('parseSheetBoolean recognizes Vietnamese and English truthy strings', () => {
  assert.equal(parseSheetBoolean('TRUE'), true);
  assert.equal(parseSheetBoolean('Có'), true);
  assert.equal(parseSheetBoolean('Hoàn thành'), true);
  assert.equal(parseSheetBoolean('FALSE'), false);
  assert.equal(parseSheetBoolean(''), false);
});

test('transactions round-trip and tolerate user-edited rows without IDs', () => {
  const rows = [
    ['ID', 'Ngay', 'Loai', 'DanhMuc', 'SoTien', 'GhiChu', 'PhuongThuc', 'CapNhatLuc'],
    ['', '17/12/2026', 'Thu', 'Lương', '25.000.000 ₫', 'Lương tháng 12', 'Chuyển khoản', ''],
    ['tc_2', '2026-12-17', 'Chi', 'Ăn uống', '65000', 'Bún bò sáng', 'Tiền mặt', '2026-12-17T08:00:00Z'],
  ];

  const parsed = parseTransactionsRows(rows, '2026-12-17');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].id, 'row_tc_2');
  assert.equal(parsed[0].rowIndex, 2);
  assert.equal(parsed[0].type, 'income');
  assert.equal(parsed[0].amount, 25000000);
  assert.equal(parsed[1].type, 'expense');
  assert.equal(parsed[1].amount, 65000);

  const serialized = serializeTransactionRow(parsed[1]);
  assert.deepEqual(serialized, [
    'tc_2',
    '2026-12-17',
    'Chi',
    'Ăn uống',
    65000,
    'Bún bò sáng',
    'Tiền mặt',
    '2026-12-17T08:00:00Z',
  ]);
});

test('tasks and goals parse and serialize accurately', () => {
  const taskRows = [
    ['ID', 'TieuDe', 'Ngay', 'GioBatDau', 'GioKetThuc', 'CaNgay', 'MauSac', 'HoanThanh', 'UuTien', 'GhiChu', 'CapNhatLuc', 'GoogleEventID'],
    ['cv_1', 'Họp kế hoạch tuần', '2026-12-17', '9:00', '10:30', 'FALSE', 'emerald', 'Có', 'high', 'Mang báo cáo', '', 'gcal_evt_99'],
  ];
  const tasks = parseTasksRows(taskRows, '2026-12-17');
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].startTime, '09:00');
  assert.equal(tasks[0].completed, true);
  assert.equal(tasks[0].color, 'emerald');
  assert.equal(tasks[0].googleEventId, 'gcal_evt_99');
  const serializedTask = serializeTaskRow(tasks[0]);
  assert.equal(serializedTask[7], 'TRUE');
  assert.equal(serializedTask[11], 'gcal_evt_99');

  const goalRows = [
    ['ID', 'TieuDe', 'DanhMuc', 'HienTai', 'MucTieu', 'DonVi', 'HanChot', 'TrangThai', 'GhiChu', 'CapNhatLuc'],
    ['mt_1', 'Quỹ dự phòng', 'Tài chính', '40', '100', 'triệu ₫', '31/12/2026', 'active', 'Tiết kiệm mỗi tháng', ''],
  ];
  const goals = parseGoalsRows(goalRows, '2026-12-17');
  assert.equal(goals.length, 1);
  assert.equal(goals[0].currentValue, 40);
  assert.equal(goals[0].targetValue, 100);
  assert.equal(goals[0].deadline, '2026-12-31');
  assert.equal(serializeGoalRow(goals[0])[3], 40);
});

test('account profile round-trips wallets, budget, emergency fund settings, and default views cleanly', () => {
  const rows = serializeAccountProfileRows({
    displayName: 'PLH-Marty',
    monthlyBudget: 15000000,
    defaultTab: 'finance',
    defaultCalendarView: 'week',
    wallets: ['Vietcombank', 'Tiền mặt', 'MoMo'],
    motto: 'Kỷ luật tạo nên tự do',
    updatedAt: '2026-12-17T08:55:00Z',
    emergencyFundInitialBalance: 45000000,
    manualEssentialMonthly: 18000000,
    useManualEssentialMonthly: true,
  });

  const parsed = parseAccountProfileRows(rows);
  assert.equal(parsed.displayName, 'PLH-Marty');
  assert.equal(parsed.monthlyBudget, 15000000);
  assert.equal(parsed.defaultTab, 'finance');
  assert.equal(parsed.defaultCalendarView, 'week');
  assert.deepEqual(parsed.wallets, ['Vietcombank', 'Tiền mặt', 'MoMo']);
  assert.equal(parsed.motto, 'Kỷ luật tạo nên tự do');
  assert.equal(parsed.emergencyFundInitialBalance, 45000000);
  assert.equal(parsed.manualEssentialMonthly, 18000000);
  assert.equal(parsed.useManualEssentialMonthly, true);

  const yearRows = serializeAccountProfileRows({
    ...parsed,
    defaultCalendarView: 'year',
  });
  assert.equal(parseAccountProfileRows(yearRows).defaultCalendarView, 'year');
});
