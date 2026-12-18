import type {
  AccountProfile,
  CalendarTask,
  CalendarViewMode,
  DebtRecord,
  DebtRepayment,
  DebtStatus,
  GoalStatus,
  PersonalGoal,
  TaskColor,
  TaskPriority,
  Transaction,
  TransactionType,
} from '../types';

export const TAB_NAMES = {
  FINANCE: 'ThuChi',
  CALENDAR: 'CongViec',
  GOALS: 'MucTieu',
  ACCOUNT: 'TaiKhoan',
  DEBTS: 'VayNo',
  DEBT_HISTORY: 'LichSuTraNo',
} as const;

export const FINANCE_HEADERS = [
  'ID',
  'Ngay',
  'Loai',
  'DanhMuc',
  'SoTien',
  'GhiChu',
  'PhuongThuc',
  'CapNhatLuc',
];

export const CALENDAR_HEADERS = [
  'ID',
  'TieuDe',
  'Ngay',
  'GioBatDau',
  'GioKetThuc',
  'CaNgay',
  'MauSac',
  'HoanThanh',
  'UuTien',
  'GhiChu',
  'CapNhatLuc',
  'GoogleEventID',
];

export const GOALS_HEADERS = [
  'ID',
  'TieuDe',
  'DanhMuc',
  'HienTai',
  'MucTieu',
  'DonVi',
  'HanChot',
  'TrangThai',
  'GhiChu',
  'CapNhatLuc',
];

export const ACCOUNT_HEADERS = ['Khoa', 'GiaTri', 'CapNhatLuc'];

export const DEBTS_HEADERS = [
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
];

export const DEBT_HISTORY_HEADERS = [
  'id',
  'vay_id',
  'ngay_tra',
  'so_tien',
  'phuong_thuc',
  'ghi_chu',
  'da_ghi_thu_chi',
];

export const DEFAULT_WALLETS = ['Chuyển khoản', 'Tiền mặt', 'Ví điện tử', 'Thẻ tín dụng'];

export const DEFAULT_ACCOUNT_PROFILE: AccountProfile = {
  displayName: '',
  monthlyBudget: 0,
  defaultTab: 'calendar',
  defaultCalendarView: '3day',
  wallets: DEFAULT_WALLETS,
  motto: '',
  updatedAt: '',
  emergencyFundInitialBalance: 0,
  manualEssentialMonthly: 0,
  useManualEssentialMonthly: false,
};

const VALID_COLORS: TaskColor[] = ['blue', 'emerald', 'amber', 'rose', 'violet', 'slate'];
const VALID_PRIORITIES: TaskPriority[] = ['low', 'medium', 'high'];

export function createItemId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

/**
 * Extracts a Google Spreadsheet ID from either a raw ID or a full Google Sheets URL.
 */
export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  // Raw spreadsheet IDs are typically 20+ alphanumeric/hyphen/underscore chars
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Parses numbers edited manually in Google Sheets (supports "150000", "150,000", "150.000", "150.000 ₫").
 */
export function parseSheetNumber(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }
  const str = String(raw ?? '').trim();
  if (!str) return 0;

  // Strip currency symbols and spaces
  const cleaned = str.replace(/[₫đ$€£\s]/gi, '');
  if (!cleaned) return 0;

  // Check Vietnamese/EU thousands separator pattern like "150.000" or "1.250.000"
  if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    const parsed = Number(cleaned.replace(/\./g, ''));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  // Check US thousands separator pattern like "150,000" or "1,250,000.5"
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    const parsed = Number(cleaned.replace(/,/g, ''));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  // Single comma decimal like "12,5"
  if (/^-?\d+,\d+$/.test(cleaned)) {
    const parsed = Number(cleaned.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  const fallback = Number(cleaned.replace(/,/g, ''));
  return Number.isFinite(fallback) ? fallback : 0;
}

export function parseSheetBoolean(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  const normalized = String(raw ?? '').trim().toLowerCase();
  return ['true', '1', 'yes', 'có', 'co', 'x', 'done', 'hoàn thành', 'hoan thanh'].includes(
    normalized
  );
}

/**
 * Normalizes date strings from Google Sheets (YYYY-MM-DD, DD/MM/YYYY, YYYY/MM/DD) to YYYY-MM-DD.
 */
export function normalizeSheetDate(raw: unknown, fallbackDate: string): string {
  const str = String(raw ?? '').trim();
  if (!str) return fallbackDate;

  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }

  const slashYmd = str.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (slashYmd) {
    return `${slashYmd[1]}-${slashYmd[2].padStart(2, '0')}-${slashYmd[3].padStart(2, '0')}`;
  }

  // Vietnamese DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }

  return fallbackDate;
}

export function normalizeSheetTime(raw: unknown, fallbackTime: string): string {
  const str = String(raw ?? '').trim();
  if (!str) return fallbackTime;
  const match = str.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return fallbackTime;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseTransactionType(raw: unknown): TransactionType {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'income' || val === 'thu' || val === 'thu nhập' || val === 'thu nhap' || val === '+') {
    return 'income';
  }
  return 'expense';
}

export function parseGoalStatus(raw: unknown, currentValue: number, targetValue: number): GoalStatus {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'completed' || val === 'hoàn thành' || val === 'hoan thanh' || val === 'done') {
    return 'completed';
  }
  if (val === 'paused' || val === 'tạm dừng' || val === 'tam dung') {
    return 'paused';
  }
  if (targetValue > 0 && currentValue >= targetValue && val === '') {
    return 'completed';
  }
  return 'active';
}

export function parseTransactionsRows(rows: string[][], todayIso: string): Transaction[] {
  if (!rows || rows.length <= 1) return [];
  const results: Transaction[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const isEmpty = row.every((cell) => !String(cell ?? '').trim());
    if (isEmpty) continue;

    const rowIndex = i + 1; // 1-based sheet row
    const id = String(row[0] ?? '').trim() || `row_tc_${rowIndex}`;
    const date = normalizeSheetDate(row[1], todayIso);
    const type = parseTransactionType(row[2]);
    const category = String(row[3] ?? '').trim() || (type === 'income' ? 'Thu nhập khác' : 'Chi tiêu khác');
    const amount = Math.abs(parseSheetNumber(row[4]));
    const note = String(row[5] ?? '').trim();
    const paymentMethod = String(row[6] ?? '').trim() || 'Tiền mặt';
    const updatedAt = String(row[7] ?? '').trim() || '';

    results.push({
      id,
      rowIndex,
      date,
      type,
      category,
      amount,
      note,
      paymentMethod,
      updatedAt,
    });
  }

  return results;
}

export function serializeTransactionRow(tx: Omit<Transaction, 'rowIndex'>): (string | number)[] {
  return [
    tx.id,
    tx.date,
    tx.type === 'income' ? 'Thu' : 'Chi',
    tx.category,
    tx.amount,
    tx.note,
    tx.paymentMethod,
    tx.updatedAt,
  ];
}

export function parseTasksRows(rows: string[][], todayIso: string): CalendarTask[] {
  if (!rows || rows.length <= 1) return [];
  const results: CalendarTask[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const isEmpty = row.every((cell) => !String(cell ?? '').trim());
    if (isEmpty) continue;

    const rowIndex = i + 1;
    const id = String(row[0] ?? '').trim() || `row_cv_${rowIndex}`;
    const title = String(row[1] ?? '').trim() || 'Công việc chưa đặt tên';
    const date = normalizeSheetDate(row[2], todayIso);
    const startTime = normalizeSheetTime(row[3], '09:00');
    const endTime = normalizeSheetTime(row[4], '10:00');
    const allDay = parseSheetBoolean(row[5]);
    const rawColor = String(row[6] ?? '').trim().toLowerCase() as TaskColor;
    const color: TaskColor = VALID_COLORS.includes(rawColor) ? rawColor : 'blue';
    const completed = parseSheetBoolean(row[7]);
    const rawPriority = String(row[8] ?? '').trim().toLowerCase() as TaskPriority;
    const priority: TaskPriority = VALID_PRIORITIES.includes(rawPriority) ? rawPriority : 'medium';
    const note = String(row[9] ?? '').trim();
    const updatedAt = String(row[10] ?? '').trim() || '';
    const googleEventId = String(row[11] ?? '').trim() || undefined;

    results.push({
      id,
      rowIndex,
      title,
      date,
      startTime,
      endTime,
      allDay,
      color,
      completed,
      priority,
      note,
      updatedAt,
      googleEventId,
      source: 'sheet',
    });
  }

  return results;
}

export function serializeTaskRow(task: Omit<CalendarTask, 'rowIndex'>): (string | boolean)[] {
  return [
    task.id,
    task.title,
    task.date,
    task.startTime,
    task.endTime,
    task.allDay ? 'TRUE' : 'FALSE',
    task.color,
    task.completed ? 'TRUE' : 'FALSE',
    task.priority,
    task.note,
    task.updatedAt,
    task.googleEventId ?? '',
  ];
}

export function parseGoalsRows(rows: string[][], todayIso: string): PersonalGoal[] {
  if (!rows || rows.length <= 1) return [];
  const results: PersonalGoal[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const isEmpty = row.every((cell) => !String(cell ?? '').trim());
    if (isEmpty) continue;

    const rowIndex = i + 1;
    const id = String(row[0] ?? '').trim() || `row_mt_${rowIndex}`;
    const title = String(row[1] ?? '').trim() || 'Mục tiêu mới';
    const category = String(row[2] ?? '').trim() || 'Cá nhân';
    const currentValue = Math.max(0, parseSheetNumber(row[3]));
    const targetValue = Math.max(1, parseSheetNumber(row[4]) || 1);
    const unit = String(row[5] ?? '').trim() || 'lần';
    const deadline = row[6] ? normalizeSheetDate(row[6], todayIso) : '';
    const status = parseGoalStatus(row[7], currentValue, targetValue);
    const note = String(row[8] ?? '').trim();
    const updatedAt = String(row[9] ?? '').trim() || '';

    results.push({
      id,
      rowIndex,
      title,
      category,
      currentValue,
      targetValue,
      unit,
      deadline,
      status,
      note,
      updatedAt,
    });
  }

  return results;
}

export function serializeGoalRow(goal: Omit<PersonalGoal, 'rowIndex'>): (string | number)[] {
  return [
    goal.id,
    goal.title,
    goal.category,
    goal.currentValue,
    goal.targetValue,
    goal.unit,
    goal.deadline,
    goal.status,
    goal.note,
    goal.updatedAt,
  ];
}

const VALID_DEFAULT_TABS = ['calendar', 'finance', 'goals'] as const;
const VALID_CAL_VIEWS: CalendarViewMode[] = ['day', '3day', 'week', 'month', 'year'];

export function parseAccountProfileRows(rows: string[][]): AccountProfile {
  const profile: AccountProfile = {
    ...DEFAULT_ACCOUNT_PROFILE,
    wallets: [...DEFAULT_WALLETS],
  };
  if (!rows || rows.length <= 1) return profile;

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const key = String(row[0] ?? '').trim();
    const val = String(row[1] ?? '').trim();
    const updatedAt = String(row[2] ?? '').trim();
    if (!key) continue;

    if (updatedAt && updatedAt > profile.updatedAt) {
      profile.updatedAt = updatedAt;
    }

    switch (key) {
      case 'displayName':
        profile.displayName = val;
        break;
      case 'monthlyBudget':
        profile.monthlyBudget = Math.max(0, parseSheetNumber(val));
        break;
      case 'defaultTab':
        if ((VALID_DEFAULT_TABS as readonly string[]).includes(val)) {
          profile.defaultTab = val as AccountProfile['defaultTab'];
        }
        break;
      case 'defaultCalendarView':
        if (VALID_CAL_VIEWS.includes(val as CalendarViewMode)) {
          profile.defaultCalendarView = val as CalendarViewMode;
        }
        break;
      case 'wallets': {
        const parsed = val
          .split(',')
          .map((w) => w.trim())
          .filter(Boolean);
        if (parsed.length > 0) {
          profile.wallets = Array.from(new Set(parsed));
        }
        break;
      }
      case 'motto':
        profile.motto = val;
        break;
      case 'emergencyFundInitialBalance':
        profile.emergencyFundInitialBalance = Math.max(0, parseSheetNumber(val));
        break;
      case 'manualEssentialMonthly':
        profile.manualEssentialMonthly = Math.max(0, parseSheetNumber(val));
        break;
      case 'useManualEssentialMonthly':
        profile.useManualEssentialMonthly = parseSheetBoolean(val);
        break;
      default:
        break;
    }
  }

  return profile;
}

export function serializeAccountProfileRows(profile: AccountProfile): string[][] {
  const ts = profile.updatedAt || new Date().toISOString();
  const safeWallets =
    profile.wallets.length > 0 ? profile.wallets.join(', ') : DEFAULT_WALLETS.join(', ');
  const initialFund = Math.max(0, Math.round(profile.emergencyFundInitialBalance ?? 0));
  const manualEssential = Math.max(0, Math.round(profile.manualEssentialMonthly ?? 0));
  const useManualEssential = Boolean(profile.useManualEssentialMonthly);

  return [
    ACCOUNT_HEADERS,
    ['displayName', profile.displayName.trim(), ts],
    ['monthlyBudget', String(Math.max(0, Math.round(profile.monthlyBudget))), ts],
    ['defaultTab', profile.defaultTab, ts],
    ['defaultCalendarView', profile.defaultCalendarView, ts],
    ['wallets', safeWallets, ts],
    ['motto', profile.motto.trim(), ts],
    ['emergencyFundInitialBalance', String(initialFund), ts],
    ['manualEssentialMonthly', String(manualEssential), ts],
    ['useManualEssentialMonthly', useManualEssential ? 'TRUE' : 'FALSE', ts],
  ];
}

export function parseDebtStatus(raw: unknown, conLai: number): DebtStatus {
  const val = String(raw ?? '').trim().toLowerCase();
  if (
    val === 'đã tất toán' ||
    val === 'da tat toan' ||
    val === 'settled' ||
    val === 'paid' ||
    val === 'hoàn thành' ||
    val === 'hoan thanh'
  ) {
    return 'Đã tất toán';
  }
  if (conLai <= 0) {
    return 'Đã tất toán';
  }
  return 'Đang trả';
}

export function parseDebtsRows(rows: string[][], todayIso: string): DebtRecord[] {
  if (!rows || rows.length <= 1) return [];
  const results: DebtRecord[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const isEmpty = row.every((cell) => !String(cell ?? '').trim());
    if (isEmpty) continue;

    const rowIndex = i + 1;
    const id = String(row[0] ?? '').trim() || `row_vn_${rowIndex}`;
    const tenKhoanVay = String(row[1] ?? '').trim() || 'Khoản vay chưa đặt tên';
    const chuNo = String(row[2] ?? '').trim() || 'Không rõ';
    const tongVay = Math.max(0, Math.round(parseSheetNumber(row[3])));
    const daTra = Math.max(0, Math.round(parseSheetNumber(row[4])));
    const hasExplicitConLai = String(row[5] ?? '').trim() !== '';
    const conLai = hasExplicitConLai
      ? Math.max(0, Math.round(parseSheetNumber(row[5])))
      : Math.max(0, tongVay - daTra);
    const ngayVay = normalizeSheetDate(row[6], todayIso);
    const mucTraHangThang = Math.max(0, Math.round(parseSheetNumber(row[7])));
    const ghiChu = String(row[8] ?? '').trim();
    const trangThai = parseDebtStatus(row[9], conLai);

    results.push({
      id,
      rowIndex,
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

  return results;
}

export function serializeDebtRow(debt: Omit<DebtRecord, 'rowIndex'>): (string | number)[] {
  const tongVay = Math.max(0, Math.round(debt.tongVay));
  const daTra = Math.max(0, Math.round(debt.daTra));
  const conLai = Math.max(0, Math.round(debt.conLai));
  const trangThai: DebtStatus = conLai <= 0 ? 'Đã tất toán' : debt.trangThai;
  return [
    debt.id,
    debt.tenKhoanVay.trim(),
    debt.chuNo.trim(),
    tongVay,
    daTra,
    conLai,
    debt.ngayVay,
    Math.max(0, Math.round(debt.mucTraHangThang)),
    debt.ghiChu.trim(),
    trangThai,
  ];
}

export function parseDebtRepaymentsRows(rows: string[][], todayIso: string): DebtRepayment[] {
  if (!rows || rows.length <= 1) return [];
  const results: DebtRepayment[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const isEmpty = row.every((cell) => !String(cell ?? '').trim());
    if (isEmpty) continue;

    const rowIndex = i + 1;
    const id = String(row[0] ?? '').trim() || `row_tn_${rowIndex}`;
    const vayId = String(row[1] ?? '').trim();
    const ngayTra = normalizeSheetDate(row[2], todayIso);
    const soTien = Math.max(0, Math.round(parseSheetNumber(row[3])));
    const phuongThuc = String(row[4] ?? '').trim() || 'Chuyển khoản';
    const ghiChu = String(row[5] ?? '').trim();
    const daGhiThuChi = parseSheetBoolean(row[6]);

    results.push({
      id,
      rowIndex,
      vayId,
      ngayTra,
      soTien,
      phuongThuc,
      ghiChu,
      daGhiThuChi,
    });
  }

  return results;
}

export function serializeDebtRepaymentRow(
  rep: Omit<DebtRepayment, 'rowIndex'>
): (string | number)[] {
  return [
    rep.id,
    rep.vayId,
    rep.ngayTra,
    Math.max(0, Math.round(rep.soTien)),
    rep.phuongThuc.trim() || 'Chuyển khoản',
    rep.ghiChu.trim(),
    rep.daGhiThuChi ? 'TRUE' : 'FALSE',
  ];
}

