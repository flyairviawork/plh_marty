export type TransactionType = 'income' | 'expense';

export interface Transaction {
  id: string;
  rowIndex: number; // 1-based row number in Google Sheet (row 1 is header)
  date: string; // YYYY-MM-DD
  type: TransactionType;
  category: string;
  amount: number;
  note: string;
  paymentMethod: string;
  updatedAt: string;
}

export type TaskColor = 'blue' | 'emerald' | 'amber' | 'rose' | 'violet' | 'slate';
export type TaskPriority = 'low' | 'medium' | 'high';

export type TaskSource = 'sheet' | 'google_calendar';

export interface CalendarTask {
  id: string;
  rowIndex: number; // 0 when event exists only in Google Calendar (not yet saved to Sheet)
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  allDay: boolean;
  color: TaskColor;
  completed: boolean;
  priority: TaskPriority;
  note: string;
  updatedAt: string;
  googleEventId?: string;
  googleEventLink?: string;
  source?: TaskSource;
}

export type GoalStatus = 'active' | 'completed' | 'paused';

export interface PersonalGoal {
  id: string;
  rowIndex: number;
  title: string;
  category: string;
  currentValue: number;
  targetValue: number;
  unit: string;
  deadline: string; // YYYY-MM-DD
  status: GoalStatus;
  note: string;
  updatedAt: string;
}

export interface AccountProfile {
  displayName: string;
  monthlyBudget: number;
  defaultTab: 'calendar' | 'finance' | 'goals';
  defaultCalendarView: CalendarViewMode;
  wallets: string[];
  motto: string;
  updatedAt: string;
  emergencyFundInitialBalance?: number;
  manualEssentialMonthly?: number;
  useManualEssentialMonthly?: boolean;
}

export type DebtStatus = 'Đang trả' | 'Đã tất toán';

export interface DebtRecord {
  id: string;
  rowIndex: number; // 1-based row number in Google Sheet tab VayNo
  tenKhoanVay: string;
  chuNo: string;
  tongVay: number;
  daTra: number;
  conLai: number;
  ngayVay: string; // YYYY-MM-DD
  mucTraHangThang: number;
  ghiChu: string;
  trangThai: DebtStatus;
}

export interface DebtRepayment {
  id: string;
  rowIndex: number; // 1-based row number in Google Sheet tab LichSuTraNo
  vayId: string;
  ngayTra: string; // YYYY-MM-DD
  soTien: number;
  phuongThuc: string;
  ghiChu: string;
  daGhiThuChi: boolean;
}

export interface SheetIdsMap {
  ThuChi?: number;
  CongViec?: number;
  MucTieu?: number;
  TaiKhoan?: number;
  VayNo?: number;
  LichSuTraNo?: number;
}

export interface SpreadsheetInfo {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetIds: SheetIdsMap;
}

export interface DriveSpreadsheetItem {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface WorkspaceData {
  transactions: Transaction[];
  tasks: CalendarTask[];
  goals: PersonalGoal[];
  debts: DebtRecord[];
  debtRepayments: DebtRepayment[];
  accountProfile: AccountProfile;
  sheetIds: SheetIdsMap;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
}

export type ActiveTab = 'finance' | 'calendar' | 'goals' | 'sync' | 'account';
export type CalendarViewMode = 'day' | '3day' | 'week' | 'month' | 'year';

export interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  variant?: 'primary' | 'danger';
  details?: string[];
  onConfirm: () => Promise<void> | void;
}
