import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
} from 'lucide-react';
import type { DebtRecord, DebtRepayment, Transaction, TransactionType } from '../types';
import {
  CATEGORY_HINTS,
  DEFAULT_EXPENSE_CATEGORY,
  DEFAULT_INCOME_CATEGORY,
  EMERGENCY_FUND_CATEGORY,
  ESSENTIAL_EXPENSE_CATEGORIES,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_GROUPS,
  FAMILY_ESSENTIAL_CATEGORIES,
  INCOME_CATEGORIES,
  STUPID_CATEGORY,
  combineStupidNote,
  computeEmergencyFundRunway,
  computeMonthlyFinanceSummary,
  formatIsoDate,
  formatVnd,
  getMonthKey,
  isEmergencyFundCategory,
  isOtherExpenseCategory,
  isStupidCategory,
  parseStupidNote,
  shiftMonthKey,
} from '../utils/domainMath';
import {
  buildExportFilename,
  buildTransactionsCsv,
  buildTransactionsJson,
  buildTransactionsTemplateCsv,
  parseTransactionsCsv,
  type ParsedCsvImportResult,
} from '../utils/financeCsv';
import { DEFAULT_WALLETS, createItemId } from '../utils/sheetsCodec';
import { classifyExpenseBlock, computeYearlyFinanceSummary } from '../utils/yearlyFinance';
import { BottomSheet } from './BottomSheet';
import type { RecordRepaymentPayload } from './DebtLedgerView';
import { NsIcon, getCategoryIconName } from './NsIcon';
import { RunwayHeroBanner } from './RunwayHeroBanner';

const loadDebtLedgerModule = () => import('./DebtLedgerView');
const loadYearlyOverviewModule = () => import('./YearlyFinanceOverview');

const DebtLedgerView = lazy(() =>
  loadDebtLedgerModule().then((m) => ({ default: m.DebtLedgerView }))
);
const YearlyFinanceOverview = lazy(() =>
  loadYearlyOverviewModule().then((m) => ({ default: m.YearlyFinanceOverview }))
);

function FinanceSubViewSkeleton() {
  return (
    <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Đang tải chế độ xem...">
      <div className="h-32 rounded-2xl bg-slate-200/70" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <div className="h-20 rounded-xl bg-slate-200/60" />
        <div className="h-20 rounded-xl bg-slate-200/60" />
        <div className="h-20 rounded-xl bg-slate-200/60" />
        <div className="h-20 rounded-xl bg-slate-200/60" />
      </div>
      <div className="h-52 rounded-2xl bg-slate-200/60" />
    </div>
  );
}

const QUICK_AMOUNT_PRESETS = [
  { value: 20_000, label: '+20k' },
  { value: 50_000, label: '+50k' },
  { value: 100_000, label: '+100k' },
  { value: 500_000, label: '+500k' },
  { value: 1_000_000, label: '+1tr' },
  { value: 5_000_000, label: '+5tr' },
] as const;

const EMERGENCY_LOCAL_STORAGE_PREFIX = 'nhipsong_emergency_fund_v1_';
const INCLUDE_DEBT_STORAGE_PREFIX = 'nhipsong_runway_include_debt_v1_';

function loadIncludeFixedDebtPref(userEmail?: string): boolean {
  try {
    const key = `${INCLUDE_DEBT_STORAGE_PREFIX}${(userEmail || 'default').trim().toLowerCase()}`;
    const raw = window.localStorage.getItem(key);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

function saveIncludeFixedDebtPref(userEmail: string | undefined, value: boolean) {
  try {
    const key = `${INCLUDE_DEBT_STORAGE_PREFIX}${(userEmail || 'default').trim().toLowerCase()}`;
    window.localStorage.setItem(key, value ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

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
  debts?: DebtRecord[];
  debtRepayments?: DebtRepayment[];
  isLoading: boolean;
  isSyncing?: boolean;
  userEmail?: string;
  monthlyBudget?: number;
  wallets?: string[];
  emergencyFundInitialBalance?: number;
  manualEssentialMonthly?: number;
  useManualEssentialMonthly?: boolean;
  onSaveEmergencyFundSettings?: (settings: EmergencyFundSettings) => void;
  onSaveTransaction: (tx: Omit<Transaction, 'rowIndex'>, existing?: Transaction) => void;
  onImportTransactions?: (txs: Array<Omit<Transaction, 'rowIndex'>>) => void;
  onDeleteTransaction: (tx: Transaction) => void;
  onInitAndSyncSheets?: () => void;
  onSaveDebt?: (debt: Omit<DebtRecord, 'rowIndex'>, existing?: DebtRecord) => void;
  onImportDebts?: (debts: Array<Omit<DebtRecord, 'rowIndex'>>) => void;
  onDeleteDebt?: (debt: DebtRecord) => void;
  onRecordRepayment?: (payload: RecordRepaymentPayload) => void;
}

function triggerFileDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function FinanceView({
  transactions,
  debts = [],
  debtRepayments = [],
  isLoading,
  isSyncing = false,
  userEmail,
  monthlyBudget = 0,
  wallets,
  emergencyFundInitialBalance = 0,
  manualEssentialMonthly = 0,
  useManualEssentialMonthly = false,
  onSaveEmergencyFundSettings,
  onSaveTransaction,
  onImportTransactions,
  onDeleteTransaction,
  onInitAndSyncSheets,
  onSaveDebt,
  onImportDebts,
  onDeleteDebt,
  onRecordRepayment,
}: FinanceViewProps) {
  const walletOptions = useMemo(
    () => (wallets && wallets.length > 0 ? wallets : DEFAULT_WALLETS),
    [wallets]
  );
  const todayIso = formatIsoDate(new Date());
  const [viewMode, setViewMode] = useState<'month' | 'year' | 'debt'>('month');
  const [monthKey, setMonthKey] = useState(() => getMonthKey(todayIso));
  const [selectedYear, setSelectedYear] = useState<number>(
    () => Number(todayIso.slice(0, 4)) || new Date().getFullYear()
  );
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [includeEmergencyInChart, setIncludeEmergencyInChart] = useState(false);
  const [includeFixedDebtInSurvival, setIncludeFixedDebtInSurvival] = useState<boolean>(() =>
    loadIncludeFixedDebtPref(userEmail)
  );

  // Local fallback synced with Sheet AccountProfile values
  const [localEmergencyOverride, setLocalEmergencyOverride] = useState<EmergencyFundSettings | null>(
    () => loadLocalEmergencySettings(userEmail)
  );

  useEffect(() => {
    setLocalEmergencyOverride(loadLocalEmergencySettings(userEmail));
    setIncludeFixedDebtInSurvival(loadIncludeFixedDebtPref(userEmail));
  }, [userEmail]);

  const handleToggleIncludeFixedDebt = (next: boolean) => {
    setIncludeFixedDebtInSurvival(next);
    saveIncludeFixedDebtPref(userEmail, next);
  };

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
  const [formStupidLesson, setFormStupidLesson] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Bottom sheet state (Emergency Fund & Runway settings)
  const [fundSheetOpen, setFundSheetOpen] = useState(false);
  const [initialFundInput, setInitialFundInput] = useState('');
  const [useManualEssentialInput, setUseManualEssentialInput] = useState(false);
  const [manualEssentialInput, setManualEssentialInput] = useState('');
  const [fundFormError, setFundFormError] = useState<string | null>(null);

  // Bottom sheet state (Export / Import Transactions)
  const [transferSheetOpen, setTransferSheetOpen] = useState(false);
  const [transferTab, setTransferTab] = useState<'export' | 'import'>('export');
  const [exportScope, setExportScope] = useState<'month' | 'filtered' | 'year' | 'all'>('month');
  const [transferNotice, setTransferNotice] = useState<string | null>(null);
  const [importFilename, setImportFilename] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<ParsedCsvImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
        includeFixedDebtInSurvival,
        targetMonths: 6,
      }),
    [transactions, activeEmergencySettings, includeFixedDebtInSurvival]
  );

  const yearlySummary = useMemo(
    () =>
      viewMode === 'year'
        ? computeYearlyFinanceSummary(transactions, selectedYear, {
            initialBalance: activeEmergencySettings.emergencyFundInitialBalance,
            manualEssentialMonthly: activeEmergencySettings.manualEssentialMonthly,
            useManualEssentialMonthly: activeEmergencySettings.useManualEssentialMonthly,
            includeFixedDebtInSurvival,
            targetMonths: 6,
          })
        : null,
    [viewMode, transactions, selectedYear, activeEmergencySettings, includeFixedDebtInSurvival]
  );

  const monthTransactions = useMemo(
    () => transactions.filter((t) => getMonthKey(t.date) === monthKey),
    [transactions, monthKey]
  );

  const yearTransactions = useMemo(
    () => transactions.filter((t) => t.date.startsWith(`${selectedYear}-`)),
    [transactions, selectedYear]
  );

  const hasActiveFilter =
    typeFilter !== 'all' || categoryFilter !== 'all' || searchQuery.trim().length > 0;

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthTransactions
      .filter((t) => (typeFilter === 'all' ? true : t.type === typeFilter))
      .filter((t) => {
        if (categoryFilter === 'all') return true;
        if (categoryFilter === 'stupid') {
          return t.type === 'expense' && isStupidCategory(t.category);
        }
        if (categoryFilter.startsWith('block:')) {
          const targetBlock = categoryFilter.slice('block:'.length);
          return t.type === 'expense' && classifyExpenseBlock(t.category) === targetBlock;
        }
        return t.category.trim().toLowerCase() === categoryFilter.trim().toLowerCase();
      })
      .filter((t) =>
        q
          ? t.category.toLowerCase().includes(q) ||
            t.note.toLowerCase().includes(q) ||
            t.paymentMethod.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.rowIndex - a.rowIndex);
  }, [monthTransactions, typeFilter, categoryFilter, searchQuery]);

  const exportTransactions = useMemo(() => {
    if (exportScope === 'all') return transactions;
    if (exportScope === 'year') return yearTransactions;
    if (exportScope === 'filtered' && hasActiveFilter) return filteredTransactions;
    return monthTransactions;
  }, [exportScope, transactions, yearTransactions, filteredTransactions, monthTransactions, hasActiveFilter]);

  const exportTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of exportTransactions) {
      if (tx.type === 'income') income += tx.amount;
      else expense += tx.amount;
    }
    return { income, expense, net: income - expense };
  }, [exportTransactions]);

  const openTransferSheet = (tab: 'export' | 'import' = 'export') => {
    setTransferTab(tab);
    setExportScope(viewMode === 'year' ? 'year' : hasActiveFilter ? 'filtered' : 'month');
    setTransferNotice(null);
    setImportError(null);
    setTransferSheetOpen(true);
  };

  const handleDownloadCsv = () => {
    if (exportTransactions.length === 0) {
      setTransferNotice('Không có giao dịch nào trong phạm vi đã chọn để tải xuống.');
      return;
    }
    const effectiveScope =
      exportScope === 'filtered' && !hasActiveFilter ? 'month' : exportScope;
    const filename = buildExportFilename(
      effectiveScope,
      monthKey,
      todayIso,
      'csv',
      selectedYear
    );
    const csv = buildTransactionsCsv(exportTransactions);
    triggerFileDownload(csv, filename, 'text/csv;charset=utf-8;');
    setTransferNotice(`Đã tải xuống ${exportTransactions.length} giao dịch (${filename}).`);
  };

  const handleDownloadJson = () => {
    if (exportTransactions.length === 0) {
      setTransferNotice('Không có giao dịch nào trong phạm vi đã chọn để tải xuống.');
      return;
    }
    const effectiveScope =
      exportScope === 'filtered' && !hasActiveFilter ? 'month' : exportScope;
    const filename = buildExportFilename(
      effectiveScope,
      monthKey,
      todayIso,
      'json',
      selectedYear
    );
    const json = buildTransactionsJson(exportTransactions, {
      scope:
        effectiveScope === 'all'
          ? 'all'
          : effectiveScope === 'year'
          ? `year:${selectedYear}`
          : `${effectiveScope}:${monthKey}`,
    });
    triggerFileDownload(json, filename, 'application/json;charset=utf-8;');
    setTransferNotice(`Đã tải bản sao lưu ${exportTransactions.length} giao dịch (${filename}).`);
  };

  const handleDownloadTemplateCsv = () => {
    const csv = buildTransactionsTemplateCsv(todayIso);
    triggerFileDownload(csv, 'mau-thu-chi.csv', 'text/csv;charset=utf-8;');
    setTransferNotice('Đã tải file mẫu mau-thu-chi.csv.');
  };

  const handleImportFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    setTransferNotice(null);
    try {
      const text = await file.text();
      const parsed = parseTransactionsCsv(text, todayIso, walletOptions[0]);
      setImportFilename(file.name);
      setImportPreview(parsed);
      if (parsed.transactions.length === 0) {
        setImportError(
          'Không tìm thấy dòng thu chi hợp lệ. Hãy kiểm tra file có cột "Số tiền" (hoặc tải file mẫu CSV).'
        );
      }
    } catch {
      setImportError('Không thể đọc file vừa chọn. Vui lòng thử lại với file .csv.');
      setImportPreview(null);
    }
  };

  const handleConfirmImport = () => {
    if (!importPreview || importPreview.transactions.length === 0 || !onImportTransactions) return;
    const toImport = importPreview.transactions;
    setTransferSheetOpen(false);
    setImportPreview(null);
    setImportFilename(null);
    onImportTransactions(toImport);
  };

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
    setFormStupidLesson('');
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
    if (isStupidCategory(tx.category)) {
      const parsed = parseStupidNote(tx.note);
      setFormNote(parsed.note);
      setFormStupidLesson(parsed.lesson);
    } else {
      setFormNote(tx.note);
      setFormStupidLesson('');
    }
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

    const finalCategory =
      formCategory.trim() || (formType === 'income' ? 'Thu nhập khác' : 'Chi khác');
    const finalNote =
      formType === 'expense' && isStupidCategory(finalCategory)
        ? combineStupidNote(formNote, formStupidLesson)
        : formNote.trim();

    const payload: Omit<Transaction, 'rowIndex'> = {
      id: editingTx ? editingTx.id : createItemId('tc'),
      date: formDate,
      type: formType,
      category: finalCategory,
      amount: Math.round(numericAmount),
      note: finalNote,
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
  const isLegacyFormCategory = useMemo(() => {
    if (!formCategory) return false;
    const base: readonly string[] =
      formType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
    return !base.includes(formCategory);
  }, [formType, formCategory]);

  const categoriesForIncomeForm = useMemo(() => {
    const base: string[] = [...INCOME_CATEGORIES];
    if (formType === 'income' && formCategory && !base.includes(formCategory)) {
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

  const isFilteringStupid = categoryFilter === 'stupid';

  const handleToggleStupidFilter = () => {
    if (isFilteringStupid) {
      setCategoryFilter('all');
      setTypeFilter('all');
    } else {
      setTypeFilter('expense');
      setCategoryFilter('stupid');
    }
  };

  return (
    <div className="space-y-1.5 sm:space-y-2.5">
      {/* View Mode Toggle + Period Selector + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <div
            role="tablist"
            aria-label="Chế độ xem thu chi"
            className="inline-flex items-center rounded-md bg-slate-100 border border-slate-200/90 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'month'}
              onClick={() => setViewMode('month')}
              className={`min-h-[24px] sm:min-h-[26px] px-2 sm:px-2.5 rounded text-[10.5px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'month'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Theo tháng
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'year'}
              onMouseEnter={() => void loadYearlyOverviewModule()}
              onFocus={() => void loadYearlyOverviewModule()}
              onClick={() => {
                setSelectedYear(yearNum);
                setViewMode('year');
              }}
              className={`min-h-[24px] sm:min-h-[26px] px-2 sm:px-2.5 rounded text-[10.5px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'year'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tổng quan năm
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'debt'}
              onMouseEnter={() => void loadDebtLedgerModule()}
              onFocus={() => void loadDebtLedgerModule()}
              onClick={() => setViewMode('debt')}
              className={`min-h-[24px] sm:min-h-[26px] px-2 sm:px-2.5 rounded text-[10.5px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'debt'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sổ Vay Nợ
            </button>
          </div>

          {viewMode === 'month' && (
            <div className="flex items-center gap-0.5 rounded-md bg-white border border-slate-200 p-0.5">
              <button
                type="button"
                onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
                aria-label="Tháng trước"
                className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              >
                <NsIcon name="chevron-left" className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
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
                <NsIcon name="chevron-right" className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            </div>
          )}

          {viewMode === 'year' && (
            <div className="flex items-center gap-0.5 rounded-md bg-white border border-slate-200 p-0.5">
              <button
                type="button"
                onClick={() => setSelectedYear((y) => y - 1)}
                aria-label="Năm trước"
                className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              >
                <NsIcon name="chevron-left" className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
              <span className="px-2 sm:px-2.5 text-[11px] sm:text-xs font-bold text-slate-900 whitespace-nowrap tabular-nums">
                Năm {selectedYear}
              </span>
              <button
                type="button"
                onClick={() => setSelectedYear((y) => y + 1)}
                aria-label="Năm sau"
                className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              >
                <NsIcon name="chevron-right" className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            </div>
          )}
        </div>

        {viewMode !== 'debt' && (
          <div className="flex items-center gap-1.5 ml-auto flex-wrap">
            <button
              type="button"
              onClick={() => openTransferSheet('import')}
              aria-label="Tải dữ liệu thu chi lên từ file CSV"
              className="min-h-[28px] sm:min-h-[30px] px-2 sm:px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] sm:text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5 text-blue-700" />
              <span>Tải lên</span>
            </button>

            <button
              type="button"
              onClick={() => openTransferSheet('export')}
              aria-label="Tải xuống dữ liệu thu chi"
              className="min-h-[28px] sm:min-h-[30px] px-2 sm:px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] sm:text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap"
            >
              <NsIcon name="download" className="h-3.5 w-3.5 text-blue-700" />
              <span>Tải về</span>
            </button>

            <button
              type="button"
              onClick={() => openCreateSheet('expense')}
              className="min-h-[28px] sm:min-h-[30px] px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] sm:text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap"
            >
              <NsIcon name="plus" className="h-3.5 w-3.5" />
              Ghi thu chi
            </button>
          </div>
        )}
      </div>

      {viewMode === 'debt' ? (
        <Suspense fallback={<FinanceSubViewSkeleton />}>
          <DebtLedgerView
            debts={debts}
            repayments={debtRepayments}
            wallets={wallets}
            isLoading={isLoading}
            isSyncing={isSyncing}
            onInitAndSyncSheets={() => onInitAndSyncSheets?.()}
            onSaveDebt={(debt, existing) => onSaveDebt?.(debt, existing)}
            onImportDebts={onImportDebts}
            onDeleteDebt={(debt) => onDeleteDebt?.(debt)}
            onRecordRepayment={(payload) => onRecordRepayment?.(payload)}
          />
        </Suspense>
      ) : viewMode === 'year' && yearlySummary ? (
        <Suspense fallback={<FinanceSubViewSkeleton />}>
          <YearlyFinanceOverview
            summary={yearlySummary}
            isLoading={isLoading}
            includeFixedDebtInSurvival={includeFixedDebtInSurvival}
            onToggleIncludeFixedDebt={handleToggleIncludeFixedDebt}
            onSelectMonth={(mk) => {
              setMonthKey(mk);
              setCategoryFilter('all');
              setTypeFilter('all');
              setViewMode('month');
            }}
            onFilterStupidInMonth={(mk) => {
              setMonthKey(mk);
              setTypeFilter('expense');
              setCategoryFilter('stupid');
              setViewMode('month');
            }}
            onEditTransaction={openEditSheet}
            onOpenEmergencySettings={openEmergencyFundSheet}
            onOpenCreateTransaction={() => openCreateSheet('expense')}
          />
        </Suspense>
      ) : (
        <>
          {/* TOP HERO BANNER: Maximum prominence Survival Runway */}
          <RunwayHeroBanner
            runwayMonths={runway.runwayMonths}
            runwayStatus={runway.status}
            progressPercent={runway.progressPercent}
            currentBalance={runway.currentBalance}
            effectiveMonthlyEssential={runway.effectiveMonthlyEssential}
            amountNeededForTarget={runway.amountNeededForTarget}
            targetMonths={runway.targetMonths}
            includeFixedDebtInSurvival={includeFixedDebtInSurvival}
            onToggleIncludeFixedDebt={handleToggleIncludeFixedDebt}
            onOpenSettings={openEmergencyFundSheet}
            contextLabel={
              runway.isUsingManualEssential
                ? 'Đang tính theo mức sinh tồn nhập tay'
                : runway.essentialMonthsCount > 0
                ? `Trung bình ${runway.essentialMonthsCount} tháng có dữ liệu chi sinh tồn`
                : 'Ghi chi tiêu Khối 1 & Khối 2 hoặc nhập tay mức sinh tồn'
            }
          />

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
                <NsIcon name="arrow-up-right" className="h-3 w-3 text-emerald-600" />
              </div>
              <p className="font-display text-xs sm:text-base font-extrabold text-emerald-700 tabular-nums truncate leading-tight mt-0.5">
                +{formatVnd(summary.totalIncome)}
              </p>
            </div>

            <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5 sm:px-3 sm:py-2">
              <div className="flex items-center justify-between gap-0.5">
                <p className="text-[9.5px] sm:text-[10.5px] font-medium text-slate-500 truncate">Chi</p>
                <NsIcon name="arrow-down-left" className="h-3 w-3 text-rose-600" />
              </div>
              <p className="font-display text-xs sm:text-base font-extrabold text-rose-700 tabular-nums truncate leading-tight mt-0.5">
                -{formatVnd(summary.totalExpense)}
              </p>
            </div>
          </div>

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
          <div className="flex flex-wrap items-center gap-1.5">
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
                  onClick={() => {
                    setTypeFilter(item.id);
                    if (item.id === 'income' && (categoryFilter === 'stupid' || categoryFilter.startsWith('block:'))) {
                      setCategoryFilter('all');
                    }
                  }}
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

            <select
              value={categoryFilter}
              onChange={(e) => {
                const val = e.target.value;
                setCategoryFilter(val);
                if (val === 'stupid' || val.startsWith('block:')) {
                  setTypeFilter('expense');
                }
              }}
              aria-label="Lọc theo danh mục hoặc khối chi tiêu"
              className="min-h-[28px] sm:min-h-[30px] max-w-[175px] sm:max-w-[205px] rounded-md border border-slate-200 bg-white px-2 text-[11px] sm:text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600/20"
            >
              <option value="all">Tất cả danh mục</option>
              <option value="stupid">⚠️ STUPID (Chi ngu)</option>
              <optgroup label="Lọc theo 4 khối chi">
                <option value="block:fixed_debt">Khối 1 · Nợ cố định</option>
                <option value="block:family_essential">Khối 2 · Thiết yếu gia đình</option>
                <option value="block:flexible_growth">Khối 3 · Linh hoạt &amp; Phát triển</option>
                <option value="block:warning_other">Khối 4 · Cảnh báo &amp; Khác</option>
              </optgroup>
              <optgroup label="Danh mục Chi tiêu">
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Danh mục Thu nhập">
                {INCOME_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </optgroup>
            </select>

            <div className="relative flex-1 min-w-[140px]">
              <NsIcon
                name="search"
                className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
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

          {categoryFilter !== 'all' && (
            <div className="flex items-center justify-between gap-2 rounded-md bg-orange-50/80 border border-orange-200 px-2.5 py-1 text-[11px]">
              <span className="font-semibold text-orange-950 truncate">
                Đang lọc:{' '}
                {categoryFilter === 'stupid'
                  ? '⚠️ STUPID (Chi ngu)'
                  : categoryFilter === 'block:fixed_debt'
                  ? 'Khối 1 · Nợ cố định'
                  : categoryFilter === 'block:family_essential'
                  ? 'Khối 2 · Thiết yếu gia đình'
                  : categoryFilter === 'block:flexible_growth'
                  ? 'Khối 3 · Linh hoạt & Phát triển'
                  : categoryFilter === 'block:warning_other'
                  ? 'Khối 4 · Cảnh báo & Khác'
                  : categoryFilter}{' '}
                ({filteredTransactions.length} giao dịch)
              </span>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('all');
                  setTypeFilter('all');
                }}
                className="text-[11px] font-bold text-orange-800 hover:text-orange-950 underline underline-offset-2 whitespace-nowrap"
              >
                Bỏ lọc
              </button>
            </div>
          )}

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
                <NsIcon name="wallet" className="h-4 w-4" />
              </div>
              <h3 className="mt-2 font-display text-xs sm:text-sm font-bold text-slate-900">
                {hasActiveFilter
                  ? 'Không tìm thấy giao dịch phù hợp bộ lọc'
                  : `Chưa có giao dịch trong ${monthLabel.toLowerCase()}`}
              </h3>
              <div className="mt-3 flex items-center justify-center gap-2">
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setTypeFilter('all');
                      setCategoryFilter('all');
                      setSearchQuery('');
                    }}
                    className="min-h-[32px] px-3 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
                  >
                    Xóa bộ lọc
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openCreateSheet('expense')}
                  className="min-h-[32px] px-3 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1"
                >
                  <NsIcon name="plus" className="h-3.5 w-3.5" />
                  Thêm giao dịch
                </button>
              </div>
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
                        const isStupidTx = tx.type === 'expense' && isStupidCategory(tx.category);
                        const parsedStupid = isStupidTx ? parseStupidNote(tx.note) : null;
                        return (
                          <li
                            key={tx.id}
                            className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 transition-colors ${
                              isStupidTx
                                ? 'bg-orange-50/35 hover:bg-orange-50/70'
                                : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => openEditSheet(tx)}
                              className="flex-1 min-w-0 flex items-center gap-2 text-left"
                            >
                              <div
                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                                  isStupidTx
                                    ? 'bg-orange-100 text-orange-700'
                                    : isEmergencyTx
                                    ? 'bg-blue-50 text-blue-700'
                                    : tx.type === 'income'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                <NsIcon name={getCategoryIconName(tx.category)} className="h-3.5 w-3.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <p className="text-[12px] sm:text-[12.5px] font-semibold text-slate-900 truncate leading-tight">
                                    {(parsedStupid ? parsedStupid.note : tx.note) || tx.category}
                                  </p>
                                  {isStupidTx && (
                                    <span className="px-1.5 py-0.5 rounded bg-orange-100 border border-orange-300 text-orange-800 text-[9.5px] font-bold whitespace-nowrap shrink-0">
                                      ⚠️ STUPID
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-500 truncate leading-tight mt-0.5">
                                  {tx.category} · {tx.paymentMethod}
                                </p>
                                {parsedStupid?.lesson && (
                                  <p className="text-[10px] text-orange-800 truncate leading-tight mt-0.5">
                                    <strong>Bài học:</strong> {parsedStupid.lesson}
                                  </p>
                                )}
                              </div>
                            </button>

                            <div className="flex items-center gap-0.5 shrink-0">
                              <span
                                className={`text-[12px] sm:text-[12.5px] font-bold tabular-nums whitespace-nowrap ${
                                  isStupidTx
                                    ? 'text-orange-700'
                                    : isEmergencyTx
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
                                <NsIcon name="pencil" className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteTransaction(tx)}
                                aria-label={`Xóa giao dịch ${tx.note || tx.category}`}
                                className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                              >
                                <NsIcon name="trash-2" className="h-3.5 w-3.5" />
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

        {/* Right column: Ultra-dense Living Expense Breakdown + STUPID Damage Card */}
        <aside className="lg:col-span-4 rounded-lg bg-white border border-slate-200 p-2.5 sm:p-3 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <NsIcon name="chart-pie" className="h-4 w-4 text-blue-700" />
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
            </div>
            <span className="text-[10px] text-slate-500 shrink-0">
              {chartCategories.length} mục
            </span>
          </div>

          {/* Dedicated STUPID (Chi ngu) Monthly Damage Row */}
          <div className="rounded-lg bg-orange-50/90 border border-orange-200 px-2.5 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold text-orange-950 leading-snug">
                ⚠️ Thiệt hại STUPID:{' '}
                <span className="text-rose-700 tabular-nums">{formatVnd(summary.stupidTotal)}</span>{' '}
                <span className="text-orange-800 font-semibold tabular-nums">
                  ({summary.stupidPctOfLivingExpense.toFixed(1)}%)
                </span>
              </p>
              <p className="text-[10px] text-orange-800 mt-0.5">
                {summary.stupidCount > 0
                  ? `${summary.stupidCount} khoản chi ngu trong tháng ${monthNum}`
                  : `Chưa có chi ngu trong tháng ${monthNum}`}
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleStupidFilter}
              className={`min-h-[26px] px-2 py-0.5 rounded-md text-[10.5px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                isFilteringStupid
                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                  : 'bg-orange-600 text-white hover:bg-orange-700'
              }`}
            >
              {isFilteringStupid ? 'Bỏ lọc' : 'Lọc chi ngu'}
            </button>
          </div>

          {chartCategories.length === 0 ? (
            <p className="text-[11px] text-slate-500 py-1">Chưa có khoản chi sinh hoạt nào.</p>
          ) : (
            <div className="space-y-1.5">
              {chartCategories.map((item) => {
                const isReserve = isEmergencyFundCategory(item.category);
                const isStupid = isStupidCategory(item.category);
                const isOtherWarn = isOtherExpenseCategory(item.category) && item.percentage > 10;
                return (
                  <div key={item.category} className="space-y-0.5">
                    <div className="flex items-center justify-between gap-1.5 text-[10.5px] sm:text-[11px]">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-800 min-w-0">
                        <NsIcon
                          name={getCategoryIconName(item.category)}
                          className={`h-3 w-3 ${
                            isStupid
                              ? 'text-orange-600'
                              : isReserve
                              ? 'text-blue-700'
                              : 'text-slate-500'
                          }`}
                        />
                        <span className={`truncate ${isStupid ? 'font-bold text-orange-950' : ''}`}>
                          {item.category}
                        </span>
                        {isStupid && (
                          <span className="px-1 py-0.2 rounded bg-orange-100 text-orange-800 text-[9px] font-bold shrink-0">
                            ⚠️
                          </span>
                        )}
                        {isOtherWarn && (
                          <span className="px-1 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[9px] font-bold whitespace-nowrap shrink-0">
                            ⚠️ &gt;10%
                          </span>
                        )}
                      </span>
                      <span className="text-slate-600 tabular-nums whitespace-nowrap shrink-0">
                        {formatVnd(item.amount)} · {item.percentage}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          isReserve
                            ? 'bg-emerald-600'
                            : isStupid
                            ? 'bg-orange-600'
                            : isOtherWarn
                            ? 'bg-amber-500'
                            : 'bg-blue-600'
                        }`}
                        style={{ width: `${Math.max(4, Math.min(100, item.percentage))}%` }}
                      />
                    </div>
                    {isOtherWarn && (
                      <p className="text-[9.5px] font-medium text-amber-800">
                        Mục Chi khác vượt 10% tổng chi — hãy phân loại lại vào đúng nhóm.
                      </p>
                    )}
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
                  <NsIcon name="shield-check" className="h-3.5 w-3.5 text-blue-700" />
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
        </>
      )}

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
              step="1"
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

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">Danh mục</label>

            {formType === 'expense' ? (
              <div className="space-y-2.5">
                {EXPENSE_CATEGORY_GROUPS.map((group) => (
                  <div key={group.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-bold text-slate-600 uppercase tracking-wide">
                        {group.label}
                      </span>
                      <span className="text-[10px] text-slate-400">{group.badgeText}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {group.categories.map((cat) => {
                        const isSelected = formCategory === cat;
                        const isStupid = cat === STUPID_CATEGORY;
                        const isReserve = isEmergencyFundCategory(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setFormCategory(cat)}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                              isStupid
                                ? isSelected
                                  ? 'bg-orange-600 text-white border-orange-700 shadow-xs'
                                  : 'bg-orange-50 text-orange-900 border-orange-300 hover:bg-orange-100'
                                : isSelected
                                ? 'bg-slate-900 text-white border-slate-900'
                                : isReserve
                                ? 'bg-blue-50/70 text-blue-900 border-blue-200 hover:bg-blue-50'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {isStupid ? (
                              <span aria-hidden="true">⚠️</span>
                            ) : (
                              <NsIcon
                                name={getCategoryIconName(cat)}
                                className={`h-3.5 w-3.5 ${
                                  isSelected
                                    ? 'text-white'
                                    : isReserve
                                    ? 'text-blue-700'
                                    : 'text-slate-500'
                                }`}
                              />
                            )}
                            <span>{cat}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {isLegacyFormCategory && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setFormCategory(formCategory)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold border bg-slate-900 text-white border-slate-900"
                    >
                      {formCategory} (danh mục cũ)
                    </button>
                  </div>
                )}

                {CATEGORY_HINTS[formCategory] && (
                  <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5">
                    <strong className="text-slate-700">{formCategory}:</strong>{' '}
                    {CATEGORY_HINTS[formCategory]}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {categoriesForIncomeForm.map((cat) => {
                  const isSelected = formCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFormCategory(cat)}
                      className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <NsIcon
                        name={getCategoryIconName(cat)}
                        className={`h-3.5 w-3.5 ${isSelected ? 'text-white' : 'text-emerald-700'}`}
                      />
                      <span>{cat}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Dedicated STUPID (Chi ngu) Reflection Prompt */}
          {formType === 'expense' && isStupidCategory(formCategory) && (
            <div className="rounded-xl bg-orange-50 border border-orange-300 p-3 space-y-1.5">
              <label
                htmlFor="tx-stupid-lesson"
                className="block text-xs font-bold text-orange-950"
              >
                ⚠️ Lý do / Bài học rút ra để lần sau không lặp lại
              </label>
              <input
                id="tx-stupid-lesson"
                type="text"
                value={formStupidLesson}
                onChange={(e) => setFormStupidLesson(e.target.value)}
                placeholder="Ví dụ: Mua bốc đồng lúc khuya → Lần sau chờ 24h mới chốt đơn"
                className="w-full min-h-[40px] rounded-lg border border-orange-300 bg-white px-3 text-xs sm:text-sm text-slate-900 placeholder:text-orange-400 focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
              />
            </div>
          )}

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
              placeholder={
                formType === 'expense' && isStupidCategory(formCategory)
                  ? 'Ví dụ: Phạt vi phạm giao thông, mua đồ không dùng tới...'
                  : 'Ví dụ: Đi chợ cuối tuần, cà phê với khách hàng...'
              }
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
              step="1"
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
                Tính từ {runway.essentialMonthsCount} tháng có dữ liệu trên{' '}
                {includeFixedDebtInSurvival
                  ? `Khối 1 + Khối 2 (${ESSENTIAL_EXPENSE_CATEGORIES.join(', ')})`
                  : `Khối 2 (${FAMILY_ESSENTIAL_CATEGORIES.join(', ')})`}
                .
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
                  step="1"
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
      {/* Export / Import Transactions Bottom Sheet */}
      <BottomSheet
        open={transferSheetOpen}
        title="Tải xuống & Nhập khoản thu chi"
        subtitle="Xuất file Excel/CSV chuẩn tiếng Việt hoặc nhập hàng loạt vào Google Sheets"
        onClose={() => setTransferSheetOpen(false)}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setTransferTab('export');
                setTransferNotice(null);
              }}
              className={`min-h-[38px] rounded-lg text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                transferTab === 'export'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <NsIcon name="download" className="h-3.5 w-3.5" />
              Tải xuống
            </button>
            <button
              type="button"
              onClick={() => {
                setTransferTab('import');
                setTransferNotice(null);
              }}
              className={`min-h-[38px] rounded-lg text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                transferTab === 'import'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              Tải lên CSV
            </button>
          </div>

          {transferTab === 'export' ? (
            <div className="space-y-3.5">
              <div>
                <p className="text-xs font-semibold text-slate-800 mb-1.5">Chọn phạm vi dữ liệu</p>
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExportScope('month')}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition-colors flex items-center justify-between gap-2 ${
                      exportScope === 'month' || (exportScope === 'filtered' && !hasActiveFilter)
                        ? 'border-blue-600 bg-blue-50/70 text-blue-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>Tháng đang xem ({monthLabel})</span>
                    <span className="tabular-nums text-[11px] opacity-80">
                      {monthTransactions.length} khoản
                    </span>
                  </button>

                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={() => setExportScope('filtered')}
                      className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition-colors flex items-center justify-between gap-2 ${
                        exportScope === 'filtered'
                          ? 'border-blue-600 bg-blue-50/70 text-blue-950 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>Theo bộ lọc / tìm kiếm hiện tại</span>
                      <span className="tabular-nums text-[11px] opacity-80">
                        {filteredTransactions.length} khoản
                      </span>
                    </button>
                  )}

                    <button
                      type="button"
                      onClick={() => setExportScope('year')}
                      className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition-colors flex items-center justify-between gap-2 ${
                        exportScope === 'year'
                          ? 'border-blue-600 bg-blue-50/70 text-blue-950 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>Cả năm {selectedYear} (12 tháng)</span>
                      <span className="tabular-nums text-[11px] opacity-80">
                        {yearTransactions.length} khoản
                      </span>
                    </button>

                  <button
                    type="button"
                    onClick={() => setExportScope('all')}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition-colors flex items-center justify-between gap-2 ${
                      exportScope === 'all'
                        ? 'border-blue-600 bg-blue-50/70 text-blue-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>Tất cả các tháng (toàn bộ lịch sử)</span>
                    <span className="tabular-nums text-[11px] opacity-80">
                      {transactions.length} khoản
                    </span>
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-[10px] text-slate-500">Tổng thu</p>
                  <p className="text-xs font-bold text-emerald-700 tabular-nums mt-0.5 truncate">
                    +{formatVnd(exportTotals.income)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">Tổng chi</p>
                  <p className="text-xs font-bold text-rose-700 tabular-nums mt-0.5 truncate">
                    -{formatVnd(exportTotals.expense)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">Số dư</p>
                  <p className="text-xs font-bold text-slate-900 tabular-nums mt-0.5 truncate">
                    {exportTotals.net >= 0 ? '+' : ''}
                    {formatVnd(exportTotals.net)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  disabled={exportTransactions.length === 0}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <NsIcon name="file-spreadsheet" className="h-4 w-4" />
                  Tải Excel / CSV (.csv)
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  disabled={exportTransactions.length === 0}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <NsIcon name="download" className="h-4 w-4 text-slate-600" />
                  Sao lưu JSON (.json)
                </button>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                File CSV dùng mã hóa UTF-8 BOM, mở trực tiếp trên Microsoft Excel và Google Sheets
                không bị lỗi font tiếng Việt.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2 text-xs text-slate-600">
                <p className="leading-relaxed">
                  Chọn file <strong className="text-slate-900">.csv</strong> (file đã xuất từ ứng
                  dụng hoặc file Excel có cột: <em>Ngày, Loại, Danh mục, Số tiền, Ghi chú, Phương
                  thức</em>) để nhập hàng loạt vào tab <code>ThuChi</code>.
                </p>
                <button
                  type="button"
                  onClick={handleDownloadTemplateCsv}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-blue-700 inline-flex items-center gap-1 transition-colors"
                >
                  <NsIcon name="download" className="h-3 w-3" />
                  Tải file mẫu CSV
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => void handleImportFileSelected(e)}
                className="sr-only"
                aria-label="Chọn file CSV thu chi để tải lên"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[76px] rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white hover:bg-blue-50/40 px-4 py-3 flex flex-col items-center justify-center gap-1 text-center transition-colors"
              >
                <Upload className="h-5 w-5 text-blue-700" />
                <span className="text-xs sm:text-sm font-semibold text-slate-900">
                  {importFilename ? `Đã chọn: ${importFilename}` : 'Chọn file CSV từ máy'}
                </span>
                <span className="text-[11px] text-slate-500">
                  Hỗ trợ dấu phẩy (,) hoặc chấm phẩy (;) từ Excel
                </span>
              </button>

              {importError && <p className="text-xs text-rose-600">{importError}</p>}

              {importPreview && importPreview.transactions.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-900">
                      Hợp lệ: {importPreview.transactions.length} giao dịch
                    </span>
                    {importPreview.skippedCount > 0 && (
                      <span className="text-[11px] text-amber-700">
                        Bỏ qua {importPreview.skippedCount} dòng rỗng/lỗi
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 tabular-nums">
                    Thu:{' '}
                    <strong className="text-emerald-700">
                      +{formatVnd(importPreview.totalIncome)}
                    </strong>{' '}
                    · Chi:{' '}
                    <strong className="text-rose-700">
                      -{formatVnd(importPreview.totalExpense)}
                    </strong>
                  </p>
                  <ul className="divide-y divide-slate-100 border-t border-slate-100 pt-1.5 max-h-36 overflow-y-auto">
                    {importPreview.transactions.slice(0, 5).map((item) => (
                      <li
                        key={item.id}
                        className="py-1 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="truncate text-slate-700">
                          {item.date} · {item.category}
                          {item.note ? ` (${item.note})` : ''}
                        </span>
                        <span
                          className={`font-semibold tabular-nums whitespace-nowrap ${
                            item.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {item.type === 'income' ? '+' : '-'}
                          {formatVnd(item.amount)}
                        </span>
                      </li>
                    ))}
                    {importPreview.transactions.length > 5 && (
                      <li className="pt-1 text-[10.5px] text-slate-500 text-center">
                        … và {importPreview.transactions.length - 5} giao dịch khác
                      </li>
                    )}
                  </ul>
                  <button
                    type="button"
                    onClick={handleConfirmImport}
                    disabled={!onImportTransactions}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50"
                  >
                    Nhập {importPreview.transactions.length} giao dịch vào Sheet
                  </button>
                </div>
              )}
            </div>
          )}

          {transferNotice && (
            <p
              role="status"
              className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-800"
            >
              {transferNotice}
            </p>
          )}
        </div>
      </BottomSheet>
    </div>
  );
}
