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

export const EMERGENCY_FUND_CATEGORY = 'Trích quỹ dự phòng';
export const STUPID_CATEGORY = 'STUPID (Chi ngu)';
export const OTHER_EXPENSE_CATEGORY = 'Chi khác';

export type ExpenseBlockId =
  | 'fixed_debt'
  | 'family_essential'
  | 'flexible_growth'
  | 'warning_other';

export interface ExpenseCategoryGroup {
  id: ExpenseBlockId | 'emergency_fund';
  label: string;
  badgeText: string;
  categories: readonly string[];
}

export const FIXED_DEBT_CATEGORIES = [
  'Trả góp xe',
  'Trả nợ / Lãi vay',
] as const;

export const FAMILY_ESSENTIAL_CATEGORIES = [
  'Nhà & Điện nước',
  'Ăn uống (Cơ bản)',
  'Xe & Đi lại',
  'Con nhỏ',
  'Y tế & Bảo hiểm',
] as const;

export const FLEXIBLE_GROWTH_CATEGORIES = [
  'Phát triển & Học tập',
  'Hưởng thụ & Cà phê',
  'Gia đình & Hiếu hỉ',
] as const;

export const WARNING_OTHER_CATEGORIES = [
  STUPID_CATEGORY,
  OTHER_EXPENSE_CATEGORY,
] as const;

export const EXPENSE_CATEGORY_GROUPS: readonly ExpenseCategoryGroup[] = [
  {
    id: 'fixed_debt',
    label: 'Khối 1 · Nợ cố định',
    badgeText: 'Chi sinh tồn',
    categories: FIXED_DEBT_CATEGORIES,
  },
  {
    id: 'family_essential',
    label: 'Khối 2 · Thiết yếu gia đình',
    badgeText: 'Chi sinh tồn',
    categories: FAMILY_ESSENTIAL_CATEGORIES,
  },
  {
    id: 'flexible_growth',
    label: 'Khối 3 · Linh hoạt & Phát triển',
    badgeText: 'Cắt giảm khi khẩn cấp',
    categories: FLEXIBLE_GROWTH_CATEGORIES,
  },
  {
    id: 'warning_other',
    label: 'Khối 4 · Cảnh báo & Khác',
    badgeText: 'Theo dõi chặt',
    categories: WARNING_OTHER_CATEGORIES,
  },
  {
    id: 'emergency_fund',
    label: 'Mục tách riêng · Tích lũy',
    badgeText: 'Không tính chi sinh hoạt',
    categories: [EMERGENCY_FUND_CATEGORY] as const,
  },
];

export const CATEGORY_HINTS: Record<string, string> = {
  'Nhà & Điện nước': 'điện, nước, internet, cước ĐT',
  'Xe & Đi lại': 'xăng xe đi làm, bảo dưỡng, gửi xe',
  'Con nhỏ': 'sữa, bỉm, y tế cơ bản cho bé',
  'Phát triển & Học tập': 'học cao học, sách, thể thao',
  'Hưởng thụ & Cà phê': 'ăn ngoài giải trí, cà phê, du lịch, giải trí số',
};

export const EXPENSE_CATEGORIES = [
  ...FIXED_DEBT_CATEGORIES,
  ...FAMILY_ESSENTIAL_CATEGORIES,
  ...FLEXIBLE_GROWTH_CATEGORIES,
  ...WARNING_OTHER_CATEGORIES,
  EMERGENCY_FUND_CATEGORY,
] as const;

export const DEFAULT_EXPENSE_CATEGORY = 'Ăn uống (Cơ bản)';

export const INCOME_CATEGORIES = [
  'Lương / Thu nhập chính',
  'Thưởng / Phụ cấp / Làm thêm',
  'Lãi tiết kiệm / Đầu tư',
  'Thu nhập khác',
] as const;

export const DEFAULT_INCOME_CATEGORY = 'Lương / Thu nhập chính';

export const ESSENTIAL_EXPENSE_CATEGORIES = [
  ...FIXED_DEBT_CATEGORIES,
  ...FAMILY_ESSENTIAL_CATEGORIES,
] as const;

// Legacy aliases from earlier app versions so historical Google Sheet rows remain 100% accurate
const FIXED_DEBT_SET = new Set([
  ...FIXED_DEBT_CATEGORIES.map((c) => c.toLowerCase()),
  'trả nợ nhà',
  'trả nợ',
  'lãi vay',
]);

const FAMILY_ESSENTIAL_SET = new Set([
  ...FAMILY_ESSENTIAL_CATEGORIES.map((c) => c.toLowerCase()),
  'ăn uống',
  'nhà ở & điện nước',
  'nhà ở',
  'đi lại',
  'sức khỏe',
]);

const FLEXIBLE_GROWTH_SET = new Set([
  ...FLEXIBLE_GROWTH_CATEGORIES.map((c) => c.toLowerCase()),
  'học tập',
  'hưởng thụ',
  'gia đình',
]);

export function isEmergencyFundCategory(category: string): boolean {
  return category.trim().toLowerCase() === EMERGENCY_FUND_CATEGORY.toLowerCase();
}

export function isFixedDebtCategory(category: string): boolean {
  return FIXED_DEBT_SET.has(category.trim().toLowerCase());
}

export function isFamilyEssentialCategory(category: string): boolean {
  return FAMILY_ESSENTIAL_SET.has(category.trim().toLowerCase());
}

export function isFlexibleGrowthCategory(category: string): boolean {
  return FLEXIBLE_GROWTH_SET.has(category.trim().toLowerCase());
}

export function isStupidCategory(category: string): boolean {
  const normalized = category.trim().toLowerCase();
  return (
    normalized === STUPID_CATEGORY.toLowerCase() ||
    normalized === 'stupid' ||
    normalized === 'chi ngu' ||
    normalized.startsWith('stupid ') ||
    normalized.startsWith('stupid(')
  );
}

export function isOtherExpenseCategory(category: string): boolean {
  return category.trim().toLowerCase() === OTHER_EXPENSE_CATEGORY.toLowerCase();
}

export function isEssentialExpenseCategory(
  category: string,
  includeFixedDebt = true
): boolean {
  if (isFamilyEssentialCategory(category)) return true;
  if (includeFixedDebt && isFixedDebtCategory(category)) return true;
  return false;
}

const LESSON_MARKER = 'Bài học:';

/**
 * Splits a saved transaction note into regular note + STUPID lesson (stored cleanly in 1 Sheet column).
 */
export function parseStupidNote(rawNote: string): { note: string; lesson: string } {
  const trimmed = rawNote.trim();
  if (!trimmed) return { note: '', lesson: '' };

  const pipeIdx = trimmed.indexOf(`| ${LESSON_MARKER}`);
  if (pipeIdx >= 0) {
    return {
      note: trimmed.slice(0, pipeIdx).trim(),
      lesson: trimmed.slice(pipeIdx + `| ${LESSON_MARKER}`.length).trim(),
    };
  }

  if (trimmed.startsWith(LESSON_MARKER)) {
    return {
      note: '',
      lesson: trimmed.slice(LESSON_MARKER.length).trim(),
    };
  }

  return { note: trimmed, lesson: '' };
}

/**
 * Combines regular note + STUPID lesson into a single clean string for Google Sheets `GhiChu`.
 */
export function combineStupidNote(note: string, lesson: string): string {
  const cleanNote = note.trim();
  const cleanLesson = lesson.trim();
  if (!cleanLesson) return cleanNote;
  if (!cleanNote) return `${LESSON_MARKER} ${cleanLesson}`;
  return `${cleanNote} | ${LESSON_MARKER} ${cleanLesson}`;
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
  livingExpense: number;
  emergencyFundContribution: number;
  netBalance: number;
  stupidTotal: number;
  stupidCount: number;
  stupidPctOfLivingExpense: number;
  otherExpensePctOfLivingExpense: number;
  isOtherExpenseWarning: boolean;
  expenseCategories: CategorySummary[];
  livingExpenseCategories: CategorySummary[];
  incomeCategories: CategorySummary[];
}

export function computeMonthlyFinanceSummary(
  transactions: Transaction[],
  monthKey: string
): MonthlyFinanceSummary {
  const inMonth = transactions.filter((t) => getMonthKey(t.date) === monthKey);
  let totalIncome = 0;
  let totalExpense = 0;
  let livingExpense = 0;
  let emergencyFundContribution = 0;
  let stupidTotal = 0;
  let stupidCount = 0;
  let otherExpenseTotal = 0;

  const expenseMap = new Map<string, { amount: number; count: number }>();
  const livingExpenseMap = new Map<string, { amount: number; count: number }>();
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

      if (isEmergencyFundCategory(tx.category)) {
        emergencyFundContribution += tx.amount;
      } else {
        livingExpense += tx.amount;
        if (isStupidCategory(tx.category)) {
          stupidTotal += tx.amount;
          stupidCount += 1;
        } else if (isOtherExpenseCategory(tx.category)) {
          otherExpenseTotal += tx.amount;
        }
        const livingEntry = livingExpenseMap.get(tx.category) ?? { amount: 0, count: 0 };
        livingEntry.amount += tx.amount;
        livingEntry.count += 1;
        livingExpenseMap.set(tx.category, livingEntry);
      }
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

  const stupidPctOfLivingExpense =
    livingExpense > 0 ? Math.round((stupidTotal / livingExpense) * 1000) / 10 : 0;
  const otherExpensePctOfLivingExpense =
    livingExpense > 0 ? Math.round((otherExpenseTotal / livingExpense) * 1000) / 10 : 0;

  return {
    totalIncome,
    totalExpense,
    livingExpense,
    emergencyFundContribution,
    netBalance: totalIncome - totalExpense,
    stupidTotal,
    stupidCount,
    stupidPctOfLivingExpense,
    otherExpensePctOfLivingExpense,
    isOtherExpenseWarning: otherExpensePctOfLivingExpense > 10,
    expenseCategories: toSortedList(expenseMap, totalExpense),
    livingExpenseCategories: toSortedList(livingExpenseMap, livingExpense),
    incomeCategories: toSortedList(incomeMap, totalIncome),
  };
}

export type RunwayStatus = 'danger' | 'warning' | 'safe' | 'unset';

export interface EmergencyFundOptions {
  initialBalance?: number;
  manualEssentialMonthly?: number;
  useManualEssentialMonthly?: boolean;
  includeFixedDebtInSurvival?: boolean;
  targetMonths?: number;
}

export interface EmergencyFundMetrics {
  initialBalance: number;
  contributedTotal: number;
  contributedCount: number;
  currentBalance: number;
  essentialTotalAllMonths: number;
  essentialMonthsCount: number;
  autoMonthlyEssential: number;
  effectiveMonthlyEssential: number;
  isUsingManualEssential: boolean;
  includeFixedDebtInSurvival: boolean;
  runwayMonths: number | null;
  targetMonths: number;
  targetFundAmount: number;
  amountNeededForTarget: number;
  progressPercent: number;
  status: RunwayStatus;
}

/**
 * Computes Emergency Fund balance across all months and survival Runway (in months)
 * against the average monthly minimum survival cost:
 * Block 1 (Nợ cố định, optional via `includeFixedDebtInSurvival`) + Block 2 (Thiết yếu gia đình).
 */
export function computeEmergencyFundRunway(
  transactions: Transaction[],
  options: EmergencyFundOptions = {}
): EmergencyFundMetrics {
  const targetMonths = Math.max(1, options.targetMonths ?? 6);
  const initialBalance = Math.max(0, Math.round(options.initialBalance ?? 0));
  const manualEssential = Math.max(0, Math.round(options.manualEssentialMonthly ?? 0));
  const wantsManual = Boolean(options.useManualEssentialMonthly && manualEssential > 0);
  const includeFixedDebtInSurvival = options.includeFixedDebtInSurvival ?? true;

  let contributedTotal = 0;
  let contributedCount = 0;
  let essentialTotalAllMonths = 0;
  const essentialMonths = new Set<string>();

  for (const tx of transactions) {
    if (isEmergencyFundCategory(tx.category)) {
      contributedTotal += tx.amount;
      contributedCount += 1;
      continue;
    }
    if (
      tx.type === 'expense' &&
      isEssentialExpenseCategory(tx.category, includeFixedDebtInSurvival)
    ) {
      essentialTotalAllMonths += tx.amount;
      const mKey = getMonthKey(tx.date);
      if (mKey.length === 7) {
        essentialMonths.add(mKey);
      }
    }
  }

  const currentBalance = initialBalance + contributedTotal;
  const essentialMonthsCount = essentialMonths.size;
  const autoMonthlyEssential =
    essentialMonthsCount > 0 ? Math.round(essentialTotalAllMonths / essentialMonthsCount) : 0;

  const effectiveMonthlyEssential = wantsManual ? manualEssential : autoMonthlyEssential;
  const isUsingManualEssential = wantsManual;

  if (effectiveMonthlyEssential <= 0) {
    return {
      initialBalance,
      contributedTotal,
      contributedCount,
      currentBalance,
      essentialTotalAllMonths,
      essentialMonthsCount,
      autoMonthlyEssential,
      effectiveMonthlyEssential: 0,
      isUsingManualEssential,
      includeFixedDebtInSurvival,
      runwayMonths: null,
      targetMonths,
      targetFundAmount: 0,
      amountNeededForTarget: 0,
      progressPercent: 0,
      status: 'unset',
    };
  }

  const targetFundAmount = Math.round(effectiveMonthlyEssential * targetMonths);
  const amountNeededForTarget = Math.max(0, targetFundAmount - currentBalance);
  const rawRunway = currentBalance / effectiveMonthlyEssential;
  const runwayMonths = Math.round(rawRunway * 10) / 10;
  const progressPercent = Math.min(100, Math.max(0, Math.round((runwayMonths / targetMonths) * 100)));
  const status: RunwayStatus =
    runwayMonths >= targetMonths ? 'safe' : runwayMonths >= 3 ? 'warning' : 'danger';

  return {
    initialBalance,
    contributedTotal,
    contributedCount,
    currentBalance,
    essentialTotalAllMonths,
    essentialMonthsCount,
    autoMonthlyEssential,
    effectiveMonthlyEssential,
    isUsingManualEssential,
    includeFixedDebtInSurvival,
    runwayMonths,
    targetMonths,
    targetFundAmount,
    amountNeededForTarget,
    progressPercent,
    status,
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

export interface YearWeekCell {
  weekNumber: number; // 1..52 or 53 (ISO 8601)
  year: number;
  startDate: string; // Monday YYYY-MM-DD
  endDate: string; // Sunday YYYY-MM-DD
  dates: string[]; // 7 ISO dates Monday..Sunday
  primaryMonth: number; // 1..12 (month of Thursday)
  quarter: 1 | 2 | 3 | 4;
  labelRange: string; // compact "DD/MM-DD/MM"
  isMonthStart: boolean; // first week in this primaryMonth
}

function formatShortDayMonth(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/**
 * Generates all ISO-8601 weeks (Monday–Sunday) belonging to a calendar year.
 * Week 1 is the Monday–Sunday week containing Jan 4 (first Thursday of the year).
 */
export function getYearWeeks(year: number): YearWeekCell[] {
  const jan4 = new Date(year, 0, 4);
  const jan4Dow = jan4.getDay(); // 0=Sun..6=Sat
  const offsetToMon = jan4Dow === 0 ? -6 : 1 - jan4Dow;
  const firstMonday = new Date(year, 0, 4 + offsetToMon);

  const weeks: YearWeekCell[] = [];
  let seenMonth = 0;

  for (let w = 0; w < 54; w++) {
    const mon = new Date(firstMonday);
    mon.setDate(firstMonday.getDate() + w * 7);

    const thu = new Date(mon);
    thu.setDate(mon.getDate() + 3);

    // ISO-8601 rule: a week belongs to the year of its Thursday
    if (thu.getFullYear() > year) break;

    const dates = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      return formatIsoDate(d);
    });

    const primaryMonth = thu.getMonth() + 1;
    const quarter = Math.ceil(primaryMonth / 3) as 1 | 2 | 3 | 4;
    const startDate = dates[0];
    const endDate = dates[6];
    const isMonthStart = primaryMonth !== seenMonth;
    seenMonth = primaryMonth;

    weeks.push({
      weekNumber: w + 1,
      year,
      startDate,
      endDate,
      dates,
      primaryMonth,
      quarter,
      labelRange: `${formatShortDayMonth(startDate)}-${formatShortDayMonth(endDate)}`,
      isMonthStart,
    });
  }

  return weeks;
}

export interface YearWeekSummary extends YearWeekCell {
  tasks: CalendarTask[];
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  isCurrentWeek: boolean;
  isPastWeek: boolean;
}

export interface YearOverviewSummary {
  year: number;
  weeks: YearWeekSummary[];
  totalWeeks: number;
  currentWeekNumber: number | null;
  totalTasks: number;
  completedTasks: number;
  busyWeeksCount: number;
}

/**
 * Maps CalendarTasks into each ISO week of the given year for the Year-by-Weeks calendar view.
 */
export function summarizeYearWeeks(
  year: number,
  tasks: CalendarTask[],
  todayIso: string
): YearOverviewSummary {
  const baseWeeks = getYearWeeks(year);
  const tasksByDate = new Map<string, CalendarTask[]>();
  for (const task of tasks) {
    const list = tasksByDate.get(task.date) ?? [];
    list.push(task);
    tasksByDate.set(task.date, list);
  }

  let currentWeekNumber: number | null = null;
  let yearTotalTasks = 0;
  let yearCompletedTasks = 0;
  let busyWeeksCount = 0;

  const weeks: YearWeekSummary[] = baseWeeks.map((week) => {
    const weekTasks: CalendarTask[] = [];
    for (const iso of week.dates) {
      const dayList = tasksByDate.get(iso);
      if (dayList) weekTasks.push(...dayList);
    }
    weekTasks.sort((a, b) =>
      a.date !== b.date
        ? a.date.localeCompare(b.date)
        : a.allDay === b.allDay
        ? a.startTime.localeCompare(b.startTime)
        : a.allDay
        ? -1
        : 1
    );

    const totalTasks = weekTasks.length;
    const completedTasks = weekTasks.filter((t) => t.completed).length;
    const pendingTasks = totalTasks - completedTasks;
    const isCurrentWeek = todayIso >= week.startDate && todayIso <= week.endDate;
    const isPastWeek = week.endDate < todayIso;

    if (isCurrentWeek) currentWeekNumber = week.weekNumber;
    yearTotalTasks += totalTasks;
    yearCompletedTasks += completedTasks;
    if (totalTasks > 0) busyWeeksCount += 1;

    return {
      ...week,
      tasks: weekTasks,
      totalTasks,
      completedTasks,
      pendingTasks,
      isCurrentWeek,
      isPastWeek,
    };
  });

  return {
    year,
    weeks,
    totalWeeks: weeks.length,
    currentWeekNumber,
    totalTasks: yearTotalTasks,
    completedTasks: yearCompletedTasks,
    busyWeeksCount,
  };
}

