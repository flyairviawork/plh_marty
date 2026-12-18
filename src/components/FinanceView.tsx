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
    <div className="space-y-3 sm:space-y-6">
      {/* Month selector + primary Add CTA */}
      <div className="flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-0.5 sm:gap-1 rounded-xl bg-white border border-slate-200 p-0.5 sm:p-1">
          <button
            type="button"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
            aria-label="Tháng trước"
            className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>
          <span className="px-2 sm:px-3 text-xs sm:text-sm font-semibold text-slate-900 whitespace-nowrap tabular-nums">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
            aria-label="Tháng sau"
            className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => openCreateSheet('expense')}
          className="min-h-[36px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Ghi thu chi
        </button>
      </div>

      {/* Compact 2-row mobile / 3-column desktop Summary Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-4">
        <div className="col-span-2 sm:col-span-1 rounded-xl sm:rounded-2xl bg-white border border-slate-200 px-3 py-2.5 sm:p-5 flex items-baseline justify-between sm:block gap-2">
          <p className="text-[11px] sm:text-xs font-medium text-slate-500">
            Số dư {monthLabel.toLowerCase()}
          </p>
          <p
            className={`sm:mt-1.5 font-display text-lg sm:text-2xl font-extrabold tabular-nums truncate ${
              summary.netBalance >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {summary.netBalance > 0 ? '+' : ''}
            {formatVnd(summary.netBalance)}
          </p>
        </div>

        <div className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 px-3 py-2 sm:p-5">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">Thu nhập</p>
            <ArrowDownLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-600 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-0.5 sm:mt-1.5 font-display text-base sm:text-2xl font-extrabold text-emerald-700 tabular-nums truncate">
            +{formatVnd(summary.totalIncome)}
          </p>
        </div>

        <div className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 px-3 py-2 sm:p-5">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">Chi tiêu</p>
            <ArrowUpRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-rose-600 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-0.5 sm:mt-1.5 font-display text-base sm:text-2xl font-extrabold text-rose-700 tabular-nums truncate">
            -{formatVnd(summary.totalExpense)}
          </p>
        </div>
      </div>

      {/* Monthly Budget Indicator (configured in Account tab) */}
      {monthlyBudget > 0 && (() => {
        const usedPercent = Math.round((summary.totalExpense / monthlyBudget) * 100);
        const isOverBudget = summary.totalExpense > monthlyBudget;
        const remaining = monthlyBudget - summary.totalExpense;
        return (
          <div className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 px-3 py-2.5 sm:p-5 space-y-1.5 sm:space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-1.5">
              <div className="text-[11px] sm:text-xs font-semibold text-slate-800">
                Hạn mức {monthLabel.toLowerCase()}
                {isOverBudget && <span className="text-rose-700"> · Vượt ngân sách</span>}
              </div>
              <div className="text-[11px] sm:text-xs text-slate-600 tabular-nums">
                <span className={`font-bold ${isOverBudget ? 'text-rose-700' : 'text-slate-900'}`}>
                  {formatVnd(summary.totalExpense)}
                </span>{' '}
                / {formatVnd(monthlyBudget)} ({usedPercent}%)
              </div>
            </div>
            <div className="h-1.5 sm:h-2 w-full rounded-full bg-slate-100 overflow-hidden">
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
            <p className="text-[11px] sm:text-xs text-slate-500 tabular-nums">
              {isOverBudget
                ? `Đã chi vượt hạn mức ${formatVnd(Math.abs(remaining))}.`
                : `Còn lại ${formatVnd(remaining)} trong hạn mức tháng này.`}
            </p>
          </div>
        );
      })()}

      {/* Main 2-column responsive body on Desktop, stacked on Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-6 items-start">
        {/* Left/Main: Filters + Transactions list */}
        <div className="lg:col-span-8 space-y-2.5 sm:space-y-4">
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
            <div className="grid grid-cols-3 sm:flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 bg-slate-200/70 rounded-lg sm:rounded-xl shrink-0">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'expense', label: 'Chi tiêu' },
                  { id: 'income', label: 'Thu nhập' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTypeFilter(item.id)}
                  className={`min-h-[32px] sm:min-h-[38px] px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-md sm:rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    typeFilter === item.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm theo danh mục, ghi chú..."
                aria-label="Tìm kiếm giao dịch"
                className="w-full min-h-[38px] sm:min-h-[44px] rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 space-y-3 sm:space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="animate-pulse flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-lg sm:rounded-xl bg-slate-200" />
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-32 rounded bg-slate-200" />
                      <div className="h-3 w-20 rounded bg-slate-100" />
                    </div>
                  </div>
                  <div className="h-3.5 w-20 rounded bg-slate-200" />
                </div>
              ))}
            </div>
          ) : groupedByDate.length === 0 ? (
            <div className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 px-5 py-8 sm:py-12 text-center">
              <div className="mx-auto flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl bg-slate-100 text-slate-500">
                <Wallet className="h-5 w-5 sm:h-6 sm:w-6" />
              </div>
              <h3 className="mt-3 sm:mt-4 font-display text-sm sm:text-base font-bold text-slate-900">
                Chưa có giao dịch nào trong {monthLabel.toLowerCase()}
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-slate-500 max-w-sm mx-auto">
                Thêm khoản thu hoặc chi đầu tiên trên điện thoại, hoặc nhập trực tiếp vào tab ThuChi
                trong Google Sheet rồi nhấn Đồng bộ.
              </p>
              <button
                type="button"
                onClick={() => openCreateSheet('expense')}
                className="mt-4 sm:mt-5 min-h-[40px] sm:min-h-[44px] px-4 sm:px-5 py-2 sm:py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-2"
              >
                <Plus className="h-4 w-4" />
                Thêm giao dịch đầu tiên
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 sm:space-y-4">
              {groupedByDate.map(([dateIso, items]) => {
                const dayNet = items.reduce(
                  (acc, t) => acc + (t.type === 'income' ? t.amount : -t.amount),
                  0
                );
                return (
                  <section
                    key={dateIso}
                    className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 overflow-hidden"
                  >
                    <div className="flex items-center justify-between px-3 sm:px-5 py-1.5 sm:py-2.5 bg-slate-50/80 border-b border-slate-100">
                      <h3 className="text-[11px] sm:text-xs font-semibold text-slate-700">
                        {formatDateHeading(dateIso)}
                      </h3>
                      <span className="text-[11px] sm:text-xs font-medium text-slate-500 tabular-nums">
                        {dayNet >= 0 ? '+' : ''}
                        {formatVnd(dayNet)}
                      </span>
                    </div>

                    <ul className="divide-y divide-slate-100">
                      {items.map((tx) => (
                        <li
                          key={tx.id}
                          className="flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-5 py-2 sm:py-3 hover:bg-slate-50/60 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => openEditSheet(tx)}
                            className="flex-1 min-w-0 flex items-center gap-2.5 sm:gap-3 text-left"
                          >
                            <div
                              className={`flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl ${
                                tx.type === 'income'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {tx.type === 'income' ? (
                                <ArrowDownLeft className="h-4 w-4 sm:h-5 sm:w-5" />
                              ) : (
                                <ArrowUpRight className="h-4 w-4 sm:h-5 sm:w-5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-[13px] sm:text-sm font-semibold text-slate-900 truncate leading-snug">
                                {tx.note || tx.category}
                              </p>
                              <p className="text-[11px] sm:text-xs text-slate-500 truncate leading-snug">
                                {tx.category}
                                <span aria-hidden="true"> · </span>
                                {tx.paymentMethod}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                            <span
                              className={`text-[13px] sm:text-sm font-bold tabular-nums whitespace-nowrap ${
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
                              className="hidden sm:flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTransaction(tx)}
                              aria-label={`Xóa giao dịch ${tx.note || tx.category}`}
                              className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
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

        {/* Right column: Category Breakdown */}
        <aside className="lg:col-span-4 rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-5 space-y-2.5 sm:space-y-4">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Cơ cấu chi tiêu tháng {monthNum}
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
              Tỷ trọng theo từng danh mục chi tiêu
            </p>
          </div>

          {summary.expenseCategories.length === 0 ? (
            <p className="text-xs sm:text-sm text-slate-500 py-2 sm:py-4">
              Chưa có khoản chi tiêu nào trong tháng này để thống kê.
            </p>
          ) : (
            <div className="space-y-2.5 sm:space-y-3.5">
              {summary.expenseCategories.map((item) => (
                <div key={item.category} className="space-y-1 sm:space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-[11px] sm:text-xs">
                    <span className="font-medium text-slate-800 truncate">{item.category}</span>
                    <span className="text-slate-600 tabular-nums whitespace-nowrap">
                      {formatVnd(item.amount)} · {item.percentage}%
                    </span>
                  </div>
                  <div className="h-1.5 sm:h-2 w-full rounded-full bg-slate-100 overflow-hidden">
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
