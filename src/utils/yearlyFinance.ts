import type { Transaction } from '../types';
import {
  EMERGENCY_FUND_CATEGORY,
  EXPENSE_CATEGORIES,
  computeEmergencyFundRunway,
  isEmergencyFundCategory,
  isEssentialExpenseCategory,
  type EmergencyFundOptions,
  type RunwayStatus,
} from './domainMath';

export type ExpenseBlockId = 'fixed_debt' | 'family_essential' | 'growth_obligation' | 'flexible_other';

export interface MonthlyTrendPoint {
  month: number; // 1..12
  monthKey: string; // YYYY-MM
  label: string; // T1..T12
  income: number;
  livingExpense: number;
  emergencyContribution: number;
  totalOutflow: number;
  netCashflow: number; // income - livingExpense
  transactionCount: number;
}

export interface ExpenseBlockBreakdown {
  id: ExpenseBlockId;
  label: string;
  subtitle: string;
  colorHex: string;
  amount: number;
  pctOfExpense: number;
  pctOfIncome: number | null;
}

export interface YearlyCategoryRankRow {
  category: string;
  totalAmount: number;
  monthlyAverage: number;
  pctShare: number;
  isEmergencyFund: boolean;
  blockId: ExpenseBlockId | 'emergency_fund';
  transactionCount: number;
}

export interface YearlyFinancialInsights {
  highestExpenseMonth: { month: number; amount: number } | null;
  highestIncomeMonth: { month: number; amount: number } | null;
  topExpenseCategory: { category: string; amount: number; pctOfLivingExpense: number } | null;
  fixedDebtAmount: number;
  fixedDebtToIncomePct: number | null;
  isFixedDebtWarning: boolean; // true when fixedDebt / totalIncome > 35%
}

export interface YearlyFinanceSummary {
  year: number;
  hasData: boolean;
  activeMonthsCount: number;
  totalIncome: number;
  avgMonthlyIncome: number;
  totalLivingExpense: number;
  avgMonthlyLivingExpense: number;
  yearlyEmergencyContribution: number;
  netSavings: number; // totalIncome - totalLivingExpense
  savingsRatePct: number | null; // (totalIncome - totalLivingExpense) / totalIncome * 100
  cumulativeEmergencyFund: number;
  yearlyMonthlyEssential: number;
  yearlyEssentialMonthsCount: number;
  effectiveMonthlyEssential: number;
  isUsingManualEssential: boolean;
  runwayMonths: number | null;
  runwayStatus: RunwayStatus;
  runwayProgressPct: number;
  monthlySeries: MonthlyTrendPoint[];
  expenseBlocks: ExpenseBlockBreakdown[];
  categoryRankings: YearlyCategoryRankRow[];
  insights: YearlyFinancialInsights;
}

const FIXED_DEBT_SET = new Set(['trả nợ nhà', 'trả góp xe']);
const GROWTH_OBLIGATION_SET = new Set(['học tập', 'gia đình']);

/**
 * Classifies an expense category into one of the 4 macro financial health blocks.
 * Backward-compatible with legacy categories (e.g., "Nhà ở & Điện nước", "Đi lại", "Sức khỏe", "Mua sắm").
 */
export function classifyExpenseBlock(category: string): ExpenseBlockId | 'emergency_fund' {
  if (isEmergencyFundCategory(category)) {
    return 'emergency_fund';
  }
  const normalized = category.trim().toLowerCase();
  if (FIXED_DEBT_SET.has(normalized)) {
    return 'fixed_debt';
  }
  if (isEssentialExpenseCategory(category)) {
    return 'family_essential';
  }
  if (GROWTH_OBLIGATION_SET.has(normalized)) {
    return 'growth_obligation';
  }
  return 'flexible_other';
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Aggregates all transactions for a given calendar year (T1..T12) into KPIs,
 * monthly cashflow series, 4-block structure, 12-category rankings, Runway, and automated insights.
 */
export function computeYearlyFinanceSummary(
  transactions: Transaction[],
  year: number,
  emergencyOptions: EmergencyFundOptions = {}
): YearlyFinanceSummary {
  const yearPrefix = `${year}-`;
  const targetMonths = Math.max(1, emergencyOptions.targetMonths ?? 6);

  const monthlySeries: MonthlyTrendPoint[] = Array.from({ length: 12 }, (_, idx) => {
    const month = idx + 1;
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    return {
      month,
      monthKey,
      label: `T${month}`,
      income: 0,
      livingExpense: 0,
      emergencyContribution: 0,
      totalOutflow: 0,
      netCashflow: 0,
      transactionCount: 0,
    };
  });

  const blockTotals: Record<ExpenseBlockId, number> = {
    fixed_debt: 0,
    family_essential: 0,
    growth_obligation: 0,
    flexible_other: 0,
  };

  // Seed all 12 official expense categories so the ranking table always displays all 12 cleanly
  const categoryStats = new Map<
    string,
    { amount: number; count: number; isEmergencyFund: boolean; blockId: ExpenseBlockId | 'emergency_fund' }
  >();
  for (const cat of EXPENSE_CATEGORIES) {
    categoryStats.set(cat, {
      amount: 0,
      count: 0,
      isEmergencyFund: isEmergencyFundCategory(cat),
      blockId: classifyExpenseBlock(cat),
    });
  }

  let totalIncome = 0;
  let totalLivingExpense = 0;
  let yearlyEmergencyContribution = 0;
  let yearlyEssentialTotal = 0;
  const yearlyEssentialMonths = new Set<number>();

  for (const tx of transactions) {
    if (!tx.date.startsWith(yearPrefix)) continue;
    const monthNum = Number(tx.date.slice(5, 7));
    if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) continue;

    const point = monthlySeries[monthNum - 1];
    point.transactionCount += 1;

    if (tx.type === 'income') {
      totalIncome += tx.amount;
      point.income += tx.amount;
      continue;
    }

    point.totalOutflow += tx.amount;

    const catKey = tx.category.trim() || 'Chi khác';
    const blockId = classifyExpenseBlock(catKey);
    const existingCat = categoryStats.get(catKey) ?? {
      amount: 0,
      count: 0,
      isEmergencyFund: blockId === 'emergency_fund',
      blockId,
    };
    existingCat.amount += tx.amount;
    existingCat.count += 1;
    categoryStats.set(catKey, existingCat);

    if (blockId === 'emergency_fund') {
      yearlyEmergencyContribution += tx.amount;
      point.emergencyContribution += tx.amount;
    } else {
      totalLivingExpense += tx.amount;
      point.livingExpense += tx.amount;
      blockTotals[blockId] += tx.amount;

      if (isEssentialExpenseCategory(catKey)) {
        yearlyEssentialTotal += tx.amount;
        yearlyEssentialMonths.add(monthNum);
      }
    }
  }

  let activeMonthsCount = 0;
  for (const point of monthlySeries) {
    point.netCashflow = point.income - point.livingExpense;
    if (point.transactionCount > 0) {
      activeMonthsCount += 1;
    }
  }

  const hasData = activeMonthsCount > 0;
  const avgDivisor = activeMonthsCount > 0 ? activeMonthsCount : 12;
  const avgMonthlyIncome = hasData ? Math.round(totalIncome / avgDivisor) : 0;
  const avgMonthlyLivingExpense = hasData ? Math.round(totalLivingExpense / avgDivisor) : 0;
  const netSavings = totalIncome - totalLivingExpense;
  const savingsRatePct =
    totalIncome > 0 ? round1(((totalIncome - totalLivingExpense) / totalIncome) * 100) : null;

  // All-time cumulative Emergency Fund balance + 12-month essential burn rate in selected year
  const allTimeRunway = computeEmergencyFundRunway(transactions, emergencyOptions);
  const cumulativeEmergencyFund = allTimeRunway.currentBalance;
  const yearlyEssentialMonthsCount = yearlyEssentialMonths.size;
  const yearlyMonthlyEssential =
    yearlyEssentialMonthsCount > 0
      ? Math.round(yearlyEssentialTotal / yearlyEssentialMonthsCount)
      : 0;

  const manualEssential = Math.max(0, Math.round(emergencyOptions.manualEssentialMonthly ?? 0));
  const isUsingManualEssential = Boolean(
    emergencyOptions.useManualEssentialMonthly && manualEssential > 0
  );
  const effectiveMonthlyEssential = isUsingManualEssential
    ? manualEssential
    : yearlyMonthlyEssential > 0
    ? yearlyMonthlyEssential
    : allTimeRunway.autoMonthlyEssential;

  let runwayMonths: number | null = null;
  let runwayStatus: RunwayStatus = 'unset';
  let runwayProgressPct = 0;

  if (effectiveMonthlyEssential > 0) {
    runwayMonths = round1(cumulativeEmergencyFund / effectiveMonthlyEssential);
    runwayProgressPct = Math.min(100, Math.max(0, Math.round((runwayMonths / targetMonths) * 100)));
    runwayStatus =
      runwayMonths >= targetMonths ? 'safe' : runwayMonths >= 3 ? 'warning' : 'danger';
  }

  const blockMeta: Array<{
    id: ExpenseBlockId;
    label: string;
    subtitle: string;
    colorHex: string;
  }> = [
    {
      id: 'fixed_debt',
      label: 'Nợ cố định',
      subtitle: 'Trả nợ nhà, Trả góp xe',
      colorHex: '#e11d48', // rose-600
    },
    {
      id: 'family_essential',
      label: 'Thiết yếu gia đình',
      subtitle: 'Con nhỏ, Nhà & Điện nước, Ăn uống, Xe & Đi lại, Y tế & Bảo hiểm',
      colorHex: '#2563eb', // blue-600
    },
    {
      id: 'growth_obligation',
      label: 'Phát triển & Nghĩa vụ',
      subtitle: 'Học tập, Gia đình',
      colorHex: '#f59e0b', // amber-500
    },
    {
      id: 'flexible_other',
      label: 'Linh hoạt & Khác',
      subtitle: 'Hưởng thụ, Chi khác',
      colorHex: '#64748b', // slate-500
    },
  ];

  const expenseBlocks: ExpenseBlockBreakdown[] = blockMeta.map((meta) => {
    const amount = blockTotals[meta.id];
    return {
      ...meta,
      amount,
      pctOfExpense: totalLivingExpense > 0 ? round1((amount / totalLivingExpense) * 100) : 0,
      pctOfIncome: totalIncome > 0 ? round1((amount / totalIncome) * 100) : null,
    };
  });

  // Ranking table for all 12 expense categories (+ any legacy category with > 0 spending)
  const categoryRankings: YearlyCategoryRankRow[] = Array.from(categoryStats.entries())
    .map(([category, info]) => {
      const denom = info.isEmergencyFund
        ? totalIncome > 0
          ? totalIncome
          : totalLivingExpense + yearlyEmergencyContribution
        : totalLivingExpense;
      return {
        category,
        totalAmount: info.amount,
        monthlyAverage: hasData ? Math.round(info.amount / avgDivisor) : 0,
        pctShare: denom > 0 ? round1((info.amount / denom) * 100) : 0,
        isEmergencyFund: info.isEmergencyFund,
        blockId: info.blockId,
        transactionCount: info.count,
      };
    })
    .sort((a, b) => b.totalAmount - a.totalAmount || a.category.localeCompare(b.category, 'vi'));

  // Automated Financial Health Insights
  let highestExpenseMonth: { month: number; amount: number } | null = null;
  let highestIncomeMonth: { month: number; amount: number } | null = null;
  for (const point of monthlySeries) {
    if (
      point.livingExpense > 0 &&
      (!highestExpenseMonth || point.livingExpense > highestExpenseMonth.amount)
    ) {
      highestExpenseMonth = { month: point.month, amount: point.livingExpense };
    }
    if (
      point.income > 0 &&
      (!highestIncomeMonth || point.income > highestIncomeMonth.amount)
    ) {
      highestIncomeMonth = { month: point.month, amount: point.income };
    }
  }

  const topLivingCategoryRow = categoryRankings.find(
    (row) => !row.isEmergencyFund && row.totalAmount > 0
  );
  const topExpenseCategory = topLivingCategoryRow
    ? {
        category: topLivingCategoryRow.category,
        amount: topLivingCategoryRow.totalAmount,
        pctOfLivingExpense: topLivingCategoryRow.pctShare,
      }
    : null;

  const fixedDebtAmount = blockTotals.fixed_debt;
  const fixedDebtToIncomePct =
    totalIncome > 0 ? round1((fixedDebtAmount / totalIncome) * 100) : null;
  const isFixedDebtWarning = fixedDebtToIncomePct !== null && fixedDebtToIncomePct > 35;

  return {
    year,
    hasData,
    activeMonthsCount,
    totalIncome,
    avgMonthlyIncome,
    totalLivingExpense,
    avgMonthlyLivingExpense,
    yearlyEmergencyContribution,
    netSavings,
    savingsRatePct,
    cumulativeEmergencyFund,
    yearlyMonthlyEssential,
    yearlyEssentialMonthsCount,
    effectiveMonthlyEssential,
    isUsingManualEssential,
    runwayMonths,
    runwayStatus,
    runwayProgressPct,
    monthlySeries,
    expenseBlocks,
    categoryRankings,
    insights: {
      highestExpenseMonth,
      highestIncomeMonth,
      topExpenseCategory,
      fixedDebtAmount,
      fixedDebtToIncomePct,
      isFixedDebtWarning,
    },
  };
}

export { EMERGENCY_FUND_CATEGORY };
