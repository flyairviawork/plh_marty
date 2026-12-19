import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  Landmark,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DebtRecord, DebtRepayment } from '../types';
import { formatIsoDate, formatVnd } from '../utils/domainMath';
import {
  DEBT_REPAYMENT_CATEGORIES,
  type DebtRepaymentCategory,
  computeDebtPortfolioSummary,
  computeLoanProgressPct,
  computeRepaymentPreview,
  getRepaymentsForDebt,
  suggestDebtExpenseCategory,
} from '../utils/debtMath';
import { DEFAULT_WALLETS, createItemId } from '../utils/sheetsCodec';
import { buildDebtsCsv, buildDebtsTemplateCsv, parseDebtsCsv } from '../utils/workspaceCsv';
import { BottomSheet } from './BottomSheet';
import { CsvTransferSheet } from './CsvTransferSheet';

export interface RecordRepaymentPayload {
  debt: DebtRecord;
  paymentAmount: number;
  ngayTra: string;
  phuongThuc: string;
  ghiChu: string;
  recordInThuChi: boolean;
  expenseCategory: DebtRepaymentCategory;
}

interface DebtLedgerViewProps {
  debts: DebtRecord[];
  repayments: DebtRepayment[];
  wallets?: string[];
  isLoading: boolean;
  isSyncing: boolean;
  onInitAndSyncSheets: () => void;
  onSaveDebt: (debt: Omit<DebtRecord, 'rowIndex'>, existing?: DebtRecord) => void;
  onImportDebts?: (debts: Array<Omit<DebtRecord, 'rowIndex'>>) => void;
  onDeleteDebt: (debt: DebtRecord) => void;
  onRecordRepayment: (payload: RecordRepaymentPayload) => void;
}

const LOAN_QUICK_PRESETS = [
  { value: 5_000_000, label: '+5tr' },
  { value: 10_000_000, label: '+10tr' },
  { value: 50_000_000, label: '+50tr' },
  { value: 100_000_000, label: '+100tr' },
] as const;

const REPAYMENT_QUICK_PRESETS = [
  { value: 1_000_000, label: '+1tr' },
  { value: 5_000_000, label: '+5tr' },
  { value: 10_000_000, label: '+10tr' },
] as const;

function formatVndPlain(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))} đ`;
}

export function DebtLedgerView({
  debts,
  repayments,
  wallets,
  isLoading,
  isSyncing,
  onInitAndSyncSheets,
  onSaveDebt,
  onImportDebts,
  onDeleteDebt,
  onRecordRepayment,
}: DebtLedgerViewProps) {
  const todayIso = formatIsoDate(new Date());
  const paymentMethods = useMemo(() => {
    const base = ['Chuyển khoản', 'Tiền mặt'];
    const extras = (wallets && wallets.length > 0 ? wallets : DEFAULT_WALLETS).filter(
      (w) => !base.includes(w)
    );
    return [...base, ...extras];
  }, [wallets]);

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'settled'>('all');
  const [csvSheetOpen, setCsvSheetOpen] = useState(false);

  // Add / Edit Loan modal state
  const [loanSheetOpen, setLoanSheetOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtRecord | null>(null);
  const [tenKhoanVay, setTenKhoanVay] = useState('');
  const [chuNo, setChuNo] = useState('');
  const [tongVayInput, setTongVayInput] = useState('');
  const [daTraInput, setDaTraInput] = useState('0');
  const [ngayVay, setNgayVay] = useState(todayIso);
  const [mucTraHangThangInput, setMucTraHangThangInput] = useState('');
  const [ghiChuVay, setGhiChuVay] = useState('');
  const [loanError, setLoanError] = useState<string | null>(null);

  // Repayment modal state
  const [repayTarget, setRepayTarget] = useState<DebtRecord | null>(null);
  const [repayAmountInput, setRepayAmountInput] = useState('');
  const [repayDate, setRepayDate] = useState(todayIso);
  const [repayMethod, setRepayMethod] = useState('Chuyển khoản');
  const [repayNote, setRepayNote] = useState('');
  const [recordInThuChi, setRecordInThuChi] = useState(true);
  const [repayExpenseCategory, setRepayExpenseCategory] =
    useState<DebtRepaymentCategory>('Trả nợ / Lãi vay');
  const [repayError, setRepayError] = useState<string | null>(null);

  // Repayment history modal state
  const [historyTarget, setHistoryTarget] = useState<DebtRecord | null>(null);

  const portfolio = useMemo(() => computeDebtPortfolioSummary(debts), [debts]);

  const sortedDebts = useMemo(() => {
    return [...debts]
      .filter((d) => {
        if (statusFilter === 'active') return d.trangThai !== 'Đã tất toán' && d.conLai > 0;
        if (statusFilter === 'settled') return d.trangThai === 'Đã tất toán' || d.conLai <= 0;
        return true;
      })
      .sort((a, b) => {
        const aSettled = a.trangThai === 'Đã tất toán' || a.conLai <= 0 ? 1 : 0;
        const bSettled = b.trangThai === 'Đã tất toán' || b.conLai <= 0 ? 1 : 0;
        if (aSettled !== bSettled) return aSettled - bSettled;
        return b.conLai - a.conLai || b.ngayVay.localeCompare(a.ngayVay);
      });
  }, [debts, statusFilter]);

  const repaymentCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of repayments) {
      map.set(r.vayId, (map.get(r.vayId) ?? 0) + 1);
    }
    return map;
  }, [repayments]);

  const historyList = useMemo(
    () => (historyTarget ? getRepaymentsForDebt(repayments, historyTarget.id) : []),
    [historyTarget, repayments]
  );

  const openCreateLoanSheet = () => {
    setEditingDebt(null);
    setTenKhoanVay('');
    setChuNo('');
    setTongVayInput('');
    setDaTraInput('0');
    setNgayVay(todayIso);
    setMucTraHangThangInput('');
    setGhiChuVay('');
    setLoanError(null);
    setLoanSheetOpen(true);
  };

  const openEditLoanSheet = (debt: DebtRecord) => {
    setEditingDebt(debt);
    setTenKhoanVay(debt.tenKhoanVay);
    setChuNo(debt.chuNo);
    setTongVayInput(String(debt.tongVay));
    setDaTraInput(String(debt.daTra));
    setNgayVay(debt.ngayVay);
    setMucTraHangThangInput(debt.mucTraHangThang > 0 ? String(debt.mucTraHangThang) : '');
    setGhiChuVay(debt.ghiChu);
    setLoanError(null);
    setLoanSheetOpen(true);
  };

  const handleSaveLoanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = tenKhoanVay.trim();
    const cleanLender = chuNo.trim();
    const tongVay = Math.round(Number(tongVayInput.replace(/[^\d]/g, '')) || 0);
    const daTra = Math.round(Number(daTraInput.replace(/[^\d]/g, '')) || 0);
    const mucTra = Math.round(Number(mucTraHangThangInput.replace(/[^\d]/g, '')) || 0);

    if (!cleanName) {
      setLoanError('Vui lòng nhập tên khoản vay.');
      return;
    }
    if (!cleanLender) {
      setLoanError('Vui lòng nhập tên chủ nợ (ngân hàng / người cho vay).');
      return;
    }
    if (!Number.isFinite(tongVay) || tongVay <= 0) {
      setLoanError('Vui lòng nhập tổng số tiền vay lớn hơn 0.');
      return;
    }
    if (!Number.isFinite(daTra) || daTra < 0) {
      setLoanError('Số tiền đã trả phải lớn hơn hoặc bằng 0.');
      return;
    }

    const conLai = Math.max(0, tongVay - daTra);
    const payload: Omit<DebtRecord, 'rowIndex'> = {
      id: editingDebt ? editingDebt.id : createItemId('vn'),
      tenKhoanVay: cleanName,
      chuNo: cleanLender,
      tongVay,
      daTra,
      conLai,
      ngayVay: ngayVay || todayIso,
      mucTraHangThang: Math.max(0, mucTra),
      ghiChu: ghiChuVay.trim(),
      trangThai: conLai <= 0 ? 'Đã tất toán' : 'Đang trả',
    };

    setLoanSheetOpen(false);
    onSaveDebt(payload, editingDebt ?? undefined);
  };

  const openRepaymentSheet = (debt: DebtRecord) => {
    setRepayTarget(debt);
    const defaultAmt =
      debt.mucTraHangThang > 0 ? Math.min(debt.conLai, debt.mucTraHangThang) : '';
    setRepayAmountInput(defaultAmt ? String(defaultAmt) : '');
    setRepayDate(todayIso);
    setRepayMethod('Chuyển khoản');
    setRepayNote('');
    setRecordInThuChi(true);
    setRepayExpenseCategory(suggestDebtExpenseCategory(debt.tenKhoanVay));
    setRepayError(null);
  };

  const parsedRepayAmount = useMemo(() => {
    const num = Number(repayAmountInput.replace(/[^\d]/g, ''));
    return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
  }, [repayAmountInput]);

  const repaymentPreview = useMemo(() => {
    if (!repayTarget) return null;
    return computeRepaymentPreview(repayTarget, parsedRepayAmount);
  }, [repayTarget, parsedRepayAmount]);

  const handleConfirmRepaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayTarget) return;
    if (parsedRepayAmount <= 0) {
      setRepayError('Vui lòng nhập số tiền trả kỳ này lớn hơn 0.');
      return;
    }
    if (!repayDate) {
      setRepayError('Vui lòng chọn ngày trả nợ.');
      return;
    }

    const payload: RecordRepaymentPayload = {
      debt: repayTarget,
      paymentAmount: parsedRepayAmount,
      ngayTra: repayDate,
      phuongThuc: repayMethod,
      ghiChu: repayNote.trim(),
      recordInThuChi,
      expenseCategory: repayExpenseCategory,
    };

    setRepayTarget(null);
    onRecordRepayment(payload);
  };

  if (isLoading) {
    return (
      <div className="space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 sm:gap-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-44 rounded-lg bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-2 sm:space-y-3">
      {/* Top Row: 3 Portfolio Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 sm:gap-2">
        <div className="rounded-lg bg-white border border-slate-200 px-3 py-2 sm:py-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[10.5px] sm:text-xs font-semibold text-slate-500">
              Tổng nợ gốc đang vay
            </p>
            <Landmark className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
          </div>
          <p className="font-display text-base sm:text-lg font-extrabold text-slate-900 tabular-nums mt-0.5 truncate">
            {formatVnd(portfolio.totalPrincipal)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            {portfolio.activeCount} đang trả · {portfolio.settledCount} đã tất toán
          </p>
        </div>

        <div className="rounded-lg bg-white border border-slate-200 px-3 py-2 sm:py-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[10.5px] sm:text-xs font-semibold text-slate-500">Tổng đã trả</p>
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
          </div>
          <p className="font-display text-base sm:text-lg font-extrabold text-emerald-700 tabular-nums mt-0.5 truncate">
            {formatVnd(portfolio.totalPaid)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
            {repayments.length} kỳ trả nợ đã ghi nhận
          </p>
        </div>

        <div className="rounded-lg bg-white border border-slate-200 px-3 py-2 sm:py-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[10.5px] sm:text-xs font-semibold text-slate-500">
              Tổng dư nợ còn lại
            </p>
            <span className="text-[10.5px] font-bold text-blue-700 tabular-nums">
              Đã trả {portfolio.overallProgressPct.toFixed(1)}%
            </span>
          </div>
          <p className="font-display text-base sm:text-lg font-extrabold text-rose-700 tabular-nums mt-0.5 truncate">
            {formatVnd(portfolio.totalRemaining)}
          </p>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${Math.min(100, portfolio.overallProgressPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Action Toolbar: Filters + Sheet Re-config + Add Loan CTA */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-white border border-slate-200 px-2.5 py-2">
        <div className="flex items-center gap-1 flex-wrap">
          {(
            [
              { id: 'all', label: `Tất cả (${debts.length})` },
              { id: 'active', label: `Đang trả (${portfolio.activeCount})` },
              { id: 'settled', label: `Đã tất toán (${portfolio.settledCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[26px] px-2 py-0.5 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 ml-auto flex-wrap">
          <button
            type="button"
            onClick={() => setCsvSheetOpen(true)}
            aria-label="Tải danh sách khoản vay lên từ file CSV"
            className="min-h-[28px] sm:min-h-[30px] px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] sm:text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5 text-blue-700" />
            <span>Tải lên</span>
          </button>

          <button
            type="button"
            onClick={onInitAndSyncSheets}
            disabled={isSyncing}
            className="min-h-[28px] sm:min-h-[30px] px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] sm:text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-blue-700 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>Cấu hình / Đồng bộ lại Sheet</span>
          </button>

          <button
            type="button"
            onClick={openCreateLoanSheet}
            className="min-h-[28px] sm:min-h-[30px] px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] sm:text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm khoản vay mới
          </button>
        </div>
      </div>

      {/* Explanatory Banner: Loans never inflate real income */}
      <p className="text-[11px] text-slate-500 px-0.5">
        Các khoản đi vay được lưu riêng tại tab <span className="font-mono text-slate-700">VayNo</span> &amp;{' '}
        <span className="font-mono text-slate-700">LichSuTraNo</span> trên Google Sheet, không gộp vào Thu nhập thực.
      </p>

      {/* Loan Cards List */}
      {sortedDebts.length === 0 ? (
        <div className="rounded-lg bg-white border border-slate-200 px-4 py-8 text-center space-y-2">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <CreditCard className="h-5 w-5" />
          </div>
          <p className="font-display text-sm font-bold text-slate-900">
            {debts.length === 0
              ? 'Chưa có khoản vay nợ nào trong sổ'
              : 'Không có khoản vay nào phù hợp bộ lọc'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {debts.length === 0
              ? 'Thêm khoản vay ngân hàng hoặc mượn người thân để theo dõi tiến độ trả nợ và đồng bộ hai chiều với Google Sheet.'
              : 'Thử chuyển sang bộ lọc "Tất cả" để xem toàn bộ khoản vay.'}
          </p>
          {debts.length === 0 && (
            <button
              type="button"
              onClick={openCreateLoanSheet}
              className="min-h-[34px] px-4 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm khoản vay mới
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {sortedDebts.map((debt) => {
            const pct = computeLoanProgressPct(debt);
            const isSettled = debt.trangThai === 'Đã tất toán' || debt.conLai <= 0;
            const historyCount = repaymentCountMap.get(debt.id) ?? 0;

            return (
              <article
                key={debt.id}
                className={`rounded-lg bg-white border p-3 space-y-2.5 transition-colors ${
                  isSettled ? 'border-emerald-200/90 bg-emerald-50/15' : 'border-slate-200'
                }`}
              >
                {/* Header: Name, Lender, Status, Edit/Delete */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="font-display text-sm font-bold text-slate-900 truncate">
                        {debt.tenKhoanVay}
                      </h3>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${
                          isSettled
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {isSettled ? 'Đã tất toán' : 'Đang trả'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5 truncate">
                      Chủ nợ: <strong className="text-slate-800">{debt.chuNo}</strong>
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">Vay ngày {debt.ngayVay}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditLoanSheet(debt)}
                      aria-label={`Sửa khoản vay ${debt.tenKhoanVay}`}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDebt(debt)}
                      aria-label={`Xóa khoản vay ${debt.tenKhoanVay}`}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="text-slate-500 font-medium">Tiến độ trả nợ</span>
                    <span
                      className={`font-bold tabular-nums ${
                        isSettled ? 'text-emerald-700' : 'text-blue-700'
                      }`}
                    >
                      {pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isSettled ? 'bg-emerald-600' : 'bg-blue-700'
                      }`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>

                {/* 3 Prominent Numbers: Tổng vay | Đã trả (xanh lá) | Còn lại (đỏ) */}
                <div className="grid grid-cols-3 gap-1.5 rounded-md bg-slate-50 border border-slate-100 p-2">
                  <div className="min-w-0">
                    <p className="text-[10px] text-slate-500 truncate">Tổng vay</p>
                    <p className="font-display text-xs sm:text-[13px] font-extrabold text-slate-900 tabular-nums truncate mt-0.5">
                      {formatVnd(debt.tongVay)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] text-slate-500 truncate">Đã trả</p>
                    <p className="font-display text-xs sm:text-[13px] font-extrabold text-emerald-700 tabular-nums truncate mt-0.5">
                      {formatVnd(debt.daTra)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] text-slate-500 truncate">Còn lại</p>
                    <p
                      className={`font-display text-xs sm:text-[13px] font-extrabold tabular-nums truncate mt-0.5 ${
                        debt.conLai > 0 ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatVnd(debt.conLai)}
                    </p>
                  </div>
                </div>

                {/* Optional Monthly Target & Note */}
                {(debt.mucTraHangThang > 0 || debt.ghiChu) && (
                  <div className="text-[11px] text-slate-500 space-y-0.5">
                    {debt.mucTraHangThang > 0 && (
                      <p className="tabular-nums inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-slate-400 shrink-0" />
                        Mức trả dự kiến: <strong className="text-slate-700">{formatVnd(debt.mucTraHangThang)}/tháng</strong>
                      </p>
                    )}
                    {debt.ghiChu && <p className="truncate">Ghi chú: {debt.ghiChu}</p>}
                  </div>
                )}

                {/* 2 Primary Action Buttons: [Trả nợ] and [Lịch sử trả] */}
                <div className="pt-1 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSettled}
                    onClick={() => openRepaymentSheet(debt)}
                    className="flex-1 min-h-[34px] px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 disabled:bg-emerald-50 disabled:text-emerald-700 disabled:border disabled:border-emerald-200 disabled:cursor-default"
                  >
                    {isSettled ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Đã tất toán
                      </>
                    ) : (
                      'Trả nợ'
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setHistoryTarget(debt)}
                    className="flex-1 min-h-[34px] px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    <History className="h-3.5 w-3.5 text-slate-500" />
                    Lịch sử trả ({historyCount})
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal 1: Add / Edit Loan */}
      <BottomSheet
        open={loanSheetOpen}
        title={editingDebt ? 'Chỉnh sửa khoản vay' : 'Thêm khoản vay mới'}
        subtitle="Lưu riêng tại tab VayNo trên Google Sheet — không gộp vào Thu nhập"
        onClose={() => setLoanSheetOpen(false)}
      >
        <form onSubmit={handleSaveLoanSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="loan-name" className="block text-xs font-medium text-slate-700 mb-1">
              Tên khoản vay
            </label>
            <input
              id="loan-name"
              type="text"
              required
              value={tenKhoanVay}
              onChange={(e) => {
                setTenKhoanVay(e.target.value);
                if (loanError) setLoanError(null);
              }}
              placeholder="Ví dụ: Vay mua nhà Vietcombank, Mượn anh Hùng..."
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="loan-lender" className="block text-xs font-medium text-slate-700 mb-1">
                Chủ nợ / Ngân hàng
              </label>
              <input
                id="loan-lender"
                type="text"
                required
                value={chuNo}
                onChange={(e) => {
                  setChuNo(e.target.value);
                  if (loanError) setLoanError(null);
                }}
                placeholder="Ví dụ: Vietcombank, Anh Hùng"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label htmlFor="loan-date" className="block text-xs font-medium text-slate-700 mb-1">
                Ngày vay
              </label>
              <input
                id="loan-date"
                type="date"
                required
                value={ngayVay}
                onChange={(e) => setNgayVay(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="loan-principal" className="block text-xs font-medium text-slate-700 mb-1">
              Tổng tiền vay (VNĐ)
            </label>
            <input
              id="loan-principal"
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              required
              value={tongVayInput}
              onChange={(e) => {
                setTongVayInput(e.target.value);
                if (loanError) setLoanError(null);
              }}
              placeholder="Ví dụ: 100000000"
              className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-base font-bold tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            {Number(tongVayInput) > 0 && (
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Hiển thị: {formatVnd(Number(tongVayInput))}
              </p>
            )}
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {LOAN_QUICK_PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => {
                    const current = Number(tongVayInput) || 0;
                    setTongVayInput(String(current + p.value));
                    if (loanError) setLoanError(null);
                  }}
                  className="min-h-[30px] px-2.5 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 tabular-nums"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="loan-paid" className="block text-xs font-medium text-slate-700 mb-1">
                Đã trả trước đó (VNĐ)
              </label>
              <input
                id="loan-paid"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={daTraInput}
                onChange={(e) => setDaTraInput(e.target.value)}
                placeholder="0"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label htmlFor="loan-monthly" className="block text-xs font-medium text-slate-700 mb-1">
                Mức trả hàng tháng dự kiến (VNĐ)
              </label>
              <input
                id="loan-monthly"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={mucTraHangThangInput}
                onChange={(e) => setMucTraHangThangInput(e.target.value)}
                placeholder="Không bắt buộc"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="loan-note" className="block text-xs font-medium text-slate-700 mb-1">
              Ghi chú
            </label>
            <input
              id="loan-note"
              type="text"
              value={ghiChuVay}
              onChange={(e) => setGhiChuVay(e.target.value)}
              placeholder="Lãi suất, ngày đến hạn hàng tháng..."
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {loanError && <p className="text-xs text-rose-600">{loanError}</p>}

          <div className="pt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLoanSheetOpen(false)}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors"
            >
              {editingDebt ? 'Lưu thay đổi' : 'Lưu vào tab VayNo'}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Modal 2: Record Repayment ("Ghi nhận trả nợ") */}
      <BottomSheet
        open={Boolean(repayTarget)}
        title="Ghi nhận trả nợ"
        subtitle={
          repayTarget
            ? `${repayTarget.tenKhoanVay} · Chủ nợ: ${repayTarget.chuNo}`
            : ''
        }
        onClose={() => setRepayTarget(null)}
      >
        {repayTarget && repaymentPreview && (
          <form onSubmit={handleConfirmRepaymentSubmit} className="space-y-3.5">
            {/* Current Status Summary */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 tabular-nums leading-relaxed">
              Tổng vay: <strong className="text-slate-900">{formatVndPlain(repayTarget.tongVay)}</strong>
              {' | '}
              Đã trả: <strong className="text-emerald-700">{formatVndPlain(repayTarget.daTra)}</strong>
              {' | '}
              Còn lại: <strong className="text-rose-700">{formatVndPlain(repayTarget.conLai)}</strong>
            </div>

            {/* Repayment Amount + Quick Buttons */}
            <div>
              <label
                htmlFor="repay-amount"
                className="block text-xs font-semibold text-slate-800 mb-1"
              >
                Số tiền trả kỳ này (VNĐ)
              </label>
              <input
                id="repay-amount"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                required
                value={repayAmountInput}
                onChange={(e) => {
                  setRepayAmountInput(e.target.value);
                  if (repayError) setRepayError(null);
                }}
                placeholder="Nhập số tiền trả kỳ này"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 text-lg font-bold tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />

              <div className="mt-2 flex flex-wrap gap-1.5">
                {REPAYMENT_QUICK_PRESETS.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => {
                      const current = Number(repayAmountInput) || 0;
                      setRepayAmountInput(String(current + p.value));
                      if (repayError) setRepayError(null);
                    }}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 tabular-nums"
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setRepayAmountInput(String(repayTarget.conLai));
                    if (repayError) setRepayError(null);
                  }}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-semibold text-blue-800"
                >
                  Trả hết phần còn lại
                </button>
              </div>
            </div>

            {/* Instant Live Preview */}
            <div
              className={`rounded-xl border px-3 py-2.5 space-y-1 text-xs tabular-nums ${
                repaymentPreview.willSettle && parsedRepayAmount > 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-blue-50/70 border-blue-200/80 text-blue-950'
              }`}
            >
              <p className="font-semibold leading-snug">
                Sau kỳ này → Đã trả:{' '}
                <strong className="text-emerald-700">
                  {formatVndPlain(repaymentPreview.nextPaid)}
                </strong>
                {' | '}
                Còn lại:{' '}
                <strong
                  className={
                    repaymentPreview.nextRemaining > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }
                >
                  {formatVndPlain(repaymentPreview.nextRemaining)}
                </strong>
              </p>
              {repaymentPreview.willSettle && parsedRepayAmount > 0 && (
                <p className="text-[11px] font-semibold text-emerald-800 inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  Khoản vay này sẽ tự động chuyển trạng thái sang &ldquo;Đã tất toán&rdquo;.
                </p>
              )}
            </div>

            {/* Date & Payment Method */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="repay-date" className="block text-xs font-medium text-slate-700 mb-1">
                  Ngày trả
                </label>
                <input
                  id="repay-date"
                  type="date"
                  required
                  value={repayDate}
                  onChange={(e) => setRepayDate(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="repay-method"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Phương thức
                </label>
                <select
                  id="repay-method"
                  value={repayMethod}
                  onChange={(e) => setRepayMethod(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {paymentMethods.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="repay-note" className="block text-xs font-medium text-slate-700 mb-1">
                Ghi chú
              </label>
              <input
                id="repay-note"
                type="text"
                value={repayNote}
                onChange={(e) => setRepayNote(e.target.value)}
                placeholder={`Ví dụ: Trả nợ ${repayTarget.tenKhoanVay} kỳ này`}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            {/* Sync to ThuChi Checkbox + Category Dropdown */}
            <div className="rounded-xl border border-slate-200 p-3 space-y-2.5 bg-slate-50/60">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recordInThuChi}
                  onChange={(e) => setRecordInThuChi(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span className="text-xs font-semibold text-slate-800">
                  Đồng thời ghi nhận vào tab ThuChi
                </span>
              </label>

              {recordInThuChi && (
                <div>
                  <label
                    htmlFor="repay-expense-cat"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Danh mục chi trên tab ThuChi
                  </label>
                  <select
                    id="repay-expense-cat"
                    value={repayExpenseCategory}
                    onChange={(e) =>
                      setRepayExpenseCategory(e.target.value as DebtRepaymentCategory)
                    }
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    {DEBT_REPAYMENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {repayError && <p className="text-xs text-rose-600">{repayError}</p>}

            <div className="pt-1 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRepayTarget(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors"
              >
                Xác nhận trả
              </button>
            </div>
          </form>
        )}
      </BottomSheet>

      {/* Modal 3: Repayment History ("Lịch sử trả nợ") */}
      <BottomSheet
        open={Boolean(historyTarget)}
        title="Lịch sử trả nợ"
        subtitle={
          historyTarget
            ? `${historyTarget.tenKhoanVay} · Chủ nợ: ${historyTarget.chuNo}`
            : ''
        }
        onClose={() => setHistoryTarget(null)}
      >
        {historyTarget && (
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-[10px] text-slate-500">Tổng vay</p>
                <p className="text-xs font-bold text-slate-900 tabular-nums mt-0.5 truncate">
                  {formatVnd(historyTarget.tongVay)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-slate-500">Đã trả</p>
                <p className="text-xs font-bold text-emerald-700 tabular-nums mt-0.5 truncate">
                  {formatVnd(historyTarget.daTra)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-slate-500">Còn lại</p>
                <p className="text-xs font-bold text-rose-700 tabular-nums mt-0.5 truncate">
                  {formatVnd(historyTarget.conLai)}
                </p>
              </div>
            </div>

            {historyList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  Chưa có kỳ trả nợ nào được ghi nhận cho khoản vay này.
                </p>
                {historyTarget.conLai > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = historyTarget;
                      setHistoryTarget(null);
                      openRepaymentSheet(target);
                    }}
                    className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                  >
                    Ghi nhận kỳ trả đầu tiên
                  </button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                {historyList.map((rep) => (
                  <li
                    key={rep.id}
                    className="px-3 py-2.5 bg-white flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 tabular-nums">
                          {rep.ngayTra}
                        </span>
                        <span className="text-[11px] text-slate-500">· {rep.phuongThuc}</span>
                        {rep.daGhiThuChi && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[9.5px] font-semibold">
                            Đã ghi ThuChi
                          </span>
                        )}
                      </div>
                      {rep.ghiChu && (
                        <p className="text-[11px] text-slate-600 mt-0.5">{rep.ghiChu}</p>
                      )}
                    </div>
                    <span className="text-xs sm:text-sm font-extrabold text-emerald-700 tabular-nums whitespace-nowrap shrink-0">
                      -{formatVnd(rep.soTien)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              {historyTarget.conLai > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = historyTarget;
                    setHistoryTarget(null);
                    openRepaymentSheet(target);
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                >
                  + Trả thêm kỳ mới
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="min-h-[38px] px-4 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Đóng
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      <CsvTransferSheet<Omit<DebtRecord, 'rowIndex'>>
        open={csvSheetOpen}
        initialTab="import"
        title="Tải dữ liệu Sổ Vay Nợ"
        subtitle="Tải file CSV danh sách khoản vay lên tab VayNo hoặc xuất bản sao lưu."
        itemLabel="khoản vay"
        sheetTabName="VayNo"
        requiredColumnsHint="Tên khoản vay, Chủ nợ, Tổng vay"
        exportCount={debts.length}
        exportFilename={`so-vay-no-${todayIso}.csv`}
        templateFilename="mau-vay-no.csv"
        buildExportCsv={() => buildDebtsCsv(debts)}
        buildTemplateCsv={() => buildDebtsTemplateCsv(todayIso)}
        parseCsvText={(raw) => {
          const { items, skippedCount } = parseDebtsCsv(raw, todayIso);
          const totalPrincipal = items.reduce((acc, d) => acc + d.tongVay, 0);
          const totalRemaining = items.reduce((acc, d) => acc + d.conLai, 0);
          return {
            items,
            skippedCount,
            summaryText:
              items.length > 0
                ? `Tổng nợ gốc: ${formatVnd(totalPrincipal)} · Còn lại: ${formatVnd(totalRemaining)}`
                : undefined,
            previewRows: items.map((d) => ({
              primary: d.tenKhoanVay,
              secondary: `${d.chuNo} · Vay ${d.ngayVay} · ${d.trangThai}`,
              badge: formatVnd(d.tongVay),
            })),
          };
        }}
        onConfirmImport={(items) => onImportDebts?.(items)}
        onClose={() => setCsvSheetOpen(false)}
      />
    </div>
  );
}
