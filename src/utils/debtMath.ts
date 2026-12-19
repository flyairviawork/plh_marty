import type { DebtRecord, DebtRepayment, DebtStatus } from '../types';

export const DEBT_REPAYMENT_CATEGORIES = [
  'Trả nợ / Lãi vay',
  'Trả góp xe',
  'Chi khác',
] as const;

export type DebtRepaymentCategory = (typeof DEBT_REPAYMENT_CATEGORIES)[number];

export interface DebtPortfolioSummary {
  totalPrincipal: number;
  totalPaid: number;
  totalRemaining: number;
  overallProgressPct: number;
  activeCount: number;
  settledCount: number;
}

export interface RepaymentPreview {
  paymentAmount: number;
  nextPaid: number;
  nextRemaining: number;
  nextProgressPct: number;
  willSettle: boolean;
  nextStatus: DebtStatus;
}

/**
 * Aggregates all loans into top-level debt KPIs (strictly separated from real income).
 */
export function computeDebtPortfolioSummary(debts: DebtRecord[]): DebtPortfolioSummary {
  let totalPrincipal = 0;
  let totalPaid = 0;
  let totalRemaining = 0;
  let activeCount = 0;
  let settledCount = 0;

  for (const debt of debts) {
    const principal = Math.max(0, debt.tongVay);
    const paid = Math.max(0, debt.daTra);
    const remaining = Math.max(0, debt.conLai);

    totalPrincipal += principal;
    totalPaid += paid;
    totalRemaining += remaining;

    if (debt.trangThai === 'Đã tất toán' || remaining <= 0) {
      settledCount += 1;
    } else {
      activeCount += 1;
    }
  }

  const denominator = totalPrincipal > 0 ? totalPrincipal : totalPaid + totalRemaining;
  const overallProgressPct =
    denominator > 0
      ? Math.min(100, Math.max(0, Math.round((totalPaid / denominator) * 1000) / 10))
      : 0;

  return {
    totalPrincipal,
    totalPaid,
    totalRemaining,
    overallProgressPct,
    activeCount,
    settledCount,
  };
}

/**
 * Computes the exact preview and post-repayment loan state for a given payment amount.
 */
export function computeRepaymentPreview(
  debt: Pick<DebtRecord, 'tongVay' | 'daTra' | 'conLai'>,
  rawPaymentAmount: number
): RepaymentPreview {
  const paymentAmount = Number.isFinite(rawPaymentAmount)
    ? Math.max(0, Math.round(rawPaymentAmount))
    : 0;

  const currentPaid = Math.max(0, Math.round(debt.daTra));
  const currentRemaining = Math.max(0, Math.round(debt.conLai));
  const nextPaid = currentPaid + paymentAmount;
  const nextRemaining = Math.max(0, currentRemaining - paymentAmount);
  const willSettle = nextRemaining <= 0;
  const nextStatus: DebtStatus = willSettle ? 'Đã tất toán' : 'Đang trả';

  const denom = Math.max(debt.tongVay, nextPaid + nextRemaining);
  const nextProgressPct =
    denom > 0 ? Math.min(100, Math.max(0, Math.round((nextPaid / denom) * 1000) / 10)) : 0;

  return {
    paymentAmount,
    nextPaid,
    nextRemaining,
    nextProgressPct,
    willSettle,
    nextStatus,
  };
}

/**
 * Computes individual loan repayment percentage (0–100, 1 decimal).
 */
export function computeLoanProgressPct(debt: Pick<DebtRecord, 'tongVay' | 'daTra' | 'conLai'>): number {
  const denom = Math.max(debt.tongVay, debt.daTra + debt.conLai);
  if (denom <= 0) return debt.conLai <= 0 ? 100 : 0;
  return Math.min(100, Math.max(0, Math.round((Math.max(0, debt.daTra) / denom) * 1000) / 10));
}

/**
 * Suggests the best default ThuChi expense category based on the loan name.
 */
export function suggestDebtExpenseCategory(tenKhoanVay: string): DebtRepaymentCategory {
  const lower = tenKhoanVay.toLowerCase();
  if (
    lower.includes('xe') ||
    lower.includes('ô tô') ||
    lower.includes('oto') ||
    lower.includes('mô tô') ||
    lower.includes('sh')
  ) {
    return 'Trả góp xe';
  }
  if (
    lower.includes('nhà') ||
    lower.includes('đất') ||
    lower.includes('chung cư') ||
    lower.includes('căn hộ') ||
    lower.includes('bds') ||
    lower.includes('bất động sản') ||
    lower.includes('lãi') ||
    lower.includes('ngân hàng')
  ) {
    return 'Trả nợ / Lãi vay';
  }
  return 'Chi khác';
}

/**
 * Returns repayment history for a loan sorted newest first.
 */
export function getRepaymentsForDebt(
  repayments: DebtRepayment[],
  debtId: string
): DebtRepayment[] {
  return repayments
    .filter((r) => r.vayId === debtId)
    .sort((a, b) => b.ngayTra.localeCompare(a.ngayTra) || b.rowIndex - a.rowIndex);
}
