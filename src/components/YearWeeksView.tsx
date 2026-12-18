import { useMemo } from 'react';
import { CalendarRange, Check, Plus, Trash2 } from 'lucide-react';
import type { CalendarTask, TaskColor } from '../types';
import { parseIsoDate, summarizeYearWeeks } from '../utils/domainMath';

const TASK_DOT_COLOR: Record<TaskColor, string> = {
  blue: 'bg-blue-600',
  emerald: 'bg-emerald-600',
  amber: 'bg-amber-500',
  rose: 'bg-rose-600',
  violet: 'bg-violet-600',
  slate: 'bg-slate-600',
};

const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const QUARTERS: Array<{ q: 1 | 2 | 3 | 4; label: string; months: string }> = [
  { q: 1, label: 'Quý 1', months: 'Th1–Th3' },
  { q: 2, label: 'Quý 2', months: 'Th4–Th6' },
  { q: 3, label: 'Quý 3', months: 'Th7–Th9' },
  { q: 4, label: 'Quý 4', months: 'Th10–Th12' },
];

interface YearWeeksViewProps {
  year: number;
  todayIso: string;
  selectedDate: string;
  tasks: CalendarTask[];
  onSelectDate: (iso: string) => void;
  onOpenWeekView: (weekStartIso: string) => void;
  onCreateTask: (dateIso: string, hour?: number) => void;
  onEditTask: (task: CalendarTask) => void;
  onToggleTaskComplete: (task: CalendarTask) => void;
  onDeleteTask: (task: CalendarTask) => void;
}

function getHeatClass(totalTasks: number, isSelected: boolean, isCurrent: boolean): string {
  if (isSelected) return 'bg-blue-700 text-white border-blue-700 shadow-xs';
  if (isCurrent) return 'bg-blue-50 text-blue-950 border-blue-500 ring-1 ring-blue-500';
  if (totalTasks === 0) return 'bg-white text-slate-700 border-slate-200/80 hover:bg-slate-50';
  if (totalTasks <= 2) return 'bg-sky-50/75 text-slate-900 border-sky-200 hover:bg-sky-100/70';
  if (totalTasks <= 5) return 'bg-blue-100/75 text-blue-950 border-blue-200 hover:bg-blue-100';
  return 'bg-indigo-100 text-indigo-950 border-indigo-300 hover:bg-indigo-200/80';
}

export function YearWeeksView({
  year,
  todayIso,
  selectedDate,
  tasks,
  onSelectDate,
  onOpenWeekView,
  onCreateTask,
  onEditTask,
  onToggleTaskComplete,
  onDeleteTask,
}: YearWeeksViewProps) {
  const overview = useMemo(
    () => summarizeYearWeeks(year, tasks, todayIso),
    [year, tasks, todayIso]
  );

  // Match the week containing selectedDate; fall back to current week or week 1
  const selectedWeek = useMemo(() => {
    const exact = overview.weeks.find(
      (w) => selectedDate >= w.startDate && selectedDate <= w.endDate
    );
    if (exact) return exact;
    const current = overview.weeks.find((w) => w.isCurrentWeek);
    return current ?? overview.weeks[0];
  }, [overview.weeks, selectedDate]);

  const tasksByDateInWeek = useMemo(() => {
    const map = new Map<string, CalendarTask[]>();
    if (!selectedWeek) return map;
    for (const t of selectedWeek.tasks) {
      const list = map.get(t.date) ?? [];
      list.push(t);
      map.set(t.date, list);
    }
    return map;
  }, [selectedWeek]);

  return (
    <div className="space-y-1.5 sm:space-y-2.5">
      {/* Ultra-dense Year Overview Strip */}
      <div className="rounded-lg bg-white border border-slate-200 px-2 sm:px-3 py-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] sm:text-xs">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-600 tabular-nums">
          <span className="font-bold text-slate-900">Năm {overview.year}</span>
          <span aria-hidden="true">·</span>
          <span>{overview.totalWeeks} tuần</span>
          {overview.currentWeekNumber && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-blue-700">
                Hiện tại: W{String(overview.currentWeekNumber).padStart(2, '0')}
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-slate-900">{overview.totalTasks}</strong> việc (
            {overview.completedTasks} xong)
          </span>
          <span className="hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline">{overview.busyWeeksCount} tuần có lịch</span>
        </div>

        {/* Minimal heat legend */}
        <div className="flex items-center gap-1 text-[9px] sm:text-[10px] text-slate-500">
          <span>Ít</span>
          <span className="h-2.5 w-2.5 rounded-[3px] border border-slate-200 bg-white" />
          <span className="h-2.5 w-2.5 rounded-[3px] border border-sky-200 bg-sky-50" />
          <span className="h-2.5 w-2.5 rounded-[3px] border border-blue-200 bg-blue-100" />
          <span className="h-2.5 w-2.5 rounded-[3px] border border-indigo-300 bg-indigo-100" />
          <span>Nhiều</span>
        </div>
      </div>

      {/* 4-Quarter Week Matrix (52–53 Week Cells) */}
      <div className="rounded-lg bg-white border border-slate-200 divide-y divide-slate-200/80 overflow-hidden">
        {QUARTERS.map(({ q, label, months }) => {
          const quarterWeeks = overview.weeks.filter((w) => w.quarter === q);
          const qTaskTotal = quarterWeeks.reduce((sum, w) => sum + w.totalTasks, 0);

          return (
            <section key={q} className="p-1.5 sm:p-2 space-y-1">
              <div className="flex items-center justify-between px-0.5 text-[10px] sm:text-[11px]">
                <div className="flex items-center gap-1.5">
                  <span className="font-display font-bold text-slate-900">{label}</span>
                  <span className="text-slate-500">{months}</span>
                </div>
                <span className="text-slate-500 tabular-nums">
                  {quarterWeeks.length} tuần · {qTaskTotal} việc
                </span>
              </div>

              {/* 5 cols on mobile, 7 cols on tablet, single full-quarter strip (13-14 cols) on desktop */}
              <div
                className={`grid grid-cols-5 sm:grid-cols-7 gap-1 ${
                  quarterWeeks.length >= 14
                    ? 'lg:grid-cols-[repeat(14,minmax(0,1fr))]'
                    : 'lg:grid-cols-[repeat(13,minmax(0,1fr))]'
                }`}
              >
                {quarterWeeks.map((week) => {
                  const isSelected = selectedWeek?.weekNumber === week.weekNumber;
                  const pctDone =
                    week.totalTasks > 0
                      ? Math.round((week.completedTasks / week.totalTasks) * 100)
                      : 0;
                  const startShort = `${week.startDate.slice(8, 10)}/${week.startDate.slice(5, 7)}`;

                  return (
                    <button
                      key={week.weekNumber}
                      type="button"
                      onClick={() =>
                        onSelectDate(week.isCurrentWeek ? todayIso : week.startDate)
                      }
                      title={`Tuần ${week.weekNumber} (${week.labelRange}) · ${week.totalTasks} công việc`}
                      aria-label={`Tuần ${week.weekNumber}, từ ${week.startDate} đến ${week.endDate}, ${week.totalTasks} công việc`}
                      aria-pressed={isSelected}
                      className={`group rounded-md border px-1 py-1 text-left transition-colors flex flex-col justify-between min-h-[44px] sm:min-h-[50px] ${getHeatClass(
                        week.totalTasks,
                        isSelected,
                        week.isCurrentWeek
                      )} ${week.isPastWeek && !isSelected && !week.isCurrentWeek ? 'opacity-80' : ''}`}
                    >
                      {/* Row 1: Week number + month marker */}
                      <div className="flex items-baseline justify-between gap-0.5 leading-none">
                        <span className="text-[10px] sm:text-[11px] font-bold tabular-nums tracking-tight">
                          W{String(week.weekNumber).padStart(2, '0')}
                        </span>
                        {week.isMonthStart ? (
                          <span
                            className={`text-[8px] sm:text-[9px] font-semibold leading-none ${
                              isSelected ? 'text-blue-100' : 'text-blue-700'
                            }`}
                          >
                            Th{week.primaryMonth}
                          </span>
                        ) : week.isCurrentWeek ? (
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isSelected ? 'bg-white' : 'bg-blue-600'
                            }`}
                          />
                        ) : null}
                      </div>

                      {/* Row 2: Start date + count */}
                      <div className="flex items-baseline justify-between gap-0.5 mt-0.5 leading-none">
                        <span
                          className={`text-[8.5px] sm:text-[9px] tabular-nums truncate ${
                            isSelected ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          {startShort}
                        </span>
                        {week.totalTasks > 0 && (
                          <span
                            className={`text-[9px] sm:text-[10px] font-bold tabular-nums ${
                              isSelected ? 'text-white' : 'text-blue-800'
                            }`}
                          >
                            {week.totalTasks}
                          </span>
                        )}
                      </div>

                      {/* Row 3: Tiny color dots / completion micro-bar */}
                      <div className="mt-1 flex items-center gap-0.5 h-1.5">
                        {week.totalTasks > 0 ? (
                          <>
                            <div className="flex items-center gap-0.5 shrink-0">
                              {week.tasks.slice(0, 3).map((t) => (
                                <span
                                  key={t.id}
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    isSelected ? 'bg-white/90' : TASK_DOT_COLOR[t.color]
                                  } ${t.completed ? 'opacity-45' : ''}`}
                                />
                              ))}
                            </div>
                            <div
                              className={`flex-1 h-1 rounded-full overflow-hidden ${
                                isSelected ? 'bg-white/25' : 'bg-slate-200/80'
                              }`}
                            >
                              <div
                                className={`h-full rounded-full ${
                                  isSelected ? 'bg-white' : 'bg-emerald-600'
                                }`}
                                style={{ width: `${pctDone}%` }}
                              />
                            </div>
                          </>
                        ) : (
                          <span
                            className={`h-[1.5px] w-full rounded-full ${
                              isSelected ? 'bg-white/30' : 'bg-slate-200/70'
                            }`}
                          />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Selected Week Compact Drill-Down Panel */}
      {selectedWeek && (
        <section className="rounded-lg bg-white border border-slate-200 p-2 sm:p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="min-w-0">
              <h3 className="font-display text-xs sm:text-sm font-bold text-slate-900">
                Tuần {selectedWeek.weekNumber} (W{String(selectedWeek.weekNumber).padStart(2, '0')}) ·{' '}
                <span className="tabular-nums font-semibold text-slate-600">
                  {selectedWeek.labelRange}/{selectedWeek.year}
                </span>
              </h3>
              <p className="text-[10px] sm:text-[11px] text-slate-500 tabular-nums">
                {selectedWeek.totalTasks} công việc ({selectedWeek.completedTasks} hoàn thành,{' '}
                {selectedWeek.pendingTasks} còn lại)
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onOpenWeekView(selectedWeek.startDate)}
                className="min-h-[28px] sm:min-h-[32px] px-2 sm:px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <CalendarRange className="h-3.5 w-3.5 text-blue-700" />
                Mở lịch tuần
              </button>
              <button
                type="button"
                onClick={() =>
                  onCreateTask(
                    selectedWeek.isCurrentWeek ? todayIso : selectedWeek.startDate,
                    9
                  )
                }
                className="min-h-[28px] sm:min-h-[32px] px-2 sm:px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm việc
              </button>
            </div>
          </div>

          {/* 7-day micro strip for the selected week (tap any day to quick-add) */}
          <div className="grid grid-cols-7 gap-1">
            {selectedWeek.dates.map((iso) => {
              const dt = parseIsoDate(iso);
              const dayTasks = tasksByDateInWeek.get(iso) ?? [];
              const isToday = iso === todayIso;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => onCreateTask(iso, 9)}
                  title={`Thêm việc ngày ${iso}`}
                  className={`rounded-md border px-1 py-1 text-center transition-colors ${
                    isToday
                      ? 'border-blue-500 bg-blue-50 text-blue-900'
                      : 'border-slate-200/80 bg-slate-50/70 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <div className="text-[9px] font-medium opacity-80 leading-none">
                    {WEEKDAY_SHORT[dt.getDay()]}
                  </div>
                  <div className="text-[11px] font-bold tabular-nums leading-tight mt-0.5">
                    {dt.getDate()}
                  </div>
                  <div
                    className={`text-[9px] tabular-nums leading-none ${
                      dayTasks.length > 0 ? 'font-bold text-blue-700' : 'text-slate-400'
                    }`}
                  >
                    {dayTasks.length > 0 ? `${dayTasks.length}v` : '·'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Tasks list inside selected week */}
          {selectedWeek.tasks.length === 0 ? (
            <p className="text-[11px] sm:text-xs text-slate-500 py-1">
              Tuần này chưa có công việc nào. Chạm vào ngày phía trên hoặc nhấn Thêm việc để lên
              lịch.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
              {selectedWeek.tasks.map((task) => {
                const dt = parseIsoDate(task.date);
                const dayTag = `${WEEKDAY_SHORT[dt.getDay()]} ${task.date.slice(8, 10)}/${task.date.slice(5, 7)}`;
                return (
                  <li
                    key={task.id}
                    className="py-1.5 flex items-center gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleTaskComplete(task)}
                      aria-label={
                        task.completed
                          ? `Bỏ hoàn thành ${task.title}`
                          : `Hoàn thành ${task.title}`
                      }
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                        task.completed
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 bg-white hover:border-blue-600'
                      }`}
                    >
                      {task.completed && <Check className="h-2.5 w-2.5" />}
                    </button>

                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${TASK_DOT_COLOR[task.color]}`}
                      aria-hidden="true"
                    />

                    <button
                      type="button"
                      onClick={() => onEditTask(task)}
                      className="flex-1 min-w-0 text-left flex items-baseline justify-between gap-2"
                    >
                      <span
                        className={`text-[12px] font-semibold truncate ${
                          task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {task.title}
                      </span>
                      <span className="text-[10px] text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                        {dayTag} · {task.allDay ? 'Cả ngày' : task.startTime}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteTask(task)}
                      aria-label={`Xóa công việc ${task.title}`}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
