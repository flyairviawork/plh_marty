import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDebtsCsv,
  buildDebtsTemplateCsv,
  buildGoalsCsv,
  buildGoalsTemplateCsv,
  buildTasksCsv,
  buildTasksTemplateCsv,
  parseDebtsCsv,
  parseGoalsCsv,
  parseTasksCsv,
} from './workspaceCsv';

test('tasks CSV template, export, and semicolon Excel import round-trip cleanly', () => {
  const tpl = buildTasksTemplateCsv('2026-12-18');
  const fromTpl = parseTasksCsv(tpl, '2026-12-18');
  assert.equal(fromTpl.skippedCount, 0);
  assert.equal(fromTpl.items.length, 3);
  assert.equal(fromTpl.items[0].priority, 'high');
  assert.equal(fromTpl.items[2].allDay, true);

  const exported = buildTasksCsv(
    fromTpl.items.map((item, idx) => ({ ...item, rowIndex: idx + 2 }))
  );
  assert.equal(exported.startsWith('\uFEFF'), true);

  const excelRaw = [
    'Tiêu đề;Ngày;Giờ bắt đầu;Giờ kết thúc;Cả ngày;Ưu tiên;Ghi chú',
    'Khám sức khỏe định kỳ;20/12/2026;08:00;10:30;FALSE;Cao;Bệnh viện ĐHYD',
    ';20/12/2026;09:00;10:00;FALSE;Thấp;Dòng thiếu tiêu đề',
  ].join('\n');
  const parsed = parseTasksCsv(excelRaw, '2026-12-18');
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.skippedCount, 1);
  assert.equal(parsed.items[0].date, '2026-12-20');
  assert.equal(parsed.items[0].priority, 'high');
});

test('goals CSV template, export, and import handle Vietnamese numbers and statuses', () => {
  const tpl = buildGoalsTemplateCsv('2026-12-18');
  const parsedTpl = parseGoalsCsv(tpl, '2026-12-18');
  assert.equal(parsedTpl.skippedCount, 0);
  assert.equal(parsedTpl.items.length, 3);
  assert.equal(parsedTpl.items[1].targetValue, 120_000_000);

  const exported = buildGoalsCsv(
    parsedTpl.items.map((g, idx) => ({ ...g, rowIndex: idx + 2 }))
  );
  const reparsed = parseGoalsCsv(exported, '2026-12-18');
  assert.equal(reparsed.items.length, 3);
  assert.equal(reparsed.items[0].title, 'Đọc 24 cuốn sách trong năm');
});

test('debts CSV template, export, and import parse principals, paid amounts, and auto-derive remaining', () => {
  const tpl = buildDebtsTemplateCsv('2026-12-18');
  const parsedTpl = parseDebtsCsv(tpl, '2026-12-18');
  assert.equal(parsedTpl.skippedCount, 0);
  assert.equal(parsedTpl.items.length, 2);
  assert.equal(parsedTpl.items[0].tongVay, 800_000_000);
  assert.equal(parsedTpl.items[0].conLai, 650_000_000);

  const exported = buildDebtsCsv(
    parsedTpl.items.map((d, idx) => ({ ...d, rowIndex: idx + 2 }))
  );
  assert.equal(exported.startsWith('\uFEFF'), true);

  const customRaw = [
    'ten_khoan_vay;chu_no;tong_vay;da_tra;ngay_vay;muc_tra_hang_thang;ghi_chu',
    'Vay mua xe;TPBank;200.000.000 đ;200.000.000;10/05/2026;8.000.000;Đã trả đủ',
    'Dòng lỗi;TPBank;0;0;10/05/2026;0;Số tiền = 0',
  ].join('\n');

  const parsedCustom = parseDebtsCsv(customRaw, '2026-12-18');
  assert.equal(parsedCustom.items.length, 1);
  assert.equal(parsedCustom.skippedCount, 1);
  assert.equal(parsedCustom.items[0].conLai, 0);
  assert.equal(parsedCustom.items[0].trangThai, 'Đã tất toán');
  assert.equal(parsedCustom.items[0].ngayVay, '2026-05-10');
});
