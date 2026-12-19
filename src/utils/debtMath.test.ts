import test from 'node:test';
import assert from 'node:assert/strict';
import type { DebtRecord, DebtRepayment } from '../types';
import {
  computeDebtPortfolioSummary,
  computeLoanProgressPct,
  computeRepaymentPreview,
  getRepaymentsForDebt,
  suggestDebtExpenseCategory,
} from './debtMath';
import {
  DEBTS_HEADERS,
  DEBT_HISTORY_HEADERS,
  parseDebtRepaymentsRows,
  parseDebtsRows,
  serializeDebtRepaymentRow,
  serializeDebtRow,
} from './sheetsCodec';

test('computeDebtPortfolioSummary totals principal, paid, remaining, and overall progress accurately', () => {
  const debts: DebtRecord[] = [
    {
      id: 'vn_1',
      rowIndex: 2,
      tenKhoanVay: 'Vay mua nhà Vietcombank',
      chuNo: 'Vietcombank',
      tongVay: 1_000_000_000,
      daTra: 250_000_000,
      conLai: 750_000_000,
      ngayVay: '2025-01-10',
      mucTraHangThang: 15_000_000,
      ghiChu: 'Lãi ưu đãi 2 năm',
      trangThai: 'Đang trả',
    },
    {
      id: 'vn_2',
      rowIndex: 3,
      tenKhoanVay: 'Mượn anh Hùng sửa xe',
      chuNo: 'Anh Hùng',
      tongVay: 50_000_000,
      daTra: 50_000_000,
      conLai: 0,
      ngayVay: '2025-06-01',
      mucTraHangThang: 5_000_000,
      ghiChu: '',
      trangThai: 'Đã tất toán',
    },
  ];

  const summary = computeDebtPortfolioSummary(debts);
  assert.equal(summary.totalPrincipal, 1_050_000_000);
  assert.equal(summary.totalPaid, 300_000_000);
  assert.equal(summary.totalRemaining, 750_000_000);
  assert.equal(summary.overallProgressPct, 28.6);
  assert.equal(summary.activeCount, 1);
  assert.equal(summary.settledCount, 1);
  assert.equal(computeLoanProgressPct(debts[0]), 25);
  assert.equal(computeLoanProgressPct(debts[1]), 100);
});

test('computeRepaymentPreview calculates partial payment and auto-settlement cleanly', () => {
  const loan = {
    tongVay: 100_000_000,
    daTra: 40_000_000,
    conLai: 60_000_000,
  };

  const partial = computeRepaymentPreview(loan, 15_000_000);
  assert.equal(partial.nextPaid, 55_000_000);
  assert.equal(partial.nextRemaining, 45_000_000);
  assert.equal(partial.nextProgressPct, 55);
  assert.equal(partial.willSettle, false);
  assert.equal(partial.nextStatus, 'Đang trả');

  const full = computeRepaymentPreview(loan, 60_000_000);
  assert.equal(full.nextPaid, 100_000_000);
  assert.equal(full.nextRemaining, 0);
  assert.equal(full.nextProgressPct, 100);
  assert.equal(full.willSettle, true);
  assert.equal(full.nextStatus, 'Đã tất toán');

  // Overpaying clamps remaining to 0 and settles
  const over = computeRepaymentPreview(loan, 70_000_000);
  assert.equal(over.nextRemaining, 0);
  assert.equal(over.willSettle, true);
});

test('suggestDebtExpenseCategory and getRepaymentsForDebt work reliably', () => {
  assert.equal(suggestDebtExpenseCategory('Vay mua nhà chung cư'), 'Trả nợ / Lãi vay');
  assert.equal(suggestDebtExpenseCategory('Trả góp xe Mazda CX5'), 'Trả góp xe');
  assert.equal(suggestDebtExpenseCategory('Mượn bạn xoay vốn'), 'Chi khác');

  const history: DebtRepayment[] = [
    {
      id: 'tn_1',
      rowIndex: 2,
      vayId: 'vn_1',
      ngayTra: '2026-01-15',
      soTien: 5_000_000,
      phuongThuc: 'Chuyển khoản',
      ghiChu: 'Kỳ 1',
      daGhiThuChi: true,
    },
    {
      id: 'tn_2',
      rowIndex: 3,
      vayId: 'vn_2',
      ngayTra: '2026-03-01',
      soTien: 2_000_000,
      phuongThuc: 'Tiền mặt',
      ghiChu: 'Khác',
      daGhiThuChi: false,
    },
    {
      id: 'tn_3',
      rowIndex: 4,
      vayId: 'vn_1',
      ngayTra: '2026-02-15',
      soTien: 5_000_000,
      phuongThuc: 'Chuyển khoản',
      ghiChu: 'Kỳ 2',
      daGhiThuChi: true,
    },
  ];

  const list = getRepaymentsForDebt(history, 'vn_1');
  assert.equal(list.length, 2);
  assert.equal(list[0].id, 'tn_3');
  assert.equal(list[1].id, 'tn_1');
});

test('VayNo and LichSuTraNo sheet headers and row codecs round-trip cleanly', () => {
  assert.deepEqual(DEBTS_HEADERS, [
    'id',
    'ten_khoan_vay',
    'chu_no',
    'tong_vay',
    'da_tra',
    'con_lai',
    'ngay_vay',
    'muc_tra_hang_thang',
    'ghi_chu',
    'trang_thai',
  ]);
  assert.deepEqual(DEBT_HISTORY_HEADERS, [
    'id',
    'vay_id',
    'ngay_tra',
    'so_tien',
    'phuong_thuc',
    'ghi_chu',
    'da_ghi_thu_chi',
  ]);

  const serializedDebt = serializeDebtRow({
    id: 'vn_10',
    tenKhoanVay: 'Vay mua xe',
    chuNo: 'TPBank',
    tongVay: 300_000_000,
    daTra: 50_000_000,
    conLai: 250_000_000,
    ngayVay: '2026-02-01',
    mucTraHangThang: 8_000_000,
    ghiChu: 'Kỳ hạn 36 tháng',
    trangThai: 'Đang trả',
  }).map(String);

  const parsedDebts = parseDebtsRows([DEBTS_HEADERS, serializedDebt], '2026-12-18');
  assert.equal(parsedDebts.length, 1);
  assert.equal(parsedDebts[0].id, 'vn_10');
  assert.equal(parsedDebts[0].conLai, 250_000_000);
  assert.equal(parsedDebts[0].trangThai, 'Đang trả');

  // Tolerates manual Sheet edit with empty con_lai and Vietnamese date/currency
  const manualDebts = parseDebtsRows(
    [
      DEBTS_HEADERS,
      ['', 'Mượn chị Lan', 'Chị Lan', '20.000.000 đ', '20.000.000', '', '15/08/2026', '0', 'Đã gửi đủ', ''],
    ],
    '2026-12-18'
  );
  assert.equal(manualDebts[0].conLai, 0);
  assert.equal(manualDebts[0].ngayVay, '2026-08-15');
  assert.equal(manualDebts[0].trangThai, 'Đã tất toán');

  const serializedRep = serializeDebtRepaymentRow({
    id: 'tn_99',
    vayId: 'vn_10',
    ngayTra: '2026-03-05',
    soTien: 8_000_000,
    phuongThuc: 'Chuyển khoản',
    ghiChu: 'Trả kỳ 1',
    daGhiThuChi: true,
  }).map(String);

  const parsedReps = parseDebtRepaymentsRows([DEBT_HISTORY_HEADERS, serializedRep], '2026-12-18');
  assert.equal(parsedReps.length, 1);
  assert.equal(parsedReps[0].vayId, 'vn_10');
  assert.equal(parsedReps[0].soTien, 8_000_000);
  assert.equal(parsedReps[0].daGhiThuChi, true);
});
