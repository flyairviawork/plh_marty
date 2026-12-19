import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMERGENCY_FUND_CATEGORY,
  STUPID_CATEGORY,
  combineStupidNote,
  computeEmergencyFundRunway,
  computeGoalProgress,
  computeMonthlyFinanceSummary,
  getMonthGridDates,
  getWeekDates,
  getYearWeeks,
  layoutOverlappingTasks,
  parseStupidNote,
  shiftMonthKey,
  summarizeYearWeeks,
} from './domainMath';
import type { CalendarTask, PersonalGoal, Transaction } from '../types';

test('computeMonthlyFinanceSummary calculates income, expense, net balance, and category shares', () => {
  const txs: Transaction[] = [
    {
      id: '1',
      rowIndex: 2,
      date: '2026-12-05',
      type: 'income',
      category: 'Lương',
      amount: 20000000,
      note: '',
      paymentMethod: 'Chuyển khoản',
      updatedAt: '',
    },
    {
      id: '2',
      rowIndex: 3,
      date: '2026-12-10',
      type: 'expense',
      category: 'Ăn uống',
      amount: 3000000,
      note: '',
      paymentMethod: 'Tiền mặt',
      updatedAt: '',
    },
    {
      id: '3',
      rowIndex: 4,
      date: '2026-12-12',
      type: 'expense',
      category: 'Nhà ở',
      amount: 7000000,
      note: '',
      paymentMethod: 'Chuyển khoản',
      updatedAt: '',
    },
    {
      id: '4',
      rowIndex: 5,
      date: '2026-11-28',
      type: 'expense',
      category: 'Khác',
      amount: 9999999,
      note: 'Previous month should be ignored',
      paymentMethod: 'Tiền mặt',
      updatedAt: '',
    },
  ];

  const summary = computeMonthlyFinanceSummary(txs, '2026-12');
  assert.equal(summary.totalIncome, 20000000);
  assert.equal(summary.totalExpense, 10000000);
  assert.equal(summary.netBalance, 10000000);
  assert.equal(summary.expenseCategories[0].category, 'Nhà ở');
  assert.equal(summary.expenseCategories[0].percentage, 70);
  assert.equal(summary.expenseCategories[1].category, 'Ăn uống');
  assert.equal(summary.expenseCategories[1].percentage, 30);
});

test('layoutOverlappingTasks assigns distinct columns to overlapping calendar tasks', () => {
  const base: Omit<CalendarTask, 'id' | 'startTime' | 'endTime'> = {
    rowIndex: 2,
    title: 'Task',
    date: '2026-12-17',
    allDay: false,
    color: 'blue',
    completed: false,
    priority: 'medium',
    note: '',
    updatedAt: '',
  };

  const tasks: CalendarTask[] = [
    { ...base, id: 'a', startTime: '09:00', endTime: '11:00' },
    { ...base, id: 'b', startTime: '09:30', endTime: '10:30' },
    { ...base, id: 'c', startTime: '14:00', endTime: '15:00' },
  ];

  const positioned = layoutOverlappingTasks(tasks);
  assert.equal(positioned.length, 3);
  const posA = positioned.find((p) => p.task.id === 'a')!;
  const posB = positioned.find((p) => p.task.id === 'b')!;
  const posC = positioned.find((p) => p.task.id === 'c')!;

  assert.equal(posA.totalColumns, 2);
  assert.equal(posB.totalColumns, 2);
  assert.notEqual(posA.column, posB.column);
  assert.equal(posC.totalColumns, 1);
  assert.equal(posC.column, 0);
});

test('getWeekDates returns 7 Monday-Sunday dates and getMonthGridDates returns 42 cells', () => {
  // 2026-12-17 is a Thursday
  const week = getWeekDates('2026-12-17');
  assert.equal(week.length, 7);
  assert.equal(week[0], '2026-12-14'); // Monday
  assert.equal(week[6], '2026-12-20'); // Sunday

  const grid = getMonthGridDates('2026-12-17');
  assert.equal(grid.length, 42);
  assert.equal(grid.filter((c) => c.inMonth).length, 31);
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(shiftMonthKey('2026-01', -1), '2025-12');
});

test('computeGoalProgress handles percentages, completion, and overdue calculation', () => {
  const activeGoal: PersonalGoal = {
    id: 'g1',
    rowIndex: 2,
    title: 'Đọc 24 cuốn sách',
    category: 'Học tập',
    currentValue: 18,
    targetValue: 24,
    unit: 'cuốn',
    deadline: '2026-12-27',
    status: 'active',
    note: '',
    updatedAt: '',
  };

  const progress = computeGoalProgress(activeGoal, '2026-12-17');
  assert.equal(progress.percentage, 75);
  assert.equal(progress.remaining, 6);
  assert.equal(progress.isCompleted, false);
  assert.equal(progress.daysLeft, 10);
  assert.equal(progress.isOverdue, false);

  const overdueGoal: PersonalGoal = {
    ...activeGoal,
    deadline: '2026-12-10',
  };
  const overdueProgress = computeGoalProgress(overdueGoal, '2026-12-17');
  assert.equal(overdueProgress.isOverdue, true);
  assert.equal(overdueProgress.daysLeft, -7);
});

test('getYearWeeks generates ISO-8601 Monday-Sunday weeks for 52-week and 53-week years', () => {
  // 2026 starts on Thursday -> ISO 2026 has 53 weeks
  const weeks2026 = getYearWeeks(2026);
  assert.equal(weeks2026.length, 53);
  assert.equal(weeks2026[0].weekNumber, 1);
  assert.equal(weeks2026[0].startDate, '2025-12-29'); // Monday
  assert.equal(weeks2026[0].endDate, '2026-01-04'); // Sunday
  assert.equal(weeks2026[0].primaryMonth, 1);
  assert.equal(weeks2026[0].quarter, 1);
  assert.equal(weeks2026[52].weekNumber, 53);
  assert.equal(weeks2026[52].startDate, '2026-12-28');
  assert.equal(weeks2026[52].endDate, '2027-01-03');
  assert.equal(weeks2026[52].quarter, 4);

  // 2025 starts on Wednesday -> ISO 2025 has 52 weeks
  const weeks2025 = getYearWeeks(2025);
  assert.equal(weeks2025.length, 52);
  assert.equal(weeks2025[0].startDate, '2024-12-30');
  assert.equal(weeks2025[51].endDate, '2025-12-28');
});

test('summarizeYearWeeks aggregates tasks into weeks and detects current week', () => {
  const baseTask: Omit<CalendarTask, 'id' | 'date' | 'completed'> = {
    rowIndex: 2,
    title: 'Công việc',
    startTime: '09:00',
    endTime: '10:00',
    allDay: false,
    color: 'blue',
    priority: 'medium',
    note: '',
    updatedAt: '',
  };

  const tasks: CalendarTask[] = [
    { ...baseTask, id: 't1', date: '2026-12-15', completed: true },
    { ...baseTask, id: 't2', date: '2026-12-17', completed: false },
    { ...baseTask, id: 't3', date: '2026-01-02', completed: false },
  ];

  const overview = summarizeYearWeeks(2026, tasks, '2026-12-17');
  assert.equal(overview.totalWeeks, 53);
  assert.equal(overview.currentWeekNumber, 51);
  assert.equal(overview.totalTasks, 3);
  assert.equal(overview.completedTasks, 1);
  assert.equal(overview.busyWeeksCount, 2);

  const w51 = overview.weeks.find((w) => w.weekNumber === 51)!;
  assert.equal(w51.isCurrentWeek, true);
  assert.equal(w51.totalTasks, 2);
  assert.equal(w51.completedTasks, 1);
  assert.equal(w51.pendingTasks, 1);

  const w1 = overview.weeks[0];
  assert.equal(w1.totalTasks, 1);
  assert.equal(w1.isPastWeek, true);
});

test('computeMonthlyFinanceSummary separates Trích quỹ dự phòng from living expense breakdown', () => {
  const base: Omit<Transaction, 'id' | 'rowIndex' | 'category' | 'amount'> = {
    date: '2026-12-15',
    type: 'expense',
    note: '',
    paymentMethod: 'Chuyển khoản',
    updatedAt: '',
  };

  const txs: Transaction[] = [
    { ...base, id: '1', rowIndex: 2, category: 'Ăn uống', amount: 4_000_000 },
    { ...base, id: '2', rowIndex: 3, category: 'Trả nợ nhà', amount: 6_000_000 },
    { ...base, id: '3', rowIndex: 4, category: EMERGENCY_FUND_CATEGORY, amount: 5_000_000 },
  ];

  const summary = computeMonthlyFinanceSummary(txs, '2026-12');
  assert.equal(summary.totalExpense, 15_000_000);
  assert.equal(summary.livingExpense, 10_000_000);
  assert.equal(summary.emergencyFundContribution, 5_000_000);
  assert.equal(summary.livingExpenseCategories.length, 2);
  assert.equal(summary.livingExpenseCategories[0].category, 'Trả nợ nhà');
  assert.equal(summary.livingExpenseCategories[0].percentage, 60);
  assert.equal(summary.livingExpenseCategories[1].category, 'Ăn uống');
  assert.equal(summary.livingExpenseCategories[1].percentage, 40);
});

test('computeEmergencyFundRunway calculates multi-month essential average, thresholds, and manual override', () => {
  const mk = (id: string, date: string, category: string, amount: number): Transaction => ({
    id,
    rowIndex: 2,
    date,
    type: 'expense',
    category,
    amount,
    note: '',
    paymentMethod: 'Chuyển khoản',
    updatedAt: '',
  });

  const txs: Transaction[] = [
    // Month 1 (Nov): essential = 10M + 5M = 15M; non-essential Hưởng thụ (3M) excluded
    mk('1', '2026-11-05', 'Trả nợ nhà', 10_000_000),
    mk('2', '2026-11-12', 'Ăn uống', 5_000_000),
    mk('3', '2026-11-15', 'Hưởng thụ', 3_000_000),
    mk('4', '2026-11-20', EMERGENCY_FUND_CATEGORY, 10_000_000),
    // Month 2 (Dec): essential = 10M + 2M + 3M (legacy alias) = 15M; Học tập excluded
    mk('5', '2026-12-05', 'Trả nợ nhà', 10_000_000),
    mk('6', '2026-12-08', 'Con nhỏ', 2_000_000),
    mk('7', '2026-12-09', 'Nhà ở & Điện nước', 3_000_000),
    mk('8', '2026-12-10', 'Học tập', 4_000_000),
    mk('9', '2026-12-18', EMERGENCY_FUND_CATEGORY, 12_500_000),
  ];

  // Auto avg essential = (15M + 15M) / 2 = 15M/month
  // Contributions = 22.5M + initial 30M = 52.5M -> 52.5 / 15 = 3.5 months (warning)
  const warning = computeEmergencyFundRunway(txs, { initialBalance: 30_000_000 });
  assert.equal(warning.contributedTotal, 22_500_000);
  assert.equal(warning.currentBalance, 52_500_000);
  assert.equal(warning.essentialMonthsCount, 2);
  assert.equal(warning.autoMonthlyEssential, 15_000_000);
  assert.equal(warning.runwayMonths, 3.5);
  assert.equal(warning.status, 'warning');

  // Danger (< 3 months): initial 0 -> 22.5 / 15 = 1.5 months
  const danger = computeEmergencyFundRunway(txs, { initialBalance: 0 });
  assert.equal(danger.runwayMonths, 1.5);
  assert.equal(danger.status, 'danger');

  // Safe (>= 6 months): initial 70M -> 92.5 / 15 = 6.2 months
  const safe = computeEmergencyFundRunway(txs, { initialBalance: 70_000_000 });
  assert.equal(safe.runwayMonths, 6.2);
  assert.equal(safe.status, 'safe');
  assert.equal(safe.progressPercent, 100);

  // Manual essential override: 10M/month -> 52.5 / 10 = 5.3 months
  const manual = computeEmergencyFundRunway(txs, {
    initialBalance: 30_000_000,
    manualEssentialMonthly: 10_000_000,
    useManualEssentialMonthly: true,
  });
  assert.equal(manual.isUsingManualEssential, true);
  assert.equal(manual.effectiveMonthlyEssential, 10_000_000);
  assert.equal(manual.runwayMonths, 5.3);
  assert.equal(manual.targetFundAmount, 60_000_000);
  assert.equal(manual.amountNeededForTarget, 7_500_000);

  // Exclude fixed debt (Trả nợ nhà = 10M/mo excluded -> essential = 5M/mo -> 52.5 / 5 = 10.5 months)
  const noDebt = computeEmergencyFundRunway(txs, {
    initialBalance: 30_000_000,
    includeFixedDebtInSurvival: false,
  });
  assert.equal(noDebt.includeFixedDebtInSurvival, false);
  assert.equal(noDebt.autoMonthlyEssential, 5_000_000);
  assert.equal(noDebt.runwayMonths, 10.5);
  assert.equal(noDebt.status, 'safe');
  assert.equal(noDebt.amountNeededForTarget, 0);
});

test('STUPID lesson note codec and monthly STUPID / Chi khác >10% warnings work accurately', () => {
  const combined = combineStupidNote('Mua phụ kiện không dùng', 'Chờ 24h trước khi mua');
  assert.equal(combined, 'Mua phụ kiện không dùng | Bài học: Chờ 24h trước khi mua');
  const parsed = parseStupidNote(combined);
  assert.equal(parsed.note, 'Mua phụ kiện không dùng');
  assert.equal(parsed.lesson, 'Chờ 24h trước khi mua');

  const onlyLesson = combineStupidNote('', 'Không mua lúc khuya');
  assert.equal(onlyLesson, 'Bài học: Không mua lúc khuya');
  assert.deepEqual(parseStupidNote(onlyLesson), { note: '', lesson: 'Không mua lúc khuya' });

  const base: Omit<Transaction, 'id' | 'rowIndex' | 'category' | 'amount'> = {
    date: '2026-12-18',
    type: 'expense',
    note: '',
    paymentMethod: 'Chuyển khoản',
    updatedAt: '',
  };
  const txs: Transaction[] = [
    { ...base, id: '1', rowIndex: 2, category: 'Ăn uống (Cơ bản)', amount: 7_000_000 },
    { ...base, id: '2', rowIndex: 3, category: STUPID_CATEGORY, amount: 1_500_000 },
    { ...base, id: '3', rowIndex: 4, category: 'Chi khác', amount: 1_500_000 },
  ];
  const summary = computeMonthlyFinanceSummary(txs, '2026-12');
  assert.equal(summary.stupidTotal, 1_500_000);
  assert.equal(summary.stupidCount, 1);
  assert.equal(summary.stupidPctOfLivingExpense, 15);
  assert.equal(summary.otherExpensePctOfLivingExpense, 15);
  assert.equal(summary.isOtherExpenseWarning, true);
});

