import { useMemo, useState } from 'react';
import { CheckCircle2, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import type { GoalStatus, PersonalGoal } from '../types';
import { computeGoalProgress, formatIsoDate } from '../utils/domainMath';
import { createItemId } from '../utils/sheetsCodec';
import { BottomSheet } from './BottomSheet';

const GOAL_CATEGORIES = ['Tài chính', 'Công việc', 'Sức khỏe', 'Học tập', 'Gia đình', 'Cá nhân'];

interface GoalsViewProps {
  goals: PersonalGoal[];
  isLoading: boolean;
  onSaveGoal: (goal: Omit<PersonalGoal, 'rowIndex'>, existing?: PersonalGoal) => void;
  onQuickIncrementGoal: (goal: PersonalGoal, delta: number) => void;
  onDeleteGoal: (goal: PersonalGoal) => void;
}

export function GoalsView({
  goals,
  isLoading,
  onSaveGoal,
  onQuickIncrementGoal,
  onDeleteGoal,
}: GoalsViewProps) {
  const todayIso = formatIsoDate(new Date());
  const [statusFilter, setStatusFilter] = useState<'all' | GoalStatus>('all');

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<PersonalGoal | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState(GOAL_CATEGORIES[0]);
  const [formCurrent, setFormCurrent] = useState('0');
  const [formTarget, setFormTarget] = useState('100');
  const [formUnit, setFormUnit] = useState('lần');
  const [formDeadline, setFormDeadline] = useState('');
  const [formStatus, setFormStatus] = useState<GoalStatus>('active');
  const [formNote, setFormNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const stats = useMemo(() => {
    const total = goals.length;
    const completed = goals.filter((g) => computeGoalProgress(g, todayIso).isCompleted).length;
    const active = goals.filter(
      (g) => g.status === 'active' && !computeGoalProgress(g, todayIso).isCompleted
    ).length;
    const avgPct =
      total > 0
        ? Math.round(
            goals.reduce((acc, g) => acc + computeGoalProgress(g, todayIso).percentage, 0) / total
          )
        : 0;
    return { total, completed, active, avgPct };
  }, [goals, todayIso]);

  const filteredGoals = useMemo(() => {
    return goals.filter((g) => {
      if (statusFilter === 'all') return true;
      const metrics = computeGoalProgress(g, todayIso);
      if (statusFilter === 'completed') return metrics.isCompleted;
      if (statusFilter === 'paused') return g.status === 'paused';
      return !metrics.isCompleted && g.status === 'active';
    });
  }, [goals, statusFilter, todayIso]);

  const openCreateSheet = () => {
    setEditingGoal(null);
    setFormTitle('');
    setFormCategory(GOAL_CATEGORIES[0]);
    setFormCurrent('0');
    setFormTarget('10');
    setFormUnit('buổi');
    setFormDeadline('');
    setFormStatus('active');
    setFormNote('');
    setFormError(null);
    setSheetOpen(true);
  };

  const openEditSheet = (goal: PersonalGoal) => {
    setEditingGoal(goal);
    setFormTitle(goal.title);
    setFormCategory(goal.category);
    setFormCurrent(String(goal.currentValue));
    setFormTarget(String(goal.targetValue));
    setFormUnit(goal.unit);
    setFormDeadline(goal.deadline);
    setFormStatus(goal.status);
    setFormNote(goal.note);
    setFormError(null);
    setSheetOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      setFormError('Vui lòng nhập tên mục tiêu.');
      return;
    }
    const currentNum = Math.max(0, Number(formCurrent) || 0);
    const targetNum = Number(formTarget);
    if (!Number.isFinite(targetNum) || targetNum <= 0) {
      setFormError('Giá trị mục tiêu phải lớn hơn 0.');
      return;
    }

    const derivedStatus: GoalStatus =
      currentNum >= targetNum && formStatus === 'active' ? 'completed' : formStatus;

    const payload: Omit<PersonalGoal, 'rowIndex'> = {
      id: editingGoal ? editingGoal.id : createItemId('mt'),
      title: formTitle.trim(),
      category: formCategory,
      currentValue: currentNum,
      targetValue: targetNum,
      unit: formUnit.trim() || 'lần',
      deadline: formDeadline,
      status: derivedStatus,
      note: formNote.trim(),
      updatedAt: new Date().toISOString(),
    };

    setSheetOpen(false);
    onSaveGoal(payload, editingGoal ?? undefined);
  };

  return (
    <div className="space-y-3 sm:space-y-6">
      {/* Compact 4-column Summary Strip */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-3">
        <div className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 px-2 py-2 sm:p-4 text-center sm:text-left">
          <p className="text-[10px] sm:text-xs font-medium text-slate-500 truncate">Tổng</p>
          <p className="mt-0.5 sm:mt-1 font-display text-lg sm:text-2xl font-extrabold text-slate-900 tabular-nums leading-tight">
            {stats.total}
          </p>
        </div>
        <div className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 px-2 py-2 sm:p-4 text-center sm:text-left">
          <p className="text-[10px] sm:text-xs font-medium text-slate-500 truncate">Đang làm</p>
          <p className="mt-0.5 sm:mt-1 font-display text-lg sm:text-2xl font-extrabold text-blue-700 tabular-nums leading-tight">
            {stats.active}
          </p>
        </div>
        <div className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 px-2 py-2 sm:p-4 text-center sm:text-left">
          <p className="text-[10px] sm:text-xs font-medium text-slate-500 truncate">Hoàn thành</p>
          <p className="mt-0.5 sm:mt-1 font-display text-lg sm:text-2xl font-extrabold text-emerald-700 tabular-nums leading-tight">
            {stats.completed}
          </p>
        </div>
        <div className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 px-2 py-2 sm:p-4 text-center sm:text-left">
          <p className="text-[10px] sm:text-xs font-medium text-slate-500 truncate">Tiến độ</p>
          <p className="mt-0.5 sm:mt-1 font-display text-lg sm:text-2xl font-extrabold text-slate-900 tabular-nums leading-tight">
            {stats.avgPct}%
          </p>
        </div>
      </div>

      {/* Filter Bar + CTA */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 bg-slate-200/70 rounded-lg sm:rounded-xl overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'active', label: 'Đang làm' },
              { id: 'completed', label: 'Hoàn thành' },
              { id: 'paused', label: 'Tạm dừng' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`min-h-[32px] sm:min-h-[38px] px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-md sm:rounded-lg text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                statusFilter === f.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={openCreateSheet}
          className="min-h-[36px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Thêm mục tiêu
        </button>
      </div>

      {/* Goals Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-36 sm:h-44 rounded-xl sm:rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filteredGoals.length === 0 ? (
        <div className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 px-5 py-8 sm:py-12 text-center">
          <div className="mx-auto flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl bg-slate-100 text-slate-500">
            <Target className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <h3 className="mt-3 sm:mt-4 font-display text-sm sm:text-base font-bold text-slate-900">
            Chưa có mục tiêu cá nhân nào
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 max-w-sm mx-auto">
            Đặt mục tiêu tiết kiệm, đọc sách, rèn luyện sức khỏe hoặc học kỹ năng mới để theo dõi
            tiến độ mỗi ngày trên Google Sheet.
          </p>
          <button
            type="button"
            onClick={openCreateSheet}
            className="mt-4 sm:mt-5 min-h-[40px] sm:min-h-[44px] px-4 sm:px-5 py-2 sm:py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
          >
            <Plus className="h-4 w-4" />
            Tạo mục tiêu đầu tiên
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-4">
          {filteredGoals.map((goal) => {
            const progress = computeGoalProgress(goal, todayIso);
            const radius = 24;
            const circumference = 2 * Math.PI * radius;
            const dashOffset = circumference - (progress.percentage / 100) * circumference;

            const deadlineText = !goal.deadline
              ? 'Không giới hạn ngày'
              : progress.isCompleted
              ? `Hạn ${goal.deadline.split('-').reverse().join('/')}`
              : progress.isOverdue
              ? `Quá hạn ${Math.abs(progress.daysLeft ?? 0)} ngày`
              : progress.daysLeft === 0
              ? 'Hạn chót hôm nay'
              : `Còn ${progress.daysLeft} ngày`;

            return (
              <article
                key={goal.id}
                className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 leading-snug">
                      {goal.title}
                    </h3>
                    <p className="mt-0.5 sm:mt-1 text-[11px] sm:text-xs text-slate-500">
                      <span>{goal.category}</span>
                      <span aria-hidden="true"> · </span>
                      <span className={progress.isOverdue ? 'text-rose-700 font-semibold' : ''}>
                        {deadlineText}
                      </span>
                      {progress.isCompleted && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-emerald-700 font-semibold">Đã đạt mục tiêu</span>
                        </>
                      )}
                    </p>
                    {goal.note && (
                      <p className="mt-1 sm:mt-2 text-[11px] sm:text-xs text-slate-600 leading-relaxed line-clamp-2">
                        {goal.note}
                      </p>
                    )}
                  </div>

                  {/* SVG Progress Ring */}
                  <div className="relative h-11 w-11 sm:h-14 sm:w-14 shrink-0 flex items-center justify-center">
                    <svg className="h-11 w-11 sm:h-14 sm:w-14 -rotate-90" viewBox="0 0 56 56" aria-hidden="true">
                      <circle
                        cx="28"
                        cy="28"
                        r={radius}
                        strokeWidth="5"
                        className="fill-none stroke-slate-100"
                      />
                      <circle
                        cx="28"
                        cy="28"
                        r={radius}
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                        className={`fill-none transition-all duration-300 ${
                          progress.isCompleted ? 'stroke-emerald-600' : 'stroke-blue-700'
                        }`}
                      />
                    </svg>
                    <span className="absolute text-[10px] sm:text-xs font-bold tabular-nums text-slate-900">
                      {progress.percentage}%
                    </span>
                  </div>
                </div>

                {/* Progress Bar & Tabular Readout */}
                <div className="space-y-1.5 sm:space-y-2">
                  <div className="flex items-baseline justify-between text-[11px] sm:text-xs">
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {new Intl.NumberFormat('vi-VN').format(goal.currentValue)} /{' '}
                      {new Intl.NumberFormat('vi-VN').format(goal.targetValue)} {goal.unit}
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      {progress.isCompleted
                        ? 'Hoàn tất'
                        : `Còn ${new Intl.NumberFormat('vi-VN').format(progress.remaining)} ${goal.unit}`}
                    </span>
                  </div>
                  <div className="h-1.5 sm:h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        progress.isCompleted ? 'bg-emerald-600' : 'bg-blue-700'
                      }`}
                      style={{ width: `${progress.percentage}%` }}
                    />
                  </div>
                </div>

                {/* Quick Update & Action Controls */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {!progress.isCompleted ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onQuickIncrementGoal(goal, 1)}
                          className="min-h-[34px] sm:min-h-[40px] px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-blue-50 hover:bg-blue-100 text-[11px] sm:text-xs font-semibold text-blue-800 transition-colors tabular-nums"
                        >
                          +1 {goal.unit}
                        </button>
                        {goal.targetValue >= 10 && (
                          <button
                            type="button"
                            onClick={() =>
                              onQuickIncrementGoal(
                                goal,
                                goal.targetValue >= 100 ? Math.round(goal.targetValue * 0.1) : 5
                              )
                            }
                            className="min-h-[34px] sm:min-h-[40px] px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-100 hover:bg-slate-200 text-[11px] sm:text-xs font-semibold text-slate-800 transition-colors tabular-nums"
                          >
                            +{goal.targetValue >= 100 ? Math.round(goal.targetValue * 0.1) : 5}
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" />
                        Đã hoàn thành
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 sm:gap-1">
                    <button
                      type="button"
                      onClick={() => openEditSheet(goal)}
                      aria-label={`Sửa mục tiêu ${goal.title}`}
                      className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-lg sm:rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteGoal(goal)}
                      aria-label={`Xóa mục tiêu ${goal.title}`}
                      className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-lg sm:rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Goal Bottom Sheet */}
      <BottomSheet
        open={sheetOpen}
        title={editingGoal ? 'Chỉnh sửa mục tiêu' : 'Thêm mục tiêu cá nhân'}
        subtitle="Đồng bộ trực tiếp vào tab MucTieu trên Google Sheets"
        onClose={() => setSheetOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="goal-title" className="block text-xs font-medium text-slate-700 mb-1.5">
              Tên mục tiêu
            </label>
            <input
              id="goal-title"
              type="text"
              required
              value={formTitle}
              onChange={(e) => {
                setFormTitle(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="Ví dụ: Tiết kiệm quỹ dự phòng, Đọc 24 cuốn sách..."
              className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="goal-category"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Lĩnh vực
              </label>
              <select
                id="goal-category"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                {GOAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="goal-deadline"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Hạn chót (tùy chọn)
              </label>
              <input
                id="goal-deadline"
                type="date"
                value={formDeadline}
                onChange={(e) => setFormDeadline(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label
                htmlFor="goal-current"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Hiện tại
              </label>
              <input
                id="goal-current"
                type="number"
                min="0"
                step="any"
                value={formCurrent}
                onChange={(e) => setFormCurrent(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div>
              <label
                htmlFor="goal-target"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Đích đến
              </label>
              <input
                id="goal-target"
                type="number"
                min="1"
                step="any"
                required
                value={formTarget}
                onChange={(e) => setFormTarget(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div>
              <label
                htmlFor="goal-unit"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Đơn vị
              </label>
              <input
                id="goal-unit"
                type="text"
                value={formUnit}
                onChange={(e) => setFormUnit(e.target.value)}
                placeholder="triệu, km..."
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="goal-status"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Trạng thái
            </label>
            <select
              id="goal-status"
              value={formStatus}
              onChange={(e) => setFormStatus(e.target.value as GoalStatus)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <option value="active">Đang thực hiện</option>
              <option value="completed">Đã hoàn thành</option>
              <option value="paused">Tạm dừng</option>
            </select>
          </div>

          <div>
            <label htmlFor="goal-note" className="block text-xs font-medium text-slate-700 mb-1.5">
              Kế hoạch / Ghi chú
            </label>
            <textarea
              id="goal-note"
              rows={2}
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              placeholder="Các bước thực hiện cụ thể..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {formError && <p className="text-xs text-rose-600">{formError}</p>}

          <div className="pt-2 flex items-center justify-between gap-3">
            {editingGoal ? (
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(false);
                  onDeleteGoal(editingGoal);
                }}
                className="min-h-[46px] px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-sm font-semibold text-rose-700 hover:bg-rose-100"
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
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
              >
                {editingGoal ? 'Lưu thay đổi' : 'Lưu vào Sheet'}
              </button>
            </div>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
