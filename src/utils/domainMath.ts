import type { CalendarTask, PersonalGoal, Transaction } from '../types';

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

export function addDays(iso: string, delta: number): string {
  const dt = parseIsoDate(iso);
  dt.setDate(dt.getDate() + delta);
  return formatIsoDate(dt);
}

export function getMonthKey(iso: string): string {
  return iso.slice(0, 7); // YYYY-MM
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function formatVnd(amount: number): string {
  const rounded = Math.round(amount);
  return `${new Intl.NumberFormat('vi-VN').format(rounded)} ₫`;
}

export interface CategorySummary {
  category: string;
  amount: number;
  percentage: number;
  count: number;
}

export interface MonthlyFinanceSummary {
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  expenseCategories: CategorySummary[];
  incomeCategories: CategorySummary[];
}

export function computeMonthlyFinanceSummary(
  transactions: Transaction[],
  monthKey: string
): MonthlyFinanceSummary {
  const inMonth = transactions.filter((t) => getMonthKey(t.date) === monthKey);
  let totalIncome = 0;
  let totalExpense = 0;

  const expenseMap = new Map<string, { amount: number; count: number }>();
  const incomeMap = new Map<string, { amount: number; count: number }>();

  for (const tx of inMonth) {
    if (tx.type === 'income') {
      totalIncome += tx.amount;
      const entry = incomeMap.get(tx.category) ?? { amount: 0, count: 0 };
      entry.amount += tx.amount;
      entry.count += 1;
      incomeMap.set(tx.category, entry);
    } else {
      totalExpense += tx.amount;
      const entry = expenseMap.get(tx.category) ?? { amount: 0, count: 0 };
      entry.amount += tx.amount;
      entry.count += 1;
      expenseMap.set(tx.category, entry);
    }
  }

  const toSortedList = (
    map: Map<string, { amount: number; count: number }>,
    total: number
  ): CategorySummary[] => {
    return Array.from(map.entries())
      .map(([category, info]) => ({
        category,
        amount: info.amount,
        count: info.count,
        percentage: total > 0 ? Math.round((info.amount / total) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  };

  return {
    totalIncome,
    totalExpense,
    netBalance: totalIncome - totalExpense,
    expenseCategories: toSortedList(expenseMap, totalExpense),
    incomeCategories: toSortedList(incomeMap, totalIncome),
  };
}

export function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 9 * 60;
  return Math.max(0, Math.min(24 * 60, h * 60 + m));
}

export interface PositionedTask {
  task: CalendarTask;
  startMin: number;
  endMin: number;
  column: number;
  totalColumns: number;
}

/**
 * Computes side-by-side column layout for overlapping tasks on a single day,
 * mirroring Google Calendar's time-grid overlap algorithm.
 */
export function layoutOverlappingTasks(tasks: CalendarTask[]): PositionedTask[] {
  const timed = tasks
    .filter((t) => !t.allDay)
    .map((task) => {
      const startMin = timeToMinutes(task.startTime);
      const rawEnd = timeToMinutes(task.endTime);
      const endMin = Math.max(startMin + 30, rawEnd);
      return { task, startMin, endMin };
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  if (timed.length === 0) return [];

  // Partition into overlap clusters
  const clusters: Array<typeof timed> = [];
  let currentCluster: typeof timed = [timed[0]];
  let clusterEnd = timed[0].endMin;

  for (let i = 1; i < timed.length; i++) {
    const item = timed[i];
    if (item.startMin < clusterEnd) {
      currentCluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.endMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterEnd = item.endMin;
    }
  }
  clusters.push(currentCluster);

  const positioned: PositionedTask[] = [];

  for (const cluster of clusters) {
    const colEndTimes: number[] = [];
    const assigned: Array<{
      task: CalendarTask;
      startMin: number;
      endMin: number;
      column: number;
    }> = [];

    for (const item of cluster) {
      let col = colEndTimes.findIndex((endTime) => endTime <= item.startMin);
      if (col === -1) {
        col = colEndTimes.length;
        colEndTimes.push(item.endMin);
      } else {
        colEndTimes[col] = item.endMin;
      }
      assigned.push({ ...item, column: col });
    }

    const totalColumns = colEndTimes.length;
    for (const entry of assigned) {
      positioned.push({ ...entry, totalColumns });
    }
  }

  return positioned;
}

/**
 * Returns the 7 ISO dates (Monday -> Sunday) for the week containing anchorIso.
 */
export function getWeekDates(anchorIso: string): string[] {
  const dt = parseIsoDate(anchorIso);
  const day = dt.getDay(); // 0 = Sun, 1 = Mon...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMonday);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(dt);
    d.setDate(dt.getDate() + i);
    return formatIsoDate(d);
  });
}

/**
 * Returns 3 consecutive ISO dates starting at anchorIso.
 */
export function getThreeDayDates(anchorIso: string): string[] {
  return [anchorIso, addDays(anchorIso, 1), addDays(anchorIso, 2)];
}

/**
 * Returns 42 ISO dates (6 rows x 7 cols, starting Monday) for a month calendar grid.
 */
export function getMonthGridDates(anchorIso: string): Array<{ iso: string; inMonth: boolean }> {
  const dt = parseIsoDate(anchorIso);
  const year = dt.getFullYear();
  const month = dt.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const firstDow = firstOfMonth.getDay(); // 0 Sun .. 6 Sat
  const offset = firstDow === 0 ? -6 : 1 - firstDow;
  const gridStart = new Date(year, month, 1 + offset);

  return Array.from({ length: 42 }, (_, i) => {
    const cell = new Date(gridStart);
    cell.setDate(gridStart.getDate() + i);
    return {
      iso: formatIsoDate(cell),
      inMonth: cell.getMonth() === month,
    };
  });
}

export interface GoalProgressMetrics {
  percentage: number;
  remaining: number;
  isCompleted: boolean;
  daysLeft: number | null;
  isOverdue: boolean;
}

export function computeGoalProgress(goal: PersonalGoal, todayIso: string): GoalProgressMetrics {
  const safeTarget = Math.max(1, goal.targetValue);
  const rawPct = (goal.currentValue / safeTarget) * 100;
  const percentage = Math.min(100, Math.max(0, Math.round(rawPct)));
  const remaining = Math.max(0, safeTarget - goal.currentValue);
  const isCompleted = goal.status === 'completed' || goal.currentValue >= safeTarget;

  let daysLeft: number | null = null;
  let isOverdue = false;

  if (goal.deadline) {
    const todayMs = parseIsoDate(todayIso).getTime();
    const deadlineMs = parseIsoDate(goal.deadline).getTime();
    daysLeft = Math.round((deadlineMs - todayMs) / (1000 * 60 * 60 * 24));
    isOverdue = !isCompleted && daysLeft < 0;
  }

  return {
    percentage,
    remaining,
    isCompleted,
    daysLeft,
    isOverdue,
  };
}
