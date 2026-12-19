import type { Transaction } from '../types';
import {
  EMERGENCY_FUND_CATEGORY,
  EXPENSE_CATEGORIES,
  computeEmergencyFundRunway,
  isEmergencyFundCategory,
  isEssentialExpenseCategory,
  isFamilyEssentialCategory,
  isFixedDebtCategory,
  isFlexibleGrowthCategory,
  isOtherExpenseCategory,
  isStupidCategory,
  type EmergencyFundOptions,
  type ExpenseBlockId,
  type RunwayStatus,
} from './domainMath';

export type { ExpenseBlockId };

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
  isStupid: boolean;
  isOtherWarning: boolean;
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
  stupidTotal: number;
  stupidCount: number;
  stupidPctOfLivingExpense: number;
  otherExpensePctOfLivingExpense: number;
  isOtherExpenseWarning: boolean; // true when Chi khác > 10% living expense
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
  includeFixedDebtInSurvival: boolean;
  targetMonths: number;
  targetFundAmount: number;
  amountNeededForTarget: number;
  runwayMonths: number | null;
  runwayStatus: RunwayStatus;
  runwayProgressPct: number;
  monthlySeries: MonthlyTrendPoint[];
  expenseBlocks: ExpenseBlockBreakdown[];
  categoryRankings: YearlyCategoryRankRow[];
  stupidTransactions: Transaction[];
  insights: YearlyFinancialInsights;
}

/**
 * Classifies an expense category into one of the 4 standardized family financial blocks:
 * 1. fixed_debt (Khối 1 - Nợ cố định)
 * 2. family_essential (Khối 2 - Thiết yếu gia đình)
 * 3. flexible_growth (Khối 3 - Linh hoạt & Phát triển)
 * 4. warning_other (Khối 4 - Cảnh báo & Khác: STUPID + Chi khác + uncategorized)
 * Plus separate `emergency_fund` (Trích quỹ dự phòng).
 * Backward-compatible with all legacy categories.
 */
export function classifyExpenseBlock(category: string): ExpenseBlockId | 'emergency_fund' {
  if (isEmergencyFundCategory(category)) {
    return 'emergency_fund';
  }
  if (isFixedDebtCategory(category)) {
    return 'fixed_debt';
  }
  if (isFamilyEssentialCategory(category)) {
    return 'family_essential';
  }
  if (isFlexibleGrowthCategory(category)) {
    return 'flexible_growth';
  }
  return 'warning_other';
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Aggregates all transactions for a given calendar year (T1..T12) into KPIs,
 * monthly cashflow series, 4-block structure, category rankings, Runway, STUPID tracker, and automated insights.
 */
export function computeYearlyFinanceSummary(
  transactions: Transaction[],
  year: number,
  emergencyOptions: EmergencyFundOptions = {}
): YearlyFinanceSummary {
  const yearPrefix = `${year}-`;
  const targetMonths = Math.max(1, emergencyOptions.targetMonths ?? 6);
  const includeFixedDebtInSurvival = emergencyOptions.includeFixedDebtInSurvival ?? true;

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
    flexible_growth: 0,
    warning_other: 0,
  };

  // Seed all official expense categories so the ranking table displays the full standardized list cleanly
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
  let stupidTotal = 0;
  let otherExpenseTotal = 0;
  const yearlyEssentialMonths = new Set<number>();
  const stupidTransactions: Transaction[] = [];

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

      if (isStupidCategory(catKey)) {
        stupidTotal += tx.amount;
        stupidTransactions.push(tx);
      } else if (isOtherExpenseCategory(catKey)) {
        otherExpenseTotal += tx.amount;
      }

      if (isEssentialExpenseCategory(catKey, includeFixedDebtInSurvival)) {
        yearlyEssentialTotal += tx.amount;
        yearlyEssentialMonths.add(monthNum);
      }
    }
  }

  stupidTransactions.sort((a, b) => b.date.localeCompare(a.date) || b.rowIndex - a.rowIndex);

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

  // All-time cumulative Emergency Fund balance + essential survival burn rate in selected year
  const allTimeRunway = computeEmergencyFundRunway(transactions, {
    ...emergencyOptions,
    includeFixedDebtInSurvival,
  });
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
  let targetFundAmount = 0;
  let amountNeededForTarget = 0;

  if (effectiveMonthlyEssential > 0) {
    targetFundAmount = Math.round(effectiveMonthlyEssential * targetMonths);
    amountNeededForTarget = Math.max(0, targetFundAmount - cumulativeEmergencyFund);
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
      label: 'Khối 1 · Nợ cố định',
      subtitle: 'Trả góp xe, Trả nợ / Lãi vay',
      colorHex: '#e11d48', // rose-600
    },
    {
      id: 'family_essential',
      label: 'Khối 2 · Thiết yếu gia đình',
      subtitle: 'Nhà & Điện nước, Ăn uống (Cơ bản), Xe & Đi lại, Con nhỏ, Y tế & Bảo hiểm',
      colorHex: '#2563eb', // blue-600
    },
    {
      id: 'flexible_growth',
      label: 'Khối 3 · Linh hoạt & Phát triển',
      subtitle: 'Phát triển & Học tập, Hưởng thụ & Cà phê, Gia đình & Hiếu hỉ',
      colorHex: '#f59e0b', // amber-500
    },
    {
      id: 'warning_other',
      label: 'Khối 4 · Cảnh báo & Khác',
      subtitle: 'STUPID (Chi ngu), Chi khác',
      colorHex: '#ea580c', // orange-600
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

  // Ranking table for all standardized expense categories (+ any legacy category with > 0 spending)
  const categoryRankings: YearlyCategoryRankRow[] = Array.from(categoryStats.entries())
    .map(([category, info]) => {
      const denom = info.isEmergencyFund
        ? totalIncome > 0
          ? totalIncome
          : totalLivingExpense + yearlyEmergencyContribution
        : totalLivingExpense;
      const pctShare = denom > 0 ? round1((info.amount / denom) * 100) : 0;
      const isStupid = isStupidCategory(category);
      const isOtherWarning = isOtherExpenseCategory(category) && pctShare > 10;
      return {
        category,
        totalAmount: info.amount,
        monthlyAverage: hasData ? Math.round(info.amount / avgDivisor) : 0,
        pctShare,
        isEmergencyFund: info.isEmergencyFund,
        isStupid,
        isOtherWarning,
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

  const stupidPctOfLivingExpense =
    totalLivingExpense > 0 ? round1((stupidTotal / totalLivingExpense) * 100) : 0;
  const otherExpensePctOfLivingExpense =
    totalLivingExpense > 0 ? round1((otherExpenseTotal / totalLivingExpense) * 100) : 0;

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
    includeFixedDebtInSurvival,
    targetMonths,
    targetFundAmount,
    amountNeededForTarget,
    runwayMonths,
    runwayStatus,
    runwayProgressPct,
    monthlySeries,
    expenseBlocks,
    categoryRankings,
    stupidTransactions,
    insights: {
      highestExpenseMonth,
      highestIncomeMonth,
      topExpenseCategory,
      fixedDebtAmount,
      fixedDebtToIncomePct,
      isFixedDebtWarning,
      stupidTotal,
      stupidCount: stupidTransactions.length,
      stupidPctOfLivingExpense,
      otherExpensePctOfLivingExpense,
      isOtherExpenseWarning: otherExpensePctOfLivingExpense > 10,
    },
  };
}

export { EMERGENCY_FUND_CATEGORY };
