import test from 'node:test';
import assert from 'node:assert/strict';
import type { Transaction } from '../types';
import {
  EMERGENCY_FUND_CATEGORY,
  classifyExpenseBlock,
  computeYearlyFinanceSummary,
} from './yearlyFinance';

function mkTx(
  id: string,
  date: string,
  type: 'income' | 'expense',
  category: string,
  amount: number
): Transaction {
  return {
    id,
    rowIndex: 2,
    date,
    type,
    category,
    amount,
    note: '',
    paymentMethod: 'Chuyển khoản',
    updatedAt: '',
  };
}

test('classifyExpenseBlock maps standardized 4-block family categories and legacy aliases accurately', () => {
  assert.equal(classifyExpenseBlock('Trả góp xe'), 'fixed_debt');
  assert.equal(classifyExpenseBlock('Trả nợ / Lãi vay'), 'fixed_debt');
  assert.equal(classifyExpenseBlock('Trả nợ nhà'), 'fixed_debt');

  assert.equal(classifyExpenseBlock('Nhà & Điện nước'), 'family_essential');
  assert.equal(classifyExpenseBlock('Nhà ở & Điện nước'), 'family_essential');
  assert.equal(classifyExpenseBlock('Ăn uống (Cơ bản)'), 'family_essential');
  assert.equal(classifyExpenseBlock('Ăn uống'), 'family_essential');
  assert.equal(classifyExpenseBlock('Xe & Đi lại'), 'family_essential');
  assert.equal(classifyExpenseBlock('Con nhỏ'), 'family_essential');
  assert.equal(classifyExpenseBlock('Y tế & Bảo hiểm'), 'family_essential');

  assert.equal(classifyExpenseBlock('Phát triển & Học tập'), 'flexible_growth');
  assert.equal(classifyExpenseBlock('Học tập'), 'flexible_growth');
  assert.equal(classifyExpenseBlock('Hưởng thụ & Cà phê'), 'flexible_growth');
  assert.equal(classifyExpenseBlock('Hưởng thụ'), 'flexible_growth');
  assert.equal(classifyExpenseBlock('Gia đình & Hiếu hỉ'), 'flexible_growth');
  assert.equal(classifyExpenseBlock('Gia đình'), 'flexible_growth');

  assert.equal(classifyExpenseBlock('STUPID (Chi ngu)'), 'warning_other');
  assert.equal(classifyExpenseBlock('STUPID'), 'warning_other');
  assert.equal(classifyExpenseBlock('Chi khác'), 'warning_other');
  assert.equal(classifyExpenseBlock('Mua sắm'), 'warning_other');

  assert.equal(classifyExpenseBlock(EMERGENCY_FUND_CATEGORY), 'emergency_fund');
});

test('computeYearlyFinanceSummary calculates KPIs, 4 blocks, runway toggle, STUPID damage, and Chi khác >10% warning', () => {
  const txs: Transaction[] = [
    // Prior year emergency contribution (counts in cumulative Emergency Fund, NOT in 2026 KPIs)
    mkTx('p1', '2025-11-10', 'expense', EMERGENCY_FUND_CATEGORY, 20_000_000),
    // 2026 Month 1: Income 40M, Debt 18M, Essential 10M, Flexible 4M, Reserve 5M
    mkTx('1', '2026-01-05', 'income', 'Lương / Thu nhập chính', 40_000_000),
    mkTx('2', '2026-01-06', 'expense', 'Trả nợ / Lãi vay', 12_000_000),
    mkTx('3', '2026-01-07', 'expense', 'Trả góp xe', 6_000_000),
    mkTx('4', '2026-01-10', 'expense', 'Ăn uống (Cơ bản)', 6_000_000),
    mkTx('5', '2026-01-12', 'expense', 'Con nhỏ', 4_000_000),
    mkTx('6', '2026-01-15', 'expense', 'Phát triển & Học tập', 2_000_000),
    mkTx('7', '2026-01-20', 'expense', 'Hưởng thụ & Cà phê', 2_000_000),
    mkTx('8', '2026-01-25', 'expense', EMERGENCY_FUND_CATEGORY, 5_000_000),
    // 2026 Month 2: Income 60M, Debt 18M, Essential 10M, STUPID 3M, Chi khác 9M, Reserve 5M
    mkTx('9', '2026-02-05', 'income', 'Lương / Thu nhập chính', 40_000_000),
    mkTx('10', '2026-02-10', 'income', 'Thưởng / Phụ cấp / Làm thêm', 20_000_000),
    mkTx('11', '2026-02-06', 'expense', 'Trả nợ / Lãi vay', 12_000_000),
    mkTx('12', '2026-02-07', 'expense', 'Trả góp xe', 6_000_000),
    mkTx('13', '2026-02-11', 'expense', 'Nhà & Điện nước', 4_000_000),
    mkTx('14', '2026-02-12', 'expense', 'Ăn uống (Cơ bản)', 6_000_000),
    mkTx('15', '2026-02-17', 'expense', 'STUPID (Chi ngu)', 3_000_000),
    mkTx('16', '2026-02-18', 'expense', 'Chi khác', 9_000_000),
    mkTx('17', '2026-02-25', 'expense', EMERGENCY_FUND_CATEGORY, 5_000_000),
  ];

  const summary = computeYearlyFinanceSummary(txs, 2026, {
    initialBalance: 26_000_000,
    includeFixedDebtInSurvival: true,
  });

  assert.equal(summary.hasData, true);
  assert.equal(summary.activeMonthsCount, 2);
  // Total income = 100M, Living expense = 32M + 40M = 72M (excludes 10M reserve)
  assert.equal(summary.totalIncome, 100_000_000);
  assert.equal(summary.avgMonthlyIncome, 50_000_000);
  assert.equal(summary.totalLivingExpense, 72_000_000);
  assert.equal(summary.avgMonthlyLivingExpense, 36_000_000);
  assert.equal(summary.yearlyEmergencyContribution, 10_000_000);
  assert.equal(summary.netSavings, 28_000_000);
  assert.equal(summary.savingsRatePct, 28);

  // Cumulative Emergency Fund = 26M initial + 20M (2025) + 10M (2026) = 56M
  // 2026 monthly essential (with debt) = (28M + 28M) / 2 = 28M/mo -> Runway = 56 / 28 = 2.0 months (danger)
  // Target 6 months = 168M -> Needed = 112M
  assert.equal(summary.cumulativeEmergencyFund, 56_000_000);
  assert.equal(summary.yearlyMonthlyEssential, 28_000_000);
  assert.equal(summary.runwayMonths, 2.0);
  assert.equal(summary.runwayStatus, 'danger');
  assert.equal(summary.targetFundAmount, 168_000_000);
  assert.equal(summary.amountNeededForTarget, 112_000_000);

  // Without fixed debt: essential = (10M + 10M) / 2 = 10M/mo -> Runway = 56 / 10 = 5.6 months (warning)
  const noDebtSummary = computeYearlyFinanceSummary(txs, 2026, {
    initialBalance: 26_000_000,
    includeFixedDebtInSurvival: false,
  });
  assert.equal(noDebtSummary.yearlyMonthlyEssential, 10_000_000);
  assert.equal(noDebtSummary.runwayMonths, 5.6);
  assert.equal(noDebtSummary.runwayStatus, 'warning');
  assert.equal(noDebtSummary.amountNeededForTarget, 4_000_000);

  // 4 blocks check: fixed_debt = 36M (36% of income -> warning), family_essential = 20M, flexible_growth = 4M, warning_other = 12M
  const fixedDebt = summary.expenseBlocks.find((b) => b.id === 'fixed_debt')!;
  const flexGrowth = summary.expenseBlocks.find((b) => b.id === 'flexible_growth')!;
  const warnOther = summary.expenseBlocks.find((b) => b.id === 'warning_other')!;
  assert.equal(fixedDebt.amount, 36_000_000);
  assert.equal(fixedDebt.pctOfIncome, 36);
  assert.equal(flexGrowth.amount, 4_000_000);
  assert.equal(warnOther.amount, 12_000_000);
  assert.equal(summary.insights.isFixedDebtWarning, true);

  // STUPID damage & Chi khác > 10% warning (9M / 72M = 12.5%)
  assert.equal(summary.insights.stupidTotal, 3_000_000);
  assert.equal(summary.insights.stupidCount, 1);
  assert.equal(summary.insights.stupidPctOfLivingExpense, 4.2);
  assert.equal(summary.stupidTransactions.length, 1);
  assert.equal(summary.insights.otherExpensePctOfLivingExpense, 12.5);
  assert.equal(summary.insights.isOtherExpenseWarning, true);

  // Category ranking rows carry warning badges
  const otherRow = summary.categoryRankings.find((r) => r.category === 'Chi khác')!;
  const stupidRow = summary.categoryRankings.find((r) => r.category === 'STUPID (Chi ngu)')!;
  assert.equal(otherRow.isOtherWarning, true);
  assert.equal(stupidRow.isStupid, true);

  // Insights check
  assert.equal(summary.insights.highestIncomeMonth?.month, 2);
  assert.equal(summary.insights.highestIncomeMonth?.amount, 60_000_000);
  assert.equal(summary.insights.topExpenseCategory?.category, 'Trả nợ / Lãi vay');
  assert.equal(summary.insights.topExpenseCategory?.amount, 24_000_000);

  // All 13 standardized expense categories present and sorted descending
  assert.equal(summary.categoryRankings.length, 13);
  assert.equal(summary.categoryRankings[0].category, 'Trả nợ / Lãi vay');
});

test('computeYearlyFinanceSummary handles empty year cleanly without NaN', () => {
  const summary = computeYearlyFinanceSummary([], 2026);
  assert.equal(summary.hasData, false);
  assert.equal(summary.totalIncome, 0);
  assert.equal(summary.totalLivingExpense, 0);
  assert.equal(summary.savingsRatePct, null);
  assert.equal(summary.runwayMonths, null);
  assert.equal(summary.insights.isFixedDebtWarning, false);
  assert.equal(summary.insights.stupidTotal, 0);
  assert.equal(summary.insights.isOtherExpenseWarning, false);
  assert.equal(summary.monthlySeries.length, 12);
  assert.equal(summary.categoryRankings.length, 13);
});
