import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Trash2,
} from 'lucide-react';
import type { CalendarTask, CalendarViewMode, TaskColor, TaskPriority } from '../types';
import {
  addDays,
  formatIsoDate,
  getMonthGridDates,
  getThreeDayDates,
  getWeekDates,
  layoutOverlappingTasks,
  parseIsoDate,
} from '../utils/domainMath';
import { createItemId } from '../utils/sheetsCodec';
import { BottomSheet } from './BottomSheet';

const HOUR_START = 6;
const HOUR_END = 23;
const MOBILE_HOUR_HEIGHT = 46; // compact px per hour on phone screens for higher density
const DESKTOP_HOUR_HEIGHT = 60; // px per hour on sm+ screens
const HOURS = Array.from({ length: HOUR_END - HOUR_START + 1 }, (_, i) => HOUR_START + i);

const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const TASK_COLORS: Record<
  TaskColor,
  { label: string; bg: string; text: string; ring: string; swatch: string }
> = {
  blue: {
    label: 'Xanh dương',
    bg: 'bg-blue-600 text-white',
    text: 'text-blue-700',
    ring: 'bg-blue-50 text-blue-800 border-blue-200',
    swatch: 'bg-blue-600',
  },
  emerald: {
    label: 'Xanh lá',
    bg: 'bg-emerald-600 text-white',
    text: 'text-emerald-700',
    ring: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    swatch: 'bg-emerald-600',
  },
  amber: {
    label: 'Vàng cam',
    bg: 'bg-amber-500 text-white',
    text: 'text-amber-800',
    ring: 'bg-amber-50 text-amber-900 border-amber-200',
    swatch: 'bg-amber-500',
  },
  rose: {
    label: 'Đỏ hồng',
    bg: 'bg-rose-600 text-white',
    text: 'text-rose-700',
    ring: 'bg-rose-50 text-rose-800 border-rose-200',
    swatch: 'bg-rose-600',
  },
  violet: {
    label: 'Tím',
    bg: 'bg-violet-600 text-white',
    text: 'text-violet-700',
    ring: 'bg-violet-50 text-violet-800 border-violet-200',
    swatch: 'bg-violet-600',
  },
  slate: {
    label: 'Xám than',
    bg: 'bg-slate-700 text-white',
    text: 'text-slate-700',
    ring: 'bg-slate-100 text-slate-800 border-slate-300',
    swatch: 'bg-slate-700',
  },
};

interface CalendarViewProps {
  tasks: CalendarTask[];
  isLoading: boolean;
  defaultViewMode?: CalendarViewMode;
  onSaveTask: (task: Omit<CalendarTask, 'rowIndex'>, existing?: CalendarTask) => void;
  onToggleTaskComplete: (task: CalendarTask) => void;
  onDeleteTask: (task: CalendarTask) => void;
}

export function CalendarView({
  tasks,
  isLoading,
  defaultViewMode,
  onSaveTask,
  onToggleTaskComplete,
  onDeleteTask,
}: CalendarViewProps) {
  const todayIso = formatIsoDate(new Date());
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [viewMode, setViewMode] = useState<CalendarViewMode>(
    () =>
      defaultViewMode ??
      (typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'week' : '3day')
  );
  const prevDefaultViewRef = useRef<CalendarViewMode | undefined>(defaultViewMode);
  const gridScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (defaultViewMode && defaultViewMode !== prevDefaultViewRef.current) {
      setViewMode(defaultViewMode);
      prevDefaultViewRef.current = defaultViewMode;
    }
  }, [defaultViewMode]);

  const [hourHeight, setHourHeight] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640
      ? MOBILE_HOUR_HEIGHT
      : DESKTOP_HOUR_HEIGHT
  );

  useEffect(() => {
    const onResize = () => {
      setHourHeight(window.innerWidth < 640 ? MOBILE_HOUR_HEIGHT : DESKTOP_HOUR_HEIGHT);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Current time indicator
  const [nowMinutes, setNowMinutes] = useState(() => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  });

  useEffect(() => {
    const id = window.setInterval(() => {
      const n = new Date();
      setNowMinutes(n.getHours() * 60 + n.getMinutes());
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Scroll time-grid nicely to ~08:00 or current hour on mount/mode change
  useEffect(() => {
    if (viewMode === 'month' || !gridScrollRef.current) return;
    const targetHour = Math.max(HOUR_START, Math.min(18, new Date().getHours() - 1));
    gridScrollRef.current.scrollTop = (targetHour - HOUR_START) * hourHeight;
  }, [viewMode, hourHeight]);

  // Bottom sheet state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<CalendarTask | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDate, setFormDate] = useState(todayIso);
  const [formStart, setFormStart] = useState('09:00');
  const [formEnd, setFormEnd] = useState('10:00');
  const [formAllDay, setFormAllDay] = useState(false);
  const [formColor, setFormColor] = useState<TaskColor>('blue');
  const [formPriority, setFormPriority] = useState<TaskPriority>('medium');
  const [formCompleted, setFormCompleted] = useState(false);
  const [formNote, setFormNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const visibleDates = useMemo(() => {
    if (viewMode === 'day') return [selectedDate];
    if (viewMode === '3day') return getThreeDayDates(selectedDate);
    if (viewMode === 'week') return getWeekDates(selectedDate);
    return [];
  }, [selectedDate, viewMode]);

  const monthGrid = useMemo(() => getMonthGridDates(selectedDate), [selectedDate]);
  const stripWeekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, CalendarTask[]>();
    for (const task of tasks) {
      const list = map.get(task.date) ?? [];
      list.push(task);
      map.set(task.date, list);
    }
    return map;
  }, [tasks]);

  const selectedDateObj = parseIsoDate(selectedDate);
  const headerMonthLabel = `Tháng ${selectedDateObj.getMonth() + 1}, ${selectedDateObj.getFullYear()}`;

  const navigatePeriod = (direction: -1 | 1) => {
    if (viewMode === 'day') setSelectedDate((d) => addDays(d, direction));
    else if (viewMode === '3day') setSelectedDate((d) => addDays(d, direction * 3));
    else if (viewMode === 'week') setSelectedDate((d) => addDays(d, direction * 7));
    else {
      const dt = parseIsoDate(selectedDate);
      dt.setMonth(dt.getMonth() + direction);
      setSelectedDate(formatIsoDate(dt));
    }
  };

  const openCreateTask = (dateIso = selectedDate, hour = 9) => {
    const startH = Math.min(22, Math.max(0, hour));
    const endH = Math.min(23, startH + 1);
    setEditingTask(null);
    setFormTitle('');
    setFormDate(dateIso);
    setFormStart(`${String(startH).padStart(2, '0')}:00`);
    setFormEnd(`${String(endH).padStart(2, '0')}:00`);
    setFormAllDay(false);
    setFormColor('blue');
    setFormPriority('medium');
    setFormCompleted(false);
    setFormNote('');
    setFormError(null);
    setSheetOpen(true);
  };

  const openEditTask = (task: CalendarTask) => {
    setEditingTask(task);
    setFormTitle(task.title);
    setFormDate(task.date);
    setFormStart(task.startTime);
    setFormEnd(task.endTime);
    setFormAllDay(task.allDay);
    setFormColor(task.color);
    setFormPriority(task.priority);
    setFormCompleted(task.completed);
    setFormNote(task.note);
    setFormError(null);
    setSheetOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      setFormError('Vui lòng nhập tên công việc.');
      return;
    }
    if (!formAllDay && formEnd <= formStart) {
      setFormError('Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }

    const payload: Omit<CalendarTask, 'rowIndex'> = {
      id: editingTask ? editingTask.id : createItemId('cv'),
      title: formTitle.trim(),
      date: formDate,
      startTime: formAllDay ? '00:00' : formStart,
      endTime: formAllDay ? '23:59' : formEnd,
      allDay: formAllDay,
      color: formColor,
      completed: formCompleted,
      priority: formPriority,
      note: formNote.trim(),
      updatedAt: new Date().toISOString(),
    };

    setSheetOpen(false);
    onSaveTask(payload, editingTask ?? undefined);
  };

  const selectedDayTasks = (tasksByDate.get(selectedDate) ?? []).sort((a, b) =>
    a.allDay === b.allDay ? a.startTime.localeCompare(b.startTime) : a.allDay ? -1 : 1
  );

  const nowTopPx = ((nowMinutes - HOUR_START * 60) / 60) * hourHeight;
  const showNowLine = nowMinutes >= HOUR_START * 60 && nowMinutes <= (HOUR_END + 1) * 60;

  return (
    <div className="space-y-2.5 sm:space-y-4">
      {/* Google Calendar-style Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedDate(todayIso)}
              className="min-h-[34px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-lg sm:rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap"
            >
              Hôm nay
            </button>

            <div className="flex items-center">
              <button
                type="button"
                onClick={() => navigatePeriod(-1)}
                aria-label="Khoảng thời gian trước"
                className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-lg sm:rounded-xl text-slate-600 hover:bg-slate-200/60 transition-colors"
              >
                <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>
              <button
                type="button"
                onClick={() => navigatePeriod(1)}
                aria-label="Khoảng thời gian sau"
                className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-lg sm:rounded-xl text-slate-600 hover:bg-slate-200/60 transition-colors"
              >
                <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>
            </div>

            <h2 className="font-display text-sm sm:text-lg font-bold text-slate-900 whitespace-nowrap truncate">
              {headerMonthLabel}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => openCreateTask(selectedDate, 9)}
            className="sm:hidden min-h-[34px] px-2.5 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Tạo việc
          </button>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
          <div className="grid grid-cols-4 sm:flex items-center gap-0.5 p-0.5 sm:p-1 rounded-lg sm:rounded-xl bg-slate-200/70 w-full sm:w-auto">
            {(
              [
                { id: 'day', label: 'Ngày' },
                { id: '3day', label: '3 Ngày' },
                { id: 'week', label: 'Tuần' },
                { id: 'month', label: 'Tháng' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                className={`min-h-[30px] sm:min-h-[36px] px-2 sm:px-3 py-1 rounded-md sm:rounded-lg text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewMode === mode.id
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openCreateTask(selectedDate, 9)}
            className="hidden sm:inline-flex min-h-[42px] px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Tạo việc
          </button>
        </div>
      </div>

      {/* Horizontal Mobile Quick Date Strip (for Day & 3-Day modes) */}
      {(viewMode === 'day' || viewMode === '3day') && (
        <div className="grid grid-cols-7 gap-0.5 sm:gap-1 rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-1 sm:p-1.5">
          {stripWeekDates.map((iso) => {
            const dt = parseIsoDate(iso);
            const isSelected = iso === selectedDate;
            const isToday = iso === todayIso;
            const count = (tasksByDate.get(iso) ?? []).length;
            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedDate(iso)}
                className={`min-h-[42px] sm:min-h-[54px] py-0.5 flex flex-col items-center justify-center rounded-lg sm:rounded-xl transition-colors ${
                  isSelected
                    ? 'bg-blue-700 text-white'
                    : isToday
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="text-[10px] sm:text-[11px] font-medium opacity-80 leading-none">
                  {WEEKDAY_SHORT[dt.getDay()]}
                </span>
                <span className="text-xs sm:text-sm font-bold tabular-nums mt-0.5 leading-tight">
                  {dt.getDate()}
                </span>
                <span
                  className={`text-[9px] sm:text-[10px] tabular-nums leading-none ${
                    count > 0 ? 'opacity-90' : 'opacity-0'
                  }`}
                >
                  {count > 0 ? `${count}` : '0'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Calendar Surface */}
      {isLoading ? (
        <div className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-4 sm:p-6 space-y-3 sm:space-y-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 sm:h-14 rounded-xl bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : viewMode === 'month' ? (
        /* MONTH VIEW (Google Calendar mobile/desktop hybrid) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5 items-start">
          <div className="lg:col-span-8 rounded-xl sm:rounded-2xl bg-white border border-slate-200 overflow-hidden">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/80">
              {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((dow) => (
                <div
                  key={dow}
                  className="py-1.5 sm:py-2.5 text-center text-[11px] sm:text-xs font-semibold text-slate-500"
                >
                  {dow}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
              {monthGrid.map(({ iso, inMonth }) => {
                const dayTasks = tasksByDate.get(iso) ?? [];
                const isToday = iso === todayIso;
                const isSelected = iso === selectedDate;
                const dayNum = Number(iso.slice(8, 10));
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => setSelectedDate(iso)}
                    className={`min-h-[56px] sm:min-h-[96px] p-1 sm:p-1.5 flex flex-col items-stretch text-left transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70'
                        : inMonth
                        ? 'bg-white hover:bg-slate-50'
                        : 'bg-slate-50/50 text-slate-400'
                    }`}
                  >
                    <span
                      className={`inline-flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full text-[11px] sm:text-xs font-bold tabular-nums self-end ${
                        isToday
                          ? 'bg-blue-700 text-white'
                          : isSelected
                          ? 'text-blue-700'
                          : inMonth
                          ? 'text-slate-800'
                          : 'text-slate-400'
                      }`}
                    >
                      {dayNum}
                    </span>

                    <div className="mt-0.5 sm:mt-1 space-y-0.5 sm:space-y-1 overflow-hidden">
                      {dayTasks.slice(0, 3).map((t) => (
                        <div
                          key={t.id}
                          className={`truncate rounded px-1 sm:px-1.5 py-0.5 text-[9px] sm:text-[10px] font-semibold leading-tight ${
                            TASK_COLORS[t.color].bg
                          } ${t.completed ? 'opacity-50 line-through' : ''}`}
                        >
                          {t.title}
                        </div>
                      ))}
                      {dayTasks.length > 3 && (
                        <div className="text-[9px] sm:text-[10px] font-medium text-slate-500 px-0.5 sm:px-1">
                          +{dayTasks.length - 3}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected day agenda sidebar / below on mobile */}
          <aside className="lg:col-span-4 rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-5 space-y-2.5 sm:space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  Lịch ngày {selectedDate.split('-').reverse().join('/')}
                </h3>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                  {selectedDayTasks.length} công việc
                </p>
              </div>
              <button
                type="button"
                onClick={() => openCreateTask(selectedDate, 9)}
                className="min-h-[34px] sm:min-h-[40px] px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 inline-flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm
              </button>
            </div>

            {selectedDayTasks.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-500 py-2 sm:py-4">
                Không có công việc nào trong ngày này. Nhấn Thêm để tạo lịch mới.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {selectedDayTasks.map((task) => (
                  <li
                    key={task.id}
                    className="py-2 sm:py-3 first:pt-0 last:pb-0 flex items-start gap-2 sm:gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleTaskComplete(task)}
                      aria-label={
                        task.completed
                          ? `Bỏ đánh dấu hoàn thành ${task.title}`
                          : `Đánh dấu hoàn thành ${task.title}`
                      }
                      className={`mt-0.5 flex h-5 w-5 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        task.completed
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 bg-white hover:border-blue-600'
                      }`}
                    >
                      {task.completed && <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditTask(task)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <p
                        className={`text-[13px] sm:text-sm font-semibold ${
                          task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {task.title}
                      </p>
                      <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums">
                        {task.allDay ? 'Cả ngày' : `${task.startTime} – ${task.endTime}`}
                        {task.note ? ` · ${task.note}` : ''}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteTask(task)}
                      aria-label={`Xóa công việc ${task.title}`}
                      className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      ) : (
        /* TIME-GRID VIEW (Day / 3-Day / Week — authentic Google Calendar layout) */
        <div className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 overflow-hidden">
          {/* Sticky Day Columns Header */}
          <div className="flex border-b border-slate-200 bg-white">
            <div className="w-10 sm:w-14 shrink-0 border-r border-slate-100 flex items-end justify-center pb-1.5 sm:pb-2">
              <span className="text-[9px] sm:text-[10px] font-medium text-slate-400">GMT+7</span>
            </div>
            <div
              className="flex-1 grid"
              style={{ gridTemplateColumns: `repeat(${visibleDates.length}, minmax(0, 1fr))` }}
            >
              {visibleDates.map((iso) => {
                const dt = parseIsoDate(iso);
                const isToday = iso === todayIso;
                return (
                  <div
                    key={iso}
                    className="py-1.5 sm:py-2.5 px-0.5 sm:px-1 text-center border-r last:border-r-0 border-slate-100"
                  >
                    <div
                      className={`text-[10px] sm:text-[11px] font-semibold ${
                        isToday ? 'text-blue-700' : 'text-slate-500'
                      }`}
                    >
                      {WEEKDAY_SHORT[dt.getDay()]}
                    </div>
                    <div
                      className={`mx-auto mt-0.5 sm:mt-1 flex h-6 w-6 sm:h-8 sm:w-8 items-center justify-center rounded-full text-xs sm:text-sm font-bold tabular-nums ${
                        isToday ? 'bg-blue-700 text-white' : 'text-slate-900'
                      }`}
                    >
                      {dt.getDate()}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* All-Day Band */}
          <div className="flex border-b border-slate-200 bg-slate-50/60 min-h-[30px] sm:min-h-[38px]">
            <div className="w-10 sm:w-14 shrink-0 border-r border-slate-100 flex items-center justify-center px-0.5 sm:px-1">
              <span className="text-[9px] sm:text-[10px] font-medium text-slate-500 text-center leading-tight">
                Cả ngày
              </span>
            </div>
            <div
              className="flex-1 grid"
              style={{ gridTemplateColumns: `repeat(${visibleDates.length}, minmax(0, 1fr))` }}
            >
              {visibleDates.map((iso) => {
                const allDayTasks = (tasksByDate.get(iso) ?? []).filter((t) => t.allDay);
                return (
                  <div
                    key={iso}
                    className="p-0.5 sm:p-1 space-y-0.5 sm:space-y-1 border-r last:border-r-0 border-slate-100"
                  >
                    {allDayTasks.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => openEditTask(task)}
                        className={`w-full text-left truncate rounded px-1.5 sm:px-2 py-0.5 sm:py-1 text-[10px] sm:text-[11px] font-semibold transition-opacity ${
                          TASK_COLORS[task.color].bg
                        } ${task.completed ? 'opacity-50 line-through' : ''}`}
                      >
                        {task.title}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Scrollable Hourly Grid */}
          <div
            ref={gridScrollRef}
            className="overflow-y-auto max-h-[calc(100dvh-235px)] sm:max-h-[640px] relative"
          >
            <div className="flex" style={{ height: `${HOURS.length * hourHeight}px` }}>
              {/* Left Hour Axis */}
              <div className="w-10 sm:w-14 shrink-0 border-r border-slate-100 relative bg-white">
                {HOURS.map((hour, idx) => (
                  <div
                    key={hour}
                    className="absolute right-1.5 sm:right-2 -translate-y-2 text-[10px] sm:text-[11px] font-mono text-slate-400 tabular-nums"
                    style={{ top: `${idx * hourHeight}px` }}
                  >
                    {idx === 0 ? '' : `${String(hour).padStart(2, '0')}:00`}
                  </div>
                ))}
              </div>

              {/* Columns */}
              <div
                className="flex-1 grid relative"
                style={{ gridTemplateColumns: `repeat(${visibleDates.length}, minmax(0, 1fr))` }}
              >
                {visibleDates.map((iso) => {
                  const dayTimedTasks = (tasksByDate.get(iso) ?? []).filter((t) => !t.allDay);
                  const positioned = layoutOverlappingTasks(dayTimedTasks);
                  const isToday = iso === todayIso;

                  return (
                    <div
                      key={iso}
                      className="relative border-r last:border-r-0 border-slate-100"
                    >
                      {/* Clickable hour slots */}
                      {HOURS.map((hour, idx) => (
                        <button
                          key={hour}
                          type="button"
                          onClick={() => openCreateTask(iso, hour)}
                          aria-label={`Thêm công việc lúc ${String(hour).padStart(2, '0')}:00 ngày ${iso}`}
                          className="absolute left-0 right-0 border-b border-slate-100 hover:bg-blue-50/40 transition-colors text-left"
                          style={{
                            top: `${idx * hourHeight}px`,
                            height: `${hourHeight}px`,
                          }}
                        />
                      ))}

                      {/* Current time red horizontal bar (Google Calendar live indicator) */}
                      {isToday && showNowLine && (
                        <div
                          className="pointer-events-none absolute left-0 right-0 z-20 flex items-center"
                          style={{ top: `${nowTopPx}px` }}
                        >
                          <div className="h-2 w-2 sm:h-2.5 sm:w-2.5 -ml-1 sm:-ml-1.5 rounded-full bg-rose-600" />
                          <div className="h-[2px] flex-1 bg-rose-600" />
                        </div>
                      )}

                      {/* Positioned Task Blocks */}
                      {positioned.map(({ task, startMin, endMin, column, totalColumns }) => {
                        const clampedStart = Math.max(HOUR_START * 60, startMin);
                        const clampedEnd = Math.min((HOUR_END + 1) * 60, endMin);
                        if (clampedEnd <= clampedStart) return null;

                        const topPx = ((clampedStart - HOUR_START * 60) / 60) * hourHeight + 1;
                        const heightPx = Math.max(
                          24,
                          ((clampedEnd - clampedStart) / 60) * hourHeight - 2
                        );
                        const widthPct = 100 / totalColumns;
                        const leftPct = column * widthPct;

                        return (
                          <div
                            key={task.id}
                            className="absolute z-10 px-0.5"
                            style={{
                              top: `${topPx}px`,
                              height: `${heightPx}px`,
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                            }}
                          >
                            <div
                              className={`h-full w-full rounded-md sm:rounded-lg px-1.5 sm:px-2 py-0.5 sm:py-1 overflow-hidden shadow-xs flex flex-col justify-between transition-opacity ${
                                TASK_COLORS[task.color].bg
                              } ${task.completed ? 'opacity-55' : ''}`}
                            >
                              <div className="flex items-start gap-1 min-w-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleTaskComplete(task);
                                  }}
                                  aria-label={
                                    task.completed
                                      ? `Bỏ hoàn thành ${task.title}`
                                      : `Hoàn thành ${task.title}`
                                  }
                                  className="mt-0.5 flex h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 items-center justify-center rounded border border-white/70 bg-white/15 hover:bg-white/30"
                                >
                                  {task.completed && <Check className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-white" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditTask(task)}
                                  className="flex-1 min-w-0 text-left"
                                >
                                  <p
                                    className={`text-[10px] sm:text-xs font-semibold leading-tight truncate ${
                                      task.completed ? 'line-through' : ''
                                    }`}
                                  >
                                    {task.title}
                                  </p>
                                  {heightPx >= 36 && (
                                    <p className="text-[9px] sm:text-[10px] opacity-90 tabular-nums mt-0.5 truncate">
                                      {task.startTime} – {task.endTime}
                                    </p>
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Subtle hint for quick creation */}
      <p className="text-[11px] sm:text-xs text-slate-500 flex items-center gap-1.5">
        <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
        <span>Chạm trực tiếp vào khung giờ trống trên lịch để thêm công việc nhanh.</span>
      </p>

      {/* Add / Edit Calendar Task Bottom Sheet */}
      <BottomSheet
        open={sheetOpen}
        title={editingTask ? 'Chi tiết công việc' : 'Thêm công việc vào lịch'}
        subtitle="Đồng bộ trực tiếp vào tab CongViec trên Google Sheets"
        onClose={() => setSheetOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="task-title" className="block text-xs font-medium text-slate-700 mb-1.5">
              Tên công việc
            </label>
            <input
              id="task-title"
              type="text"
              required
              value={formTitle}
              onChange={(e) => {
                setFormTitle(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="Ví dụ: Họp tuần, Gửi báo cáo, Tập thể dục..."
              className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-1">
            <label htmlFor="task-allday" className="text-sm font-medium text-slate-800">
              Cả ngày
            </label>
            <input
              id="task-allday"
              type="checkbox"
              checked={formAllDay}
              onChange={(e) => setFormAllDay(e.target.checked)}
              className="h-5 w-5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="task-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                Ngày
              </label>
              <input
                id="task-date"
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            {!formAllDay && (
              <>
                <div>
                  <label
                    htmlFor="task-start"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Bắt đầu
                  </label>
                  <input
                    id="task-start"
                    type="time"
                    required
                    value={formStart}
                    onChange={(e) => setFormStart(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label
                    htmlFor="task-end"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Kết thúc
                  </label>
                  <input
                    id="task-end"
                    type="time"
                    required
                    value={formEnd}
                    onChange={(e) => setFormEnd(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">Màu trên lịch</span>
              <div className="flex items-center gap-2">
                {(Object.keys(TASK_COLORS) as TaskColor[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setFormColor(c)}
                    aria-label={TASK_COLORS[c].label}
                    className={`h-9 w-9 rounded-full flex items-center justify-center transition-transform ${
                      TASK_COLORS[c].swatch
                    } ${formColor === c ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : ''}`}
                  >
                    {formColor === c && <Check className="h-4 w-4 text-white" />}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="task-priority"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Mức ưu tiên
              </label>
              <select
                id="task-priority"
                value={formPriority}
                onChange={(e) => setFormPriority(e.target.value as TaskPriority)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="low">Thấp</option>
                <option value="medium">Trung bình</option>
                <option value="high">Cao</option>
              </select>
            </div>
          </div>

          {editingTask && (
            <div className="flex items-center justify-between gap-4 py-1">
              <label htmlFor="task-completed" className="text-sm font-medium text-slate-800">
                Đã hoàn thành công việc này
              </label>
              <input
                id="task-completed"
                type="checkbox"
                checked={formCompleted}
                onChange={(e) => setFormCompleted(e.target.checked)}
                className="h-5 w-5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
              />
            </div>
          )}

          <div>
            <label htmlFor="task-note" className="block text-xs font-medium text-slate-700 mb-1.5">
              Ghi chú / Địa điểm
            </label>
            <textarea
              id="task-note"
              rows={2}
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              placeholder="Thêm mô tả, link họp hoặc ghi chú..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {formError && <p className="text-xs text-rose-600">{formError}</p>}

          <div className="pt-2 flex items-center justify-between gap-3">
            {editingTask ? (
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(false);
                  onDeleteTask(editingTask);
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
                {editingTask ? 'Lưu thay đổi' : 'Lưu vào Sheet'}
              </button>
            </div>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
