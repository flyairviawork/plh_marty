import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { Transaction, TransactionType } from '../types';
import {
  DEFAULT_EXPENSE_CATEGORY,
  DEFAULT_INCOME_CATEGORY,
  EMERGENCY_FUND_CATEGORY,
  ESSENTIAL_EXPENSE_CATEGORIES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  computeEmergencyFundRunway,
  computeMonthlyFinanceSummary,
  formatIsoDate,
  formatVnd,
  getMonthKey,
  isEmergencyFundCategory,
  shiftMonthKey,
} from '../utils/domainMath';
import { DEFAULT_WALLETS, createItemId } from '../utils/sheetsCodec';
import { BottomSheet } from './BottomSheet';

const QUICK_AMOUNT_PRESETS = [
  { value: 20_000, label: '+20k' },
  { value: 50_000, label: '+50k' },
  { value: 100_000, label: '+100k' },
  { value: 500_000, label: '+500k' },
  { value: 1_000_000, label: '+1tr' },
  { value: 5_000_000, label: '+5tr' },
] as const;

const EMERGENCY_LOCAL_STORAGE_PREFIX = 'nhipsong_emergency_fund_v1_';

export interface EmergencyFundSettings {
  emergencyFundInitialBalance: number;
  manualEssentialMonthly: number;
  useManualEssentialMonthly: boolean;
}

function formatVndPlain(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))} đ`;
}

function loadLocalEmergencySettings(userEmail?: string): EmergencyFundSettings | null {
  if (!userEmail) return null;
  try {
    const raw = window.localStorage.getItem(
      `${EMERGENCY_LOCAL_STORAGE_PREFIX}${userEmail.trim().toLowerCase()}`
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EmergencyFundSettings>;
    return {
      emergencyFundInitialBalance: Math.max(0, Math.round(Number(parsed.emergencyFundInitialBalance) || 0)),
      manualEssentialMonthly: Math.max(0, Math.round(Number(parsed.manualEssentialMonthly) || 0)),
      useManualEssentialMonthly: Boolean(parsed.useManualEssentialMonthly),
    };
  } catch {
    return null;
  }
}

function saveLocalEmergencySettings(userEmail: string | undefined, settings: EmergencyFundSettings) {
  if (!userEmail) return;
  try {
    window.localStorage.setItem(
      `${EMERGENCY_LOCAL_STORAGE_PREFIX}${userEmail.trim().toLowerCase()}`,
      JSON.stringify(settings)
    );
  } catch {
    // Ignore storage quota errors
  }
}

interface FinanceViewProps {
  transactions: Transaction[];
  isLoading: boolean;
  userEmail?: string;
  monthlyBudget?: number;
  wallets?: string[];
  emergencyFundInitialBalance?: number;
  manualEssentialMonthly?: number;
  useManualEssentialMonthly?: boolean;
  onSaveEmergencyFundSettings?: (settings: EmergencyFundSettings) => void;
  onSaveTransaction: (tx: Omit<Transaction, 'rowIndex'>, existing?: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
}

export function FinanceView({
  transactions,
  isLoading,
  userEmail,
  monthlyBudget = 0,
  wallets,
  emergencyFundInitialBalance = 0,
  manualEssentialMonthly = 0,
  useManualEssentialMonthly = false,
  onSaveEmergencyFundSettings,
  onSaveTransaction,
  onDeleteTransaction,
}: FinanceViewProps) {
  const walletOptions = useMemo(
    () => (wallets && wallets.length > 0 ? wallets : DEFAULT_WALLETS),
    [wallets]
  );
  const todayIso = formatIsoDate(new Date());
  const [monthKey, setMonthKey] = useState(() => getMonthKey(todayIso));
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [includeEmergencyInChart, setIncludeEmergencyInChart] = useState(false);

  // Local fallback synced with Sheet AccountProfile values
  const [localEmergencyOverride, setLocalEmergencyOverride] = useState<EmergencyFundSettings | null>(
    () => loadLocalEmergencySettings(userEmail)
  );

  useEffect(() => {
    setLocalEmergencyOverride(loadLocalEmergencySettings(userEmail));
  }, [userEmail]);

  // Prefer Sheet values once set, falling back to local cache if Sheet hasn't saved them yet
  const hasSheetEmergencyValues =
    emergencyFundInitialBalance > 0 || manualEssentialMonthly > 0 || useManualEssentialMonthly;

  const activeEmergencySettings: EmergencyFundSettings = useMemo(() => {
    if (hasSheetEmergencyValues) {
      return {
        emergencyFundInitialBalance,
        manualEssentialMonthly,
        useManualEssentialMonthly,
      };
    }
    return (
      localEmergencyOverride ?? {
        emergencyFundInitialBalance,
        manualEssentialMonthly,
        useManualEssentialMonthly,
      }
    );
  }, [
    hasSheetEmergencyValues,
    emergencyFundInitialBalance,
    manualEssentialMonthly,
    useManualEssentialMonthly,
    localEmergencyOverride,
  ]);

  // Bottom sheet form state (Add / Edit Transaction)
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [formType, setFormType] = useState<TransactionType>('expense');
  const [formAmount, setFormAmount] = useState('');
  const [formCategory, setFormCategory] = useState<string>(DEFAULT_EXPENSE_CATEGORY);
  const [formDate, setFormDate] = useState(todayIso);
  const [formPayment, setFormPayment] = useState(walletOptions[0]);
  const [formNote, setFormNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Bottom sheet state (Emergency Fund & Runway settings)
  const [fundSheetOpen, setFundSheetOpen] = useState(false);
  const [initialFundInput, setInitialFundInput] = useState('');
  const [useManualEssentialInput, setUseManualEssentialInput] = useState(false);
  const [manualEssentialInput, setManualEssentialInput] = useState('');
  const [fundFormError, setFundFormError] = useState<string | null>(null);

  const summary = useMemo(
    () => computeMonthlyFinanceSummary(transactions, monthKey),
    [transactions, monthKey]
  );

  const runway = useMemo(
    () =>
      computeEmergencyFundRunway(transactions, {
        initialBalance: activeEmergencySettings.emergencyFundInitialBalance,
        manualEssentialMonthly: activeEmergencySettings.manualEssentialMonthly,
        useManualEssentialMonthly: activeEmergencySettings.useManualEssentialMonthly,
        targetMonths: 6,
      }),
    [transactions, activeEmergencySettings]
  );

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions
      .filter((t) => getMonthKey(t.date) === monthKey)
      .filter((t) => (typeFilter === 'all' ? true : t.type === typeFilter))
      .filter((t) =>
        q
          ? t.category.toLowerCase().includes(q) ||
            t.note.toLowerCase().includes(q) ||
            t.paymentMethod.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.rowIndex - a.rowIndex);
  }, [transactions, monthKey, typeFilter, searchQuery]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, Transaction[]>();
    for (const tx of filteredTransactions) {
      const list = groups.get(tx.date) ?? [];
      list.push(tx);
      groups.set(tx.date, list);
    }
    return Array.from(groups.entries());
  }, [filteredTransactions]);

  const [yearNum, monthNum] = monthKey.split('-').map(Number);
  const monthLabel = `Tháng ${monthNum}, ${yearNum}`;

  const openCreateSheet = (
    initialType: TransactionType = 'expense',
    presetCategory?: string
  ) => {
    setEditingTx(null);
    setFormType(initialType);
    setFormCategory(
      presetCategory ??
        (initialType === 'expense' ? DEFAULT_EXPENSE_CATEGORY : DEFAULT_INCOME_CATEGORY)
    );
    setFormAmount('');
    setFormDate(todayIso);
    setFormPayment(walletOptions[0]);
    setFormNote('');
    setFormError(null);
    setSheetOpen(true);
  };

  const openEditSheet = (tx: Transaction) => {
    setEditingTx(tx);
    setFormType(tx.type);
    setFormCategory(tx.category);
    setFormAmount(String(tx.amount));
    setFormDate(tx.date);
    setFormPayment(tx.paymentMethod || walletOptions[0]);
    setFormNote(tx.note);
    setFormError(null);
    setSheetOpen(true);
  };

  const openEmergencyFundSheet = () => {
    setInitialFundInput(
      activeEmergencySettings.emergencyFundInitialBalance > 0
        ? String(activeEmergencySettings.emergencyFundInitialBalance)
        : ''
    );
    setUseManualEssentialInput(activeEmergencySettings.useManualEssentialMonthly);
    setManualEssentialInput(
      activeEmergencySettings.manualEssentialMonthly > 0
        ? String(activeEmergencySettings.manualEssentialMonthly)
        : runway.autoMonthlyEssential > 0
        ? String(runway.autoMonthlyEssential)
        : ''
    );
    setFundFormError(null);
    setFundSheetOpen(true);
  };

  const handleSaveEmergencySettings = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedInitial = initialFundInput.trim()
      ? Number(initialFundInput.replace(/[^\d]/g, ''))
      : 0;
    const parsedManual = manualEssentialInput.trim()
      ? Number(manualEssentialInput.replace(/[^\d]/g, ''))
      : 0;

    if (!Number.isFinite(parsedInitial) || parsedInitial < 0) {
      setFundFormError('Số dư gốc ban đầu phải là số không âm.');
      return;
    }
    if (useManualEssentialInput && (!Number.isFinite(parsedManual) || parsedManual <= 0)) {
      setFundFormError('Vui lòng nhập mức chi thiết yếu tối thiểu/tháng lớn hơn 0.');
      return;
    }

    const nextSettings: EmergencyFundSettings = {
      emergencyFundInitialBalance: Math.round(parsedInitial),
      manualEssentialMonthly: Math.max(0, Math.round(parsedManual)),
      useManualEssentialMonthly: useManualEssentialInput,
    };

    saveLocalEmergencySettings(userEmail, nextSettings);
    setLocalEmergencyOverride(nextSettings);
    setFundSheetOpen(false);
    onSaveEmergencyFundSettings?.(nextSettings);
  };

  const handleTypeSwitch = (nextType: TransactionType) => {
    setFormType(nextType);
    const list: readonly string[] =
      nextType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
    if (!list.includes(formCategory)) {
      setFormCategory(
        nextType === 'expense' ? DEFAULT_EXPENSE_CATEGORY : DEFAULT_INCOME_CATEGORY
      );
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(formAmount.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Vui lòng nhập số tiền lớn hơn 0.');
      return;
    }
    if (!formDate) {
      setFormError('Vui lòng chọn ngày giao dịch.');
      return;
    }

    const payload: Omit<Transaction, 'rowIndex'> = {
      id: editingTx ? editingTx.id : createItemId('tc'),
      date: formDate,
      type: formType,
      category:
        formCategory.trim() || (formType === 'income' ? 'Thu nhập khác' : 'Chi khác'),
      amount: Math.round(numericAmount),
      note: formNote.trim(),
      paymentMethod: formPayment,
      updatedAt: new Date().toISOString(),
    };

    setSheetOpen(false);
    onSaveTransaction(payload, editingTx ?? undefined);
  };

  const formatDateHeading = (iso: string) => {
    if (iso === todayIso) return 'Hôm nay';
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const weekdays = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    return `${weekdays[dt.getDay()]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  };

  // Preserve legacy category button when editing older records so old data is never broken
  const categoriesForForm = useMemo(() => {
    const base: string[] =
      formType === 'expense' ? [...EXPENSE_CATEGORIES] : [...INCOME_CATEGORIES];
    if (formCategory && !base.includes(formCategory)) {
      return [...base, formCategory];
    }
    return base;
  }, [formType, formCategory]);

  const chartCategories = includeEmergencyInChart
    ? summary.expenseCategories
    : summary.livingExpenseCategories;

  const chartTotalExpense = includeEmergencyInChart
    ? summary.totalExpense
    : summary.livingExpense;

  const runwayTone =
    runway.status === 'safe'
      ? {
          text: 'text-emerald-700',
          bar: 'bg-emerald-600',
          iconBg: 'bg-emerald-50 text-emerald-700',
        }
      : runway.status === 'warning'
      ? {
          text: 'text-amber-600',
          bar: 'bg-amber-500',
          iconBg: 'bg-amber-50 text-amber-700',
        }
      : runway.status === 'danger'
      ? {
          text: 'text-rose-700',
          bar: 'bg-rose-600',
          iconBg: 'bg-rose-50 text-rose-700',
        }
      : {
          text: 'text-slate-700',
          bar: 'bg-slate-300',
          iconBg: 'bg-slate-100 text-slate-600',
        };

  return (
    <div className="space-y-1.5 sm:space-y-2.5">
      {/* Ultra-dense Month selector + Add CTA */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-0.5 rounded-md bg-white border border-slate-200 p-0.5">
          <button
            type="button"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
            aria-label="Tháng trước"
            className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </button>
          <span className="px-1.5 sm:px-2 text-[11px] sm:text-xs font-bold text-slate-900 whitespace-nowrap tabular-nums">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
            aria-label="Tháng sau"
            className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => openCreateSheet('expense')}
          className="min-h-[28px] sm:min-h-[30px] px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] sm:text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          Ghi thu chi
        </button>
      </div>

      {/* Ultra-dense 3-column Single-Row Summary Strip */}
      <div className="grid grid-cols-3 gap-1 sm:gap-2">
        <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5 sm:px-3 sm:py-2">
          <p className="text-[9.5px] sm:text-[10.5px] font-medium text-slate-500 truncate">
            Số dư
          </p>
          <p
            className={`font-display text-xs sm:text-base font-extrabold tabular-nums truncate leading-tight mt-0.5 ${
              summary.netBalance >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {summary.netBalance > 0 ? '+' : ''}
            {formatVnd(summary.netBalance)}
          </p>
        </div>

        <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5 sm:px-3 sm:py-2">
          <div className="flex items-center justify-between gap-0.5">
            <p className="text-[9.5px] sm:text-[10.5px] font-medium text-slate-500 truncate">Thu</p>
            <ArrowDownLeft className="h-3 w-3 text-emerald-600 shrink-0" aria-hidden="true" />
          </div>
          <p className="font-display text-xs sm:text-base font-extrabold text-emerald-700 tabular-nums truncate leading-tight mt-0.5">
            +{formatVnd(summary.totalIncome)}
          </p>
        </div>

        <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5 sm:px-3 sm:py-2">
          <div className="flex items-center justify-between gap-0.5">
            <p className="text-[9.5px] sm:text-[10.5px] font-medium text-slate-500 truncate">Chi</p>
            <ArrowUpRight className="h-3 w-3 text-rose-600 shrink-0" aria-hidden="true" />
          </div>
          <p className="font-display text-xs sm:text-base font-extrabold text-rose-700 tabular-nums truncate leading-tight mt-0.5">
            -{formatVnd(summary.totalExpense)}
          </p>
        </div>
      </div>

      {/* Prominent Emergency Fund & Survival Runway Card */}
      <button
        type="button"
        onClick={openEmergencyFundSheet}
        aria-label="Quỹ dự phòng — Nhấn để xem hoặc chỉnh sửa số dư gốc và chi phí thiết yếu"
        className="w-full text-left rounded-lg bg-white border border-slate-200 hover:border-blue-300 px-2.5 py-2 sm:px-3.5 sm:py-2.5 space-y-1.5 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600/20"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`flex h-6 w-6 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-md ${runwayTone.iconBg}`}
            >
              <Shield className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-[10.5px] sm:text-xs font-bold text-slate-700">
                  Quỹ dự phòng
                </span>
                <span
                  className={`font-display text-sm sm:text-lg font-extrabold tabular-nums leading-none ${runwayTone.text}`}
                >
                  Trụ được:{' '}
                  {runway.runwayMonths !== null ? `${runway.runwayMonths.toFixed(1)} tháng` : '-- tháng'}
                </span>
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-semibold text-blue-700 shrink-0">
            <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
            <span className="hidden sm:inline">Chỉnh sửa</span>
          </span>
        </div>

        {/* 6-month target progress bar (Red < 3m, Yellow 3-5.9m, Green >= 6m) */}
        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${runwayTone.bar}`}
            style={{
              width: `${
                runway.runwayMonths !== null
                  ? Math.min(100, Math.max(runway.currentBalance > 0 ? 4 : 0, runway.progressPercent))
                  : 0
              }%`,
            }}
          />
        </div>

        <p className="text-[10px] sm:text-[11px] text-slate-600 tabular-nums leading-snug">
          Số dư quỹ:{' '}
          <strong className="font-semibold text-slate-900">
            {formatVndPlain(runway.currentBalance)}
          </strong>{' '}
          | Chi thiết yếu/tháng:{' '}
          <strong className="font-semibold text-slate-900">
            {runway.effectiveMonthlyEssential > 0
              ? formatVndPlain(runway.effectiveMonthlyEssential)
              : 'Chưa có'}
          </strong>{' '}
          (Mục tiêu an toàn: {runway.targetMonths} tháng)
        </p>
      </button>

      {/* Compact Monthly Budget Line (based on livingExpense so emergency savings don't trigger false overspend) */}
      {monthlyBudget > 0 && (() => {
        const usedPercent = Math.round((summary.livingExpense / monthlyBudget) * 100);
        const isOverBudget = summary.livingExpense > monthlyBudget;
        const remaining = monthlyBudget - summary.livingExpense;
        return (
          <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 space-y-1">
            <div className="flex flex-wrap items-baseline justify-between gap-1 text-[10px] sm:text-[11px]">
              <span className="font-semibold text-slate-800">
                Hạn mức sinh hoạt
                {isOverBudget ? (
                  <span className="text-rose-700"> · Vượt {formatVnd(Math.abs(remaining))}</span>
                ) : (
                  ` · Còn ${formatVnd(remaining)}`
                )}
              </span>
              <span className="text-slate-600 tabular-nums">
                <strong className={isOverBudget ? 'text-rose-700' : 'text-slate-900'}>
                  {formatVnd(summary.livingExpense)}
                </strong>{' '}
                / {formatVnd(monthlyBudget)} ({usedPercent}%)
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  isOverBudget
                    ? 'bg-rose-600'
                    : usedPercent >= 80
                    ? 'bg-amber-500'
                    : 'bg-blue-600'
                }`}
                style={{ width: `${Math.min(100, Math.max(2, usedPercent))}%` }}
              />
            </div>
          </div>
        );
      })()}

      {/* Main 2-column responsive body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 sm:gap-3 items-start">
        {/* Left/Main: Filters + Ultra-dense Transaction Ledger */}
        <div className="lg:col-span-8 space-y-1.5 sm:space-y-2">
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-200/75 rounded-md shrink-0">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'expense', label: 'Chi' },
                  { id: 'income', label: 'Thu' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTypeFilter(item.id)}
                  className={`min-h-[26px] sm:min-h-[28px] px-2 sm:px-2.5 py-0.5 rounded text-[10.5px] sm:text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    typeFilter === item.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 min-w-0">
              <Search
                className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm danh mục, ghi chú..."
                aria-label="Tìm kiếm giao dịch"
                className="w-full min-h-[28px] sm:min-h-[30px] rounded-md border border-slate-200 bg-white pl-7 pr-2 text-[11px] sm:text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="animate-pulse flex items-center justify-between gap-2">
                  <div className="h-6 w-40 rounded bg-slate-100" />
                  <div className="h-4 w-20 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : groupedByDate.length === 0 ? (
            <div className="rounded-lg bg-white border border-slate-200 px-4 py-6 text-center">
              <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                <Wallet className="h-4 w-4" />
              </div>
              <h3 className="mt-2 font-display text-xs sm:text-sm font-bold text-slate-900">
                Chưa có giao dịch trong {monthLabel.toLowerCase()}
              </h3>
              <button
                type="button"
                onClick={() => openCreateSheet('expense')}
                className="mt-3 min-h-[32px] px-3 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm giao dịch đầu tiên
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              {groupedByDate.map(([dateIso, items]) => {
                const dayNet = items.reduce(
                  (acc, t) => acc + (t.type === 'income' ? t.amount : -t.amount),
                  0
                );
                return (
                  <section
                    key={dateIso}
                    className="rounded-lg bg-white border border-slate-200 overflow-hidden"
                  >
                    <div className="flex items-center justify-between px-2.5 py-1 bg-slate-50/90 border-b border-slate-100">
                      <h3 className="text-[10.5px] sm:text-[11px] font-bold text-slate-700">
                        {formatDateHeading(dateIso)}
                      </h3>
                      <span className="text-[10.5px] sm:text-[11px] font-semibold text-slate-500 tabular-nums">
                        {dayNet >= 0 ? '+' : ''}
                        {formatVnd(dayNet)}
                      </span>
                    </div>

                    <ul className="divide-y divide-slate-100">
                      {items.map((tx) => {
                        const isEmergencyTx = isEmergencyFundCategory(tx.category);
                        return (
                          <li
                            key={tx.id}
                            className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 hover:bg-slate-50/70 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => openEditSheet(tx)}
                              className="flex-1 min-w-0 flex items-center gap-2 text-left"
                            >
                              <div
                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                                  isEmergencyTx
                                    ? 'bg-blue-50 text-blue-700'
                                    : tx.type === 'income'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                {isEmergencyTx ? (
                                  <Shield className="h-3.5 w-3.5" />
                                ) : tx.type === 'income' ? (
                                  <ArrowDownLeft className="h-3.5 w-3.5" />
                                ) : (
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-[12px] sm:text-[12.5px] font-semibold text-slate-900 truncate leading-tight">
                                  {tx.note || tx.category}
                                </p>
                                <p className="text-[10px] text-slate-500 truncate leading-tight">
                                  {tx.category} · {tx.paymentMethod}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-0.5 shrink-0">
                              <span
                                className={`text-[12px] sm:text-[12.5px] font-bold tabular-nums whitespace-nowrap ${
                                  isEmergencyTx
                                    ? 'text-blue-700'
                                    : tx.type === 'income'
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {tx.type === 'income' ? '+' : '-'}
                                {formatVnd(tx.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() => openEditSheet(tx)}
                                aria-label={`Sửa giao dịch ${tx.note || tx.category}`}
                                className="hidden sm:flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteTransaction(tx)}
                                aria-label={`Xóa giao dịch ${tx.note || tx.category}`}
                                className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {/* Right column: Ultra-dense Living Expense Breakdown (Trích quỹ dự phòng separated by default) */}
        <aside className="lg:col-span-4 rounded-lg bg-white border border-slate-200 p-2.5 sm:p-3 space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-xs sm:text-sm font-bold text-slate-900">
                Cơ cấu chi tháng {monthNum}
              </h2>
              <p className="text-[10px] text-slate-500 tabular-nums">
                {includeEmergencyInChart ? 'Tổng chi (gồm trích quỹ)' : 'Chi sinh hoạt'}:{' '}
                <strong className="font-semibold text-slate-700">
                  {formatVnd(chartTotalExpense)}
                </strong>
              </p>
            </div>
            <span className="text-[10px] text-slate-500 shrink-0">
              {chartCategories.length} mục
            </span>
          </div>

          {chartCategories.length === 0 ? (
            <p className="text-[11px] text-slate-500 py-1">Chưa có khoản chi sinh hoạt nào.</p>
          ) : (
            <div className="space-y-1.5">
              {chartCategories.map((item) => {
                const isReserve = isEmergencyFundCategory(item.category);
                return (
                  <div key={item.category} className="space-y-0.5">
                    <div className="flex items-baseline justify-between gap-2 text-[10.5px] sm:text-[11px]">
                      <span className="font-medium text-slate-800 truncate">{item.category}</span>
                      <span className="text-slate-600 tabular-nums whitespace-nowrap">
                        {formatVnd(item.amount)} · {item.percentage}%
                      </span>
                    </div>
                    <div className="h-1 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          isReserve ? 'bg-emerald-600' : 'bg-blue-600'
                        }`}
                        style={{ width: `${Math.max(4, Math.min(100, item.percentage))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Separated Emergency Fund Contribution Row (never distorts regular living expenses by default) */}
          {summary.emergencyFundContribution > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <div className="flex items-center justify-between gap-2 rounded-md bg-blue-50/70 border border-blue-100 px-2 py-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Shield className="h-3.5 w-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                  <span className="text-[10.5px] font-semibold text-blue-950 truncate">
                    {EMERGENCY_FUND_CATEGORY}
                  </span>
                </div>
                <span className="text-[11px] font-bold text-blue-800 tabular-nums whitespace-nowrap">
                  +{formatVnd(summary.emergencyFundContribution)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-500">
                  {includeEmergencyInChart
                    ? 'Đang gộp vào biểu đồ trên'
                    : 'Đã tách riêng khỏi chi sinh hoạt'}
                </span>
                <button
                  type="button"
                  onClick={() => setIncludeEmergencyInChart((prev) => !prev)}
                  className="text-[10px] font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-2 whitespace-nowrap"
                >
                  {includeEmergencyInChart ? 'Tách riêng' : 'Gộp vào biểu đồ'}
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Add / Edit Transaction Bottom Sheet */}
      <BottomSheet
        open={sheetOpen}
        title={editingTx ? 'Chỉnh sửa giao dịch' : 'Ghi khoản thu chi mới'}
        subtitle="Đồng bộ trực tiếp vào tab ThuChi trên Google Sheets"
        onClose={() => setSheetOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors ${
                formType === 'expense'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chi tiêu (-)
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors ${
                formType === 'income'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Thu nhập (+)
            </button>
          </div>

          <div>
            <label htmlFor="tx-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
              Số tiền (VNĐ)
            </label>
            <input
              id="tx-amount"
              type="number"
              inputMode="numeric"
              min="1"
              step="1000"
              required
              value={formAmount}
              onChange={(e) => {
                setFormAmount(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="Ví dụ: 65000"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 text-lg font-bold tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            {Number(formAmount) > 0 && (
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Hiển thị: {formatVnd(Number(formAmount))}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_AMOUNT_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => {
                    const current = Number(formAmount) || 0;
                    setFormAmount(String(current + preset.value));
                    if (formError) setFormError(null);
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 tabular-nums transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Danh mục</label>
            <div className="flex flex-wrap gap-1.5">
              {categoriesForForm.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFormCategory(cat)}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    formCategory === cat
                      ? 'bg-slate-900 text-white border-slate-900'
                      : isEmergencyFundCategory(cat)
                      ? 'bg-blue-50/60 text-blue-900 border-blue-200 hover:bg-blue-50'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tx-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                Ngày
              </label>
              <input
                id="tx-date"
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label htmlFor="tx-method" className="block text-xs font-medium text-slate-700 mb-1.5">
                Phương thức
              </label>
              <select
                id="tx-method"
                value={formPayment}
                onChange={(e) => setFormPayment(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                {(formPayment && !walletOptions.includes(formPayment)
                  ? [...walletOptions, formPayment]
                  : walletOptions
                ).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="tx-note" className="block text-xs font-medium text-slate-700 mb-1.5">
              Ghi chú
            </label>
            <input
              id="tx-note"
              type="text"
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              placeholder="Ví dụ: Cà phê sáng với khách hàng"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {formError && <p className="text-xs text-rose-600">{formError}</p>}

          <div className="pt-2 flex items-center justify-between gap-3">
            {editingTx ? (
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(false);
                  onDeleteTransaction(editingTx);
                }}
                className="min-h-[46px] px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-sm font-semibold text-rose-700 hover:bg-rose-100 transition-colors"
              >
                Xóa
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors"
              >
                {editingTx ? 'Lưu thay đổi' : 'Lưu vào Sheet'}
              </button>
            </div>
          </div>
        </form>
      </BottomSheet>

      {/* Emergency Fund & Survival Runway Settings Bottom Sheet */}
      <BottomSheet
        open={fundSheetOpen}
        title="Quỹ dự phòng & Chỉ số sinh tồn"
        subtitle="Lưu trên máy và đồng bộ vào tab TaiKhoan của Google Sheets"
        onClose={() => setFundSheetOpen(false)}
      >
        <form onSubmit={handleSaveEmergencySettings} className="space-y-4">
          {/* Live Breakdown */}
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Số dư gốc ban đầu</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {formatVndPlain(runway.initialBalance)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">
                Tổng đã trích quỹ ({runway.contributedCount} giao dịch)
              </span>
              <span className="font-semibold text-blue-700 tabular-nums">
                +{formatVndPlain(runway.contributedTotal)}
              </span>
            </div>
            <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900">Tổng Quỹ dự phòng hiện tại</span>
              <span className="font-display text-sm font-extrabold text-slate-900 tabular-nums">
                {formatVndPlain(runway.currentBalance)}
              </span>
            </div>
          </div>

          {/* Initial Balance Input */}
          <div>
            <label
              htmlFor="fund-initial-balance"
              className="block text-xs font-semibold text-slate-800 mb-1.5"
            >
              Số dư gốc ban đầu (VNĐ)
            </label>
            <input
              id="fund-initial-balance"
              type="number"
              inputMode="numeric"
              min="0"
              step="100000"
              value={initialFundInput}
              onChange={(e) => {
                setInitialFundInput(e.target.value);
                if (fundFormError) setFundFormError(null);
              }}
              placeholder="Nhập tiền tiết kiệm dự phòng đã có sẵn từ trước"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-bold tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {[
                { value: 5_000_000, label: '+5tr' },
                { value: 10_000_000, label: '+10tr' },
                { value: 50_000_000, label: '+50tr' },
              ].map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => {
                    const current = Number(initialFundInput) || 0;
                    setInitialFundInput(String(current + preset.value));
                    if (fundFormError) setFundFormError(null);
                  }}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 tabular-nums transition-colors"
                >
                  {preset.label}
                </button>
              ))}
              {Number(initialFundInput) > 0 && (
                <button
                  type="button"
                  onClick={() => setInitialFundInput('0')}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600 transition-colors"
                >
                  Đặt 0
                </button>
              )}
            </div>
          </div>

          {/* Essential Monthly Expense Section */}
          <div className="rounded-xl border border-slate-200 p-3 space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900">
                  Chi thiết yếu TB/tháng (tự động)
                </span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {runway.autoMonthlyEssential > 0
                    ? formatVndPlain(runway.autoMonthlyEssential)
                    : 'Chưa đủ dữ liệu'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Tính từ {runway.essentialMonthsCount} tháng có dữ liệu trên 7 mục bắt buộc:{' '}
                {ESSENTIAL_EXPENSE_CATEGORIES.join(', ')}.
              </p>
            </div>

            <label className="flex items-center gap-2 pt-1.5 border-t border-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={useManualEssentialInput}
                onChange={(e) => {
                  setUseManualEssentialInput(e.target.checked);
                  if (fundFormError) setFundFormError(null);
                }}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span className="text-xs font-medium text-slate-800">
                Nhập tay mức chi thiết yếu tối thiểu/tháng
              </span>
            </label>

            {useManualEssentialInput && (
              <div className="space-y-1.5">
                <input
                  id="fund-manual-essential"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="100000"
                  value={manualEssentialInput}
                  onChange={(e) => {
                    setManualEssentialInput(e.target.value);
                    if (fundFormError) setFundFormError(null);
                  }}
                  placeholder="Ví dụ: 18000000"
                  aria-label="Mức chi thiết yếu tối thiểu mỗi tháng (VNĐ)"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-bold tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[10_000_000, 15_000_000, 20_000_000, 30_000_000].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setManualEssentialInput(String(val));
                        if (fundFormError) setFundFormError(null);
                      }}
                      className="min-h-[28px] px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 tabular-nums transition-colors"
                    >
                      {val / 1_000_000}tr
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {fundFormError && <p className="text-xs text-rose-600">{fundFormError}</p>}

          <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setFundSheetOpen(false);
                openCreateSheet('expense', EMERGENCY_FUND_CATEGORY);
              }}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors"
            >
              + Trích quỹ ngay
            </button>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setFundSheetOpen(false)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Đóng
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors"
              >
                Lưu & đồng bộ Sheet
              </button>
            </div>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
