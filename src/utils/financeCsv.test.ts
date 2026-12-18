import test from 'node:test';
import assert from 'node:assert/strict';
import type { Transaction } from '../types';
import {
  buildExportFilename,
  buildTransactionsCsv,
  buildTransactionsJson,
  buildTransactionsTemplateCsv,
  parseTransactionsCsv,
} from './financeCsv';

test('buildTransactionsCsv outputs UTF-8 BOM, escapes quotes/commas, and round-trips through parseTransactionsCsv', () => {
  const txs: Transaction[] = [
    {
      id: 'tc_1',
      rowIndex: 2,
      date: '2026-12-10',
      type: 'income',
      category: 'Lương',
      amount: 25_000_000,
      note: 'Lương tháng 12, thưởng nóng',
      paymentMethod: 'Chuyển khoản',
      updatedAt: '2026-12-10T08:00:00Z',
    },
    {
      id: 'tc_2',
      rowIndex: 3,
      date: '2026-12-18',
      type: 'expense',
      category: 'Trích quỹ dự phòng',
      amount: 5_000_000,
      note: 'Tiết kiệm "dự phòng"',
      paymentMethod: 'Chuyển khoản',
      updatedAt: '2026-12-18T09:00:00Z',
    },
  ];

  const csv = buildTransactionsCsv(txs);
  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.match(csv, /"Lương tháng 12, thưởng nóng"/);
  assert.match(csv, /"Tiết kiệm ""dự phòng"""/);

  const parsed = parseTransactionsCsv(csv, '2026-12-18');
  assert.equal(parsed.skippedCount, 0);
  assert.equal(parsed.transactions.length, 2);
  assert.equal(parsed.totalIncome, 25_000_000);
  assert.equal(parsed.totalExpense, 5_000_000);
  // Sorted newest first
  assert.equal(parsed.transactions[0].category, 'Trích quỹ dự phòng');
  assert.equal(parsed.transactions[0].note, 'Tiết kiệm "dự phòng"');
  assert.equal(parsed.transactions[1].category, 'Lương');
  assert.equal(parsed.transactions[1].note, 'Lương tháng 12, thưởng nóng');
});

test('parseTransactionsCsv handles semicolon-delimited Excel CSV, Vietnamese dates, currency symbols, and invalid rows', () => {
  const raw = [
    'Ngày;Loại;Danh mục;Số tiền;Ghi chú;Phương thức',
    '18/12/2026;Chi;Ăn uống;125.000 ₫;Bún bò;Tiền mặt',
    '15/12/2026;Thu;Thưởng;3.500.000;Thưởng quý;Chuyển khoản',
    '15/12/2026;Chi;Chi khác;0;Dòng rỗng số tiền;Tiền mặt',
  ].join('\n');

  const parsed = parseTransactionsCsv(raw, '2026-12-01');
  assert.equal(parsed.transactions.length, 2);
  assert.equal(parsed.skippedCount, 1);
  assert.equal(parsed.transactions[0].date, '2026-12-18');
  assert.equal(parsed.transactions[0].amount, 125_000);
  assert.equal(parsed.transactions[1].type, 'income');
  assert.equal(parsed.transactions[1].amount, 3_500_000);
});

test('buildTransactionsJson, template CSV, and export filenames work cleanly', () => {
  const template = buildTransactionsTemplateCsv('2026-12-18');
  const reparsed = parseTransactionsCsv(template, '2026-12-18');
  assert.equal(reparsed.transactions.length, 3);

  const json = buildTransactionsJson(
    [
      {
        id: 'tc_9',
        rowIndex: 2,
        date: '2026-12-18',
        type: 'expense',
        category: 'Ăn uống',
        amount: 60_000,
        note: 'Phở',
        paymentMethod: 'Tiền mặt',
        updatedAt: '',
      },
    ],
    { scope: 'month:2026-12', exportedAt: '2026-12-18T00:00:00Z' }
  );
  const parsedJson = JSON.parse(json);
  assert.equal(parsedJson.count, 1);
  assert.equal(parsedJson.summary.totalExpense, 60_000);
  assert.equal(parsedJson.summary.netBalance, -60_000);

  assert.equal(buildExportFilename('month', '2026-12', '2026-12-18', 'csv'), 'thu-chi-2026-12.csv');
  assert.equal(buildExportFilename('filtered', '2026-12', '2026-12-18', 'json'), 'thu-chi-loc-2026-12.json');
  assert.equal(buildExportFilename('year', '2026-12', '2026-12-18', 'csv', 2026), 'thu-chi-nam-2026.csv');
  assert.equal(buildExportFilename('all', '2026-12', '2026-12-18', 'csv'), 'thu-chi-tat-ca-2026-12-18.csv');
});
