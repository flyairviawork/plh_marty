import type {
  CalendarTask,
  DebtRecord,
  PersonalGoal,
  TaskColor,
  TaskPriority,
} from '../types';
import {
  createItemId,
  normalizeSheetDate,
  normalizeSheetTime,
  parseDebtStatus,
  parseGoalStatus,
  parseSheetBoolean,
  parseSheetNumber,
} from './sheetsCodec';

const VALID_TASK_COLORS: readonly TaskColor[] = [
  'blue',
  'emerald',
  'amber',
  'rose',
  'violet',
  'slate',
];
const VALID_TASK_PRIORITIES: readonly TaskPriority[] = ['low', 'medium', 'high'];

function escapeCsvCell(value: string | number, isText = true): string {
  let str = String(value ?? '');
  if (isText && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Parses RFC-4180 CSV supporting comma or semicolon delimiters, BOM, and quoted multiline cells.
 */
export function parseCsvMatrix(rawText: string): string[][] {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const firstLine = cleaned.split(/\r?\n/, 1)[0] ?? '';
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const semiCount = (firstLine.match(/;/g) ?? []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i += 1;
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function cleanTextCell(raw: string | undefined): string {
  return String(raw ?? '').trim().replace(/^'/, '');
}

function findHeaderColumn(headerNorms: string[], aliases: string[]): number {
  return headerNorms.findIndex((h) => aliases.some((a) => h === a || h.includes(a)));
}

// ============================================================================
// 1. CALENDAR TASKS (CongViec)
// ============================================================================

export const TASK_CSV_HEADERS = [
  'Tiêu đề',
  'Ngày',
  'Giờ bắt đầu',
  'Giờ kết thúc',
  'Cả ngày',
  'Màu sắc',
  'Ưu tiên',
  'Hoàn thành',
  'Ghi chú',
] as const;

export function buildTasksCsv(tasks: CalendarTask[]): string {
  const sorted = [...tasks].sort(
    (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
  );
  const lines = [TASK_CSV_HEADERS.map((h) => escapeCsvCell(h, false)).join(',')];
  for (const t of sorted) {
    lines.push(
      [
        escapeCsvCell(t.title, true),
        escapeCsvCell(t.date, false),
        escapeCsvCell(t.startTime, false),
        escapeCsvCell(t.endTime, false),
        escapeCsvCell(t.allDay ? 'TRUE' : 'FALSE', false),
        escapeCsvCell(t.color, false),
        escapeCsvCell(t.priority, false),
        escapeCsvCell(t.completed ? 'TRUE' : 'FALSE', false),
        escapeCsvCell(t.note, true),
      ].join(',')
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildTasksTemplateCsv(todayIso: string): string {
  const samples: Array<Array<string>> = [
    ['Họp giao ban đầu tuần', todayIso, '09:00', '10:00', 'FALSE', 'blue', 'high', 'FALSE', 'Phòng họp tầng 3'],
    ['Gửi báo cáo tháng', todayIso, '14:00', '15:30', 'FALSE', 'emerald', 'medium', 'FALSE', 'Đính kèm bảng số liệu'],
    ['Đóng tiền điện nước', todayIso, '09:00', '10:00', 'TRUE', 'amber', 'low', 'FALSE', 'Thanh toán app ngân hàng'],
  ];
  const headerLine = TASK_CSV_HEADERS.join(',');
  const rows = samples.map((r) => r.map((c, idx) => escapeCsvCell(c, idx === 0 || idx === 8)).join(','));
  return `\uFEFF${[headerLine, ...rows].join('\r\n')}`;
}

export interface ParsedListImport<T> {
  items: T[];
  skippedCount: number;
}

function parsePriorityCell(raw: string): TaskPriority {
  const v = stripDiacritics(raw);
  if (v === 'high' || v === 'cao' || v === 'gap') return 'high';
  if (v === 'low' || v === 'thap') return 'low';
  return VALID_TASK_PRIORITIES.includes(v as TaskPriority) ? (v as TaskPriority) : 'medium';
}

export function parseTasksCsv(
  rawText: string,
  fallbackDate: string
): ParsedListImport<Omit<CalendarTask, 'rowIndex'>> {
  const matrix = parseCsvMatrix(rawText);
  if (matrix.length <= 1) return { items: [], skippedCount: 0 };

  const headerNorms = matrix[0].map(stripDiacritics);
  const titleCol = findHeaderColumn(headerNorms, ['tieude', 'tencongviec', 'congviec', 'title', 'name', 'sukien']);
  if (titleCol === -1) {
    return { items: [], skippedCount: matrix.length - 1 };
  }

  const dateCol = findHeaderColumn(headerNorms, ['ngay', 'date']);
  const startCol = findHeaderColumn(headerNorms, ['giobatdau', 'batdau', 'start']);
  const endCol = findHeaderColumn(headerNorms, ['gioketthuc', 'ketthuc', 'end']);
  const allDayCol = findHeaderColumn(headerNorms, ['cangay', 'allday']);
  const colorCol = findHeaderColumn(headerNorms, ['mausac', 'mau', 'color']);
  const priorityCol = findHeaderColumn(headerNorms, ['uutien', 'priority']);
  const completedCol = findHeaderColumn(headerNorms, ['hoanthanh', 'completed', 'done', 'trangthai']);
  const noteCol = findHeaderColumn(headerNorms, ['ghichu', 'note', 'mota', 'diadiem']);

  const nowIso = new Date().toISOString();
  const items: Array<Omit<CalendarTask, 'rowIndex'>> = [];
  let skippedCount = 0;

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    const title = cleanTextCell(row[titleCol]);
    if (!title) {
      skippedCount += 1;
      continue;
    }

    const date = dateCol >= 0 ? normalizeSheetDate(row[dateCol], fallbackDate) : fallbackDate;
    const startTime = startCol >= 0 ? normalizeSheetTime(row[startCol], '09:00') : '09:00';
    const endTime = endCol >= 0 ? normalizeSheetTime(row[endCol], '10:00') : '10:00';
    const allDay = allDayCol >= 0 ? parseSheetBoolean(row[allDayCol]) : false;
    const rawColor = colorCol >= 0 ? cleanTextCell(row[colorCol]).toLowerCase() : 'blue';
    const color: TaskColor = VALID_TASK_COLORS.includes(rawColor as TaskColor)
      ? (rawColor as TaskColor)
      : 'blue';
    const priority = priorityCol >= 0 ? parsePriorityCell(cleanTextCell(row[priorityCol])) : 'medium';
    const completed = completedCol >= 0 ? parseSheetBoolean(row[completedCol]) : false;
    const note = noteCol >= 0 ? cleanTextCell(row[noteCol]) : '';

    items.push({
      id: createItemId('cv'),
      title,
      date,
      startTime,
      endTime: endTime > startTime ? endTime : startTime,
      allDay,
      color,
      completed,
      priority,
      note,
      updatedAt: nowIso,
      source: 'sheet',
    });
  }

  return { items, skippedCount };
}

// ============================================================================
// 2. PERSONAL GOALS (MucTieu)
// ============================================================================

export const GOAL_CSV_HEADERS = [
  'Tiêu đề',
  'Danh mục',
  'Hiện tại',
  'Mục tiêu',
  'Đơn vị',
  'Hạn chót',
  'Trạng thái',
  'Ghi chú',
] as const;

export function buildGoalsCsv(goals: PersonalGoal[]): string {
  const lines = [GOAL_CSV_HEADERS.map((h) => escapeCsvCell(h, false)).join(',')];
  for (const g of goals) {
    lines.push(
      [
        escapeCsvCell(g.title, true),
        escapeCsvCell(g.category, true),
        escapeCsvCell(g.currentValue, false),
        escapeCsvCell(g.targetValue, false),
        escapeCsvCell(g.unit, true),
        escapeCsvCell(g.deadline, false),
        escapeCsvCell(g.status, false),
        escapeCsvCell(g.note, true),
      ].join(',')
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildGoalsTemplateCsv(todayIso: string): string {
  const year = todayIso.slice(0, 4);
  const samples: Array<Array<string | number>> = [
    ['Đọc 24 cuốn sách trong năm', 'Học tập', 4, 24, 'cuốn', `${year}-12-31`, 'active', '2 cuốn mỗi tháng'],
    ['Tích lũy quỹ dự phòng 6 tháng', 'Tài chính', 30000000, 120000000, 'đ', `${year}-12-31`, 'active', 'Trích đều hàng tháng'],
    ['Chạy bộ 500 km', 'Sức khỏe', 80, 500, 'km', `${year}-12-31`, 'active', 'Chạy 3 buổi/tuần'],
  ];
  const headerLine = GOAL_CSV_HEADERS.join(',');
  const rows = samples.map((r) =>
    r.map((c, idx) => escapeCsvCell(c, idx !== 2 && idx !== 3)).join(',')
  );
  return `\uFEFF${[headerLine, ...rows].join('\r\n')}`;
}

export function parseGoalsCsv(
  rawText: string,
  fallbackDate: string
): ParsedListImport<Omit<PersonalGoal, 'rowIndex'>> {
  const matrix = parseCsvMatrix(rawText);
  if (matrix.length <= 1) return { items: [], skippedCount: 0 };

  const headerNorms = matrix[0].map(stripDiacritics);
  const titleCol = findHeaderColumn(headerNorms, ['tieude', 'tenmuctieu', 'title', 'name']);
  if (titleCol === -1) {
    return { items: [], skippedCount: matrix.length - 1 };
  }

  const categoryCol = findHeaderColumn(headerNorms, ['danhmuc', 'category', 'nhom']);
  const currentCol = findHeaderColumn(headerNorms, ['hientai', 'current', 'datduoc']);
  const targetCol = findHeaderColumn(headerNorms, ['muctieu', 'target', 'chitieu']);
  const unitCol = findHeaderColumn(headerNorms, ['donvi', 'unit']);
  const deadlineCol = findHeaderColumn(headerNorms, ['hanchot', 'deadline', 'ngayhethan', 'han']);
  const statusCol = findHeaderColumn(headerNorms, ['trangthai', 'status']);
  const noteCol = findHeaderColumn(headerNorms, ['ghichu', 'note', 'mota']);

  const nowIso = new Date().toISOString();
  const items: Array<Omit<PersonalGoal, 'rowIndex'>> = [];
  let skippedCount = 0;

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    const title = cleanTextCell(row[titleCol]);
    if (!title) {
      skippedCount += 1;
      continue;
    }

    const category = categoryCol >= 0 ? cleanTextCell(row[categoryCol]) || 'Cá nhân' : 'Cá nhân';
    const currentValue = currentCol >= 0 ? Math.max(0, parseSheetNumber(row[currentCol])) : 0;
    const rawTarget = targetCol >= 0 ? parseSheetNumber(row[targetCol]) : 100;
    const targetValue = rawTarget > 0 ? rawTarget : 100;
    const unit = unitCol >= 0 ? cleanTextCell(row[unitCol]) || 'lần' : 'lần';
    const rawDeadline = deadlineCol >= 0 ? cleanTextCell(row[deadlineCol]) : '';
    const deadline = rawDeadline ? normalizeSheetDate(rawDeadline, fallbackDate) : '';
    const status = parseGoalStatus(statusCol >= 0 ? row[statusCol] : '', currentValue, targetValue);
    const note = noteCol >= 0 ? cleanTextCell(row[noteCol]) : '';

    items.push({
      id: createItemId('mt'),
      title,
      category,
      currentValue,
      targetValue,
      unit,
      deadline,
      status,
      note,
      updatedAt: nowIso,
    });
  }

  return { items, skippedCount };
}

// ============================================================================
// 3. DEBT LEDGER (VayNo)
// ============================================================================

export const DEBT_CSV_HEADERS = [
  'Tên khoản vay',
  'Chủ nợ',
  'Tổng vay',
  'Đã trả',
  'Còn lại',
  'Ngày vay',
  'Mức trả hàng tháng',
  'Ghi chú',
  'Trạng thái',
] as const;

export function buildDebtsCsv(debts: DebtRecord[]): string {
  const lines = [DEBT_CSV_HEADERS.map((h) => escapeCsvCell(h, false)).join(',')];
  for (const d of debts) {
    lines.push(
      [
        escapeCsvCell(d.tenKhoanVay, true),
        escapeCsvCell(d.chuNo, true),
        escapeCsvCell(Math.round(d.tongVay), false),
        escapeCsvCell(Math.round(d.daTra), false),
        escapeCsvCell(Math.round(d.conLai), false),
        escapeCsvCell(d.ngayVay, false),
        escapeCsvCell(Math.round(d.mucTraHangThang), false),
        escapeCsvCell(d.ghiChu, true),
        escapeCsvCell(d.trangThai, true),
      ].join(',')
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildDebtsTemplateCsv(todayIso: string): string {
  const samples: Array<Array<string | number>> = [
    ['Vay mua nhà Vietcombank', 'Vietcombank', 800000000, 150000000, 650000000, todayIso, 12000000, 'Kỳ hạn 15 năm', 'Đang trả'],
    ['Mượn người thân xoay vốn', 'Anh Hùng', 30000000, 10000000, 20000000, todayIso, 5000000, 'Không lãi suất', 'Đang trả'],
  ];
  const headerLine = DEBT_CSV_HEADERS.join(',');
  const rows = samples.map((r) =>
    r.map((c, idx) => escapeCsvCell(c, idx === 0 || idx === 1 || idx === 7 || idx === 8)).join(',')
  );
  return `\uFEFF${[headerLine, ...rows].join('\r\n')}`;
}

export function parseDebtsCsv(
  rawText: string,
  fallbackDate: string
): ParsedListImport<Omit<DebtRecord, 'rowIndex'>> {
  const matrix = parseCsvMatrix(rawText);
  if (matrix.length <= 1) return { items: [], skippedCount: 0 };

  const headerNorms = matrix[0].map(stripDiacritics);
  const nameCol = findHeaderColumn(headerNorms, ['tenkhoanvay', 'khoanvay', 'ten', 'name', 'title']);
  const principalCol = findHeaderColumn(headerNorms, ['tongvay', 'sotienvay', 'sotien', 'principal', 'amount']);

  if (nameCol === -1 || principalCol === -1) {
    return { items: [], skippedCount: matrix.length - 1 };
  }

  const lenderCol = findHeaderColumn(headerNorms, ['chuno', 'nganhang', 'nguoichovay', 'lender']);
  const paidCol = findHeaderColumn(headerNorms, ['datra', 'paid']);
  const remainCol = findHeaderColumn(headerNorms, ['conlai', 'duno', 'remaining']);
  const dateCol = findHeaderColumn(headerNorms, ['ngayvay', 'ngay', 'date']);
  const monthlyCol = findHeaderColumn(headerNorms, ['muctrahangthang', 'trahangthang', 'monthly']);
  const noteCol = findHeaderColumn(headerNorms, ['ghichu', 'note', 'mota']);
  const statusCol = findHeaderColumn(headerNorms, ['trangthai', 'status']);

  const items: Array<Omit<DebtRecord, 'rowIndex'>> = [];
  let skippedCount = 0;

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    const tenKhoanVay = cleanTextCell(row[nameCol]);
    const tongVay = Math.round(Math.abs(parseSheetNumber(row[principalCol])));
    if (!tenKhoanVay || !Number.isFinite(tongVay) || tongVay <= 0) {
      skippedCount += 1;
      continue;
    }

    const chuNo = lenderCol >= 0 ? cleanTextCell(row[lenderCol]) || 'Không rõ' : 'Không rõ';
    const daTra = paidCol >= 0 ? Math.max(0, Math.round(parseSheetNumber(row[paidCol]))) : 0;
    const hasExplicitRemain = remainCol >= 0 && cleanTextCell(row[remainCol]) !== '';
    const conLai = hasExplicitRemain
      ? Math.max(0, Math.round(parseSheetNumber(row[remainCol])))
      : Math.max(0, tongVay - daTra);
    const ngayVay = dateCol >= 0 ? normalizeSheetDate(row[dateCol], fallbackDate) : fallbackDate;
    const mucTraHangThang =
      monthlyCol >= 0 ? Math.max(0, Math.round(parseSheetNumber(row[monthlyCol]))) : 0;
    const ghiChu = noteCol >= 0 ? cleanTextCell(row[noteCol]) : '';
    const trangThai = parseDebtStatus(statusCol >= 0 ? row[statusCol] : '', conLai);

    items.push({
      id: createItemId('vn'),
      tenKhoanVay,
      chuNo,
      tongVay,
      daTra,
      conLai,
      ngayVay,
      mucTraHangThang,
      ghiChu,
      trangThai,
    });
  }

  return { items, skippedCount };
}
