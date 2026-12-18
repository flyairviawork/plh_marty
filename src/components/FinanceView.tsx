import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { Transaction, TransactionType } from '../types';
import {
  computeMonthlyFinanceSummary,
  formatIsoDate,
  formatVnd,
  getMonthKey,
  shiftMonthKey,
} from '../utils/domainMath';
import { DEFAULT_WALLETS, createItemId } from '../utils/sheetsCodec';
import { BottomSheet } from './BottomSheet';

const EXPENSE_CATEGORIES = [
  'Ăn uống',
  'Đi lại',
  'Nhà ở & Điện nước',
  'Mua sắm',
  'Sức khỏe',
  'Học tập',
  'Giải trí',
  'Gia đình',
  'Chi tiêu khác',
];

const INCOME_CATEGORIES = ['Lương', 'Thưởng', 'Kinh doanh', 'Đầu tư', 'Thu nhập khác'];

interface FinanceViewProps {
  transactions: Transaction[];
  isLoading: boolean;
  monthlyBudget?: number;
  wallets?: string[];
  onSaveTransaction: (tx: Omit<Transaction, 'rowIndex'>, existing?: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
}

export function FinanceView({
  transactions,
  isLoading,
  monthlyBudget = 0,
  wallets,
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

  // Bottom sheet form state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [formType, setFormType] = useState<TransactionType>('expense');
  const [formAmount, setFormAmount] = useState('');
  const [formCategory, setFormCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [formDate, setFormDate] = useState(todayIso);
  const [formPayment, setFormPayment] = useState(walletOptions[0]);
  const [formNote, setFormNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const summary = useMemo(
    () => computeMonthlyFinanceSummary(transactions, monthKey),
    [transactions, monthKey]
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

  const openCreateSheet = (initialType: TransactionType = 'expense') => {
    setEditingTx(null);
    setFormType(initialType);
    setFormCategory(initialType === 'expense' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]);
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

  const handleTypeSwitch = (nextType: TransactionType) => {
    setFormType(nextType);
    const list = nextType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
    if (!list.includes(formCategory)) {
      setFormCategory(list[0]);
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
      category: formCategory.trim() || (formType === 'income' ? 'Thu nhập khác' : 'Chi tiêu khác'),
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

  const categoriesForForm = formType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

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

      {/* Compact Monthly Budget Line */}
      {monthlyBudget > 0 && (() => {
        const usedPercent = Math.round((summary.totalExpense / monthlyBudget) * 100);
        const isOverBudget = summary.totalExpense > monthlyBudget;
        const remaining = monthlyBudget - summary.totalExpense;
        return (
          <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 space-y-1">
            <div className="flex flex-wrap items-baseline justify-between gap-1 text-[10px] sm:text-[11px]">
              <span className="font-semibold text-slate-800">
                Hạn mức{isOverBudget ? <span className="text-rose-700"> · Vượt {formatVnd(Math.abs(remaining))}</span> : ` · Còn ${formatVnd(remaining)}`}
              </span>
              <span className="text-slate-600 tabular-nums">
                <strong className={isOverBudget ? 'text-rose-700' : 'text-slate-900'}>
                  {formatVnd(summary.totalExpense)}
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
                      {items.map((tx) => (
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
                                tx.type === 'income'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {tx.type === 'income' ? (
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
                                tx.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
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
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {/* Right column: Ultra-dense Category Breakdown */}
        <aside className="lg:col-span-4 rounded-lg bg-white border border-slate-200 p-2.5 sm:p-3 space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-xs sm:text-sm font-bold text-slate-900">
              Cơ cấu chi tháng {monthNum}
            </h2>
            <span className="text-[10px] text-slate-500">
              {summary.expenseCategories.length} mục
            </span>
          </div>

          {summary.expenseCategories.length === 0 ? (
            <p className="text-[11px] text-slate-500 py-1">Chưa có khoản chi nào.</p>
          ) : (
            <div className="space-y-1.5">
              {summary.expenseCategories.map((item) => (
                <div key={item.category} className="space-y-0.5">
                  <div className="flex items-baseline justify-between gap-2 text-[10.5px] sm:text-[11px]">
                    <span className="font-medium text-slate-800 truncate">{item.category}</span>
                    <span className="text-slate-600 tabular-nums whitespace-nowrap">
                      {formatVnd(item.amount)} · {item.percentage}%
                    </span>
                  </div>
                  <div className="h-1 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-200"
                      style={{ width: `${Math.max(4, Math.min(100, item.percentage))}%` }}
                    />
                  </div>
                </div>
              ))}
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
              {[20000, 50000, 100000, 500000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    const current = Number(formAmount) || 0;
                    setFormAmount(String(current + preset));
                    if (formError) setFormError(null);
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 tabular-nums transition-colors"
                >
                  +{preset / 1000}k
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
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    formCategory === cat
                      ? 'bg-slate-900 text-white border-slate-900'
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
    </div>
  );
}
