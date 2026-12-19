import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import type { Transaction } from '../types';
import type { MonthlyTrendPoint, YearlyFinanceSummary } from '../utils/yearlyFinance';
import { formatVnd, parseStupidNote } from '../utils/domainMath';
import { BottomSheet } from './BottomSheet';
import { NsIcon, getCategoryIconName } from './NsIcon';
import { RunwayHeroBanner } from './RunwayHeroBanner';

interface YearlyFinanceOverviewProps {
  summary: YearlyFinanceSummary;
  isLoading: boolean;
  includeFixedDebtInSurvival: boolean;
  onToggleIncludeFixedDebt: (next: boolean) => void;
  onSelectMonth: (monthKey: string) => void;
  onFilterStupidInMonth?: (monthKey: string) => void;
  onEditTransaction?: (tx: Transaction) => void;
  onOpenEmergencySettings: () => void;
  onOpenCreateTransaction: () => void;
}

function formatCompactVndAxis(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}tỷ`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}tr`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)}k`;
  }
  return `${sign}${Math.round(abs)}`;
}

export function YearlyFinanceOverview({
  summary,
  isLoading,
  includeFixedDebtInSurvival,
  onToggleIncludeFixedDebt,
  onSelectMonth,
  onFilterStupidInMonth,
  onEditTransaction,
  onOpenEmergencySettings,
  onOpenCreateTransaction,
}: YearlyFinanceOverviewProps) {
  const defaultFocusMonth = useMemo(() => {
    const withData = [...summary.monthlySeries].reverse().find((m) => m.transactionCount > 0);
    return withData?.month ?? new Date().getMonth() + 1;
  }, [summary.monthlySeries]);

  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [stupidListOpen, setStupidListOpen] = useState(false);

  const activeMonthNum = hoveredMonth ?? selectedMonth ?? defaultFocusMonth;
  const activePoint: MonthlyTrendPoint =
    summary.monthlySeries[activeMonthNum - 1] ?? summary.monthlySeries[0];

  // --- SVG Chart 1: 12-Month Grouped Bar (Income vs Living Expense) + Net Cashflow Trend Line ---
  const chartGeometry = useMemo(() => {
    const width = 720;
    const height = 248;
    const padLeft = 46;
    const padRight = 14;
    const padTop = 18;
    const padBottom = 30;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    let maxPos = 0;
    let minNeg = 0;
    for (const pt of summary.monthlySeries) {
      maxPos = Math.max(maxPos, pt.income, pt.livingExpense, pt.netCashflow);
      minNeg = Math.min(minNeg, pt.netCashflow);
    }
    if (maxPos === 0 && minNeg === 0) {
      maxPos = 10_000_000;
    }

    const topVal = maxPos * 1.12;
    const bottomVal = minNeg < 0 ? minNeg * 1.18 : 0;
    const range = Math.max(1, topVal - bottomVal);

    const yFor = (val: number) => padTop + ((topVal - val) / range) * plotH;
    const zeroY = yFor(0);

    const tickValues: number[] = [];
    const positiveSteps = 3;
    for (let i = 0; i <= positiveSteps; i++) {
      tickValues.push((topVal / positiveSteps) * i);
    }
    if (bottomVal < 0) {
      tickValues.unshift(bottomVal);
    }

    const slotW = plotW / 12;
    const barW = Math.min(16, Math.max(8, slotW * 0.28));
    const barGap = 3;

    const bars = summary.monthlySeries.map((pt, idx) => {
      const cx = padLeft + slotW * idx + slotW / 2;
      const incomeTop = yFor(pt.income);
      const incomeH = Math.max(pt.income > 0 ? 2 : 0, zeroY - incomeTop);
      const expTop = yFor(pt.livingExpense);
      const expH = Math.max(pt.livingExpense > 0 ? 2 : 0, zeroY - expTop);
      const netY = yFor(pt.netCashflow);

      return {
        point: pt,
        slotX: padLeft + slotW * idx,
        slotW,
        cx,
        incomeX: cx - barW - barGap / 2,
        incomeY: incomeTop,
        incomeH,
        expX: cx + barGap / 2,
        expY: expTop,
        expH,
        barW,
        netY,
      };
    });

    const linePath = bars
      .map((b, i) => `${i === 0 ? 'M' : 'L'} ${b.cx.toFixed(1)} ${b.netY.toFixed(1)}`)
      .join(' ');

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      zeroY,
      yFor,
      tickValues,
      bars,
      linePath,
    };
  }, [summary.monthlySeries]);

  // --- SVG Chart 2: 4-Block Expense Structure Donut ---
  const donutSegments = useMemo(() => {
    const radius = 50;
    const circumference = 2 * Math.PI * radius;
    const total = summary.totalLivingExpense;
    let offset = 0;
    return summary.expenseBlocks
      .filter((b) => b.amount > 0)
      .map((block) => {
        const fraction = total > 0 ? block.amount / total : 0;
        const dash = fraction * circumference;
        const segment = {
          block,
          dash,
          gap: Math.max(0, circumference - dash),
          offset,
          radius,
          circumference,
        };
        offset += dash;
        return segment;
      });
  }, [summary.expenseBlocks, summary.totalLivingExpense]);

  if (isLoading) {
    return (
      <div className="space-y-2">
        <div className="h-36 rounded-xl bg-white border border-slate-200 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 sm:gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-lg bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-2 sm:space-y-3">
      {/* TOP HERO BANNER: Maximum prominence Survival Runway */}
      <RunwayHeroBanner
        runwayMonths={summary.runwayMonths}
        runwayStatus={summary.runwayStatus}
        progressPercent={summary.runwayProgressPct}
        currentBalance={summary.cumulativeEmergencyFund}
        effectiveMonthlyEssential={summary.effectiveMonthlyEssential}
        amountNeededForTarget={summary.amountNeededForTarget}
        targetMonths={summary.targetMonths}
        includeFixedDebtInSurvival={includeFixedDebtInSurvival}
        onToggleIncludeFixedDebt={onToggleIncludeFixedDebt}
        onOpenSettings={onOpenEmergencySettings}
        contextLabel={
          summary.isUsingManualEssential
            ? `Đang dùng mức sinh tồn nhập tay · Năm ${summary.year}`
            : summary.yearlyEssentialMonthsCount > 0
            ? `Tính trên trung bình ${summary.yearlyEssentialMonthsCount} tháng có chi sinh tồn năm ${summary.year}`
            : `Năm ${summary.year}`
        }
      />

      {/* Row 1: 4 Annual KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 sm:gap-2">
        {/* KPI 1: Total Income */}
        <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-2 sm:px-3 sm:py-2.5">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 truncate">
              Tổng Thu {summary.year}
            </p>
            <NsIcon name="arrow-up-right" className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <p className="font-display text-sm sm:text-base font-extrabold text-emerald-700 tabular-nums truncate mt-0.5">
            +{formatVnd(summary.totalIncome)}
          </p>
          <p className="text-[10px] text-slate-500 tabular-nums truncate mt-0.5">
            TB/tháng: <strong className="text-slate-700">{formatVnd(summary.avgMonthlyIncome)}</strong>
            {summary.hasData && summary.activeMonthsCount < 12
              ? ` (${summary.activeMonthsCount}T)`
              : ''}
          </p>
        </div>

        {/* KPI 2: Total Living Expense (excluding Emergency Fund) */}
        <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-2 sm:px-3 sm:py-2.5">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 truncate">
              Chi sinh hoạt {summary.year}
            </p>
            <NsIcon name="arrow-down-left" className="h-3.5 w-3.5 text-rose-600" />
          </div>
          <p className="font-display text-sm sm:text-base font-extrabold text-rose-700 tabular-nums truncate mt-0.5">
            -{formatVnd(summary.totalLivingExpense)}
          </p>
          <p className="text-[10px] text-slate-500 tabular-nums truncate mt-0.5">
            TB/tháng:{' '}
            <strong className="text-slate-700">{formatVnd(summary.avgMonthlyLivingExpense)}</strong>
          </p>
        </div>

        {/* KPI 3: Savings Rate & Net Cashflow */}
        <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-2 sm:px-3 sm:py-2.5">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 truncate">
              Tỷ lệ Tiết kiệm
            </p>
            <NsIcon name="piggy-bank" className="h-3.5 w-3.5 text-blue-700" />
          </div>
          <p
            className={`font-display text-sm sm:text-base font-extrabold tabular-nums truncate mt-0.5 ${
              summary.savingsRatePct === null
                ? 'text-slate-700'
                : summary.savingsRatePct >= 20
                ? 'text-emerald-700'
                : summary.savingsRatePct >= 0
                ? 'text-blue-700'
                : 'text-rose-700'
            }`}
          >
            {summary.savingsRatePct !== null ? `${summary.savingsRatePct.toFixed(1)}%` : '--%'}
          </p>
          <p className="text-[10px] text-slate-500 tabular-nums truncate mt-0.5">
            {summary.netSavings >= 0 ? 'Dư ròng: ' : 'Hụt ròng: '}
            <strong className={summary.netSavings >= 0 ? 'text-slate-800' : 'text-rose-700'}>
              {summary.netSavings >= 0 ? '+' : ''}
              {formatVnd(summary.netSavings)}
            </strong>
          </p>
        </div>

        {/* KPI 4: Yearly Emergency Fund Contribution */}
        <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-2 sm:px-3 sm:py-2.5">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 truncate">
              Trích quỹ năm {summary.year}
            </p>
            <NsIcon name="shield-check" className="h-3.5 w-3.5 text-blue-700" />
          </div>
          <p className="font-display text-sm sm:text-base font-extrabold text-blue-700 tabular-nums truncate mt-0.5">
            +{formatVnd(summary.yearlyEmergencyContribution)}
          </p>
          <p className="text-[10px] text-slate-500 tabular-nums truncate mt-0.5">
            Tổng quỹ: <strong className="text-slate-800">{formatVnd(summary.cumulativeEmergencyFund)}</strong>
          </p>
        </div>
      </div>

      {/* Empty state banner when selected year has no transactions */}
      {!summary.hasData && (
        <div className="rounded-lg bg-white border border-slate-200 px-4 py-6 text-center space-y-2">
          <p className="font-display text-sm font-bold text-slate-900">
            Chưa có giao dịch thu chi trong năm {summary.year}
          </p>
          <p className="text-xs text-slate-500">
            Ghi giao dịch mới hoặc chọn năm khác để xem biểu đồ và báo cáo tài chính cả năm.
          </p>
          <button
            type="button"
            onClick={onOpenCreateTransaction}
            className="min-h-[32px] px-3.5 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
          >
            Ghi thu chi đầu tiên
          </button>
        </div>
      )}

      {/* Row 2: 12-Month Grouped Bar + Net Cashflow Line Chart */}
      <section className="rounded-lg bg-white border border-slate-200 p-2.5 sm:p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <NsIcon name="chart-no-axes-combined" className="h-4 w-4 text-blue-700" />
            <h2 className="font-display text-xs sm:text-sm font-bold text-slate-900">
              Thu – Chi &amp; Dư ròng 12 tháng ({summary.year})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-[10px] sm:text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-emerald-500" />
              Tổng Thu
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-rose-500" />
              Chi sinh hoạt
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-0.5 w-3 bg-blue-700 rounded-full" />
              Dư/Hụt ròng
            </span>
          </div>
        </div>

        {/* Live Interactive Tooltip Detail Strip */}
        <div className="rounded-md bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10.5px] sm:text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
            <span className="font-bold text-slate-900">
              Tháng {activePoint.month}/{summary.year}
            </span>
            <span className="text-emerald-700 font-semibold">
              Thu: +{formatVnd(activePoint.income)}
            </span>
            <span className="text-rose-700 font-semibold">
              Chi: -{formatVnd(activePoint.livingExpense)}
            </span>
            <span
              className={`font-bold ${
                activePoint.netCashflow >= 0 ? 'text-blue-700' : 'text-rose-700'
              }`}
            >
              Ròng: {activePoint.netCashflow >= 0 ? '+' : ''}
              {formatVnd(activePoint.netCashflow)}
            </span>
            {activePoint.emergencyContribution > 0 && (
              <span className="text-slate-600">
                Trích quỹ: {formatVnd(activePoint.emergencyContribution)}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSelectMonth(activePoint.monthKey)}
            className="text-[10.5px] font-semibold text-blue-700 hover:text-blue-800 inline-flex items-center gap-0.5 whitespace-nowrap"
          >
            Xem T{activePoint.month}
            <NsIcon name="external-link" className="h-3 w-3" />
          </button>
        </div>

        {/* Responsive SVG Chart */}
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
            role="img"
            aria-label={`Biểu đồ Thu Chi và tiền dư ròng 12 tháng năm ${summary.year}`}
            className="w-full h-auto select-none"
          >
            {chartGeometry.tickValues.map((val, idx) => {
              const y = chartGeometry.yFor(val);
              const isZero = Math.abs(val) < 0.5;
              return (
                <g key={idx}>
                  <line
                    x1={chartGeometry.padLeft}
                    x2={chartGeometry.width - chartGeometry.padRight}
                    y1={y}
                    y2={y}
                    stroke={isZero ? '#94a3b8' : '#e2e8f0'}
                    strokeWidth={isZero ? 1.2 : 1}
                    strokeDasharray={isZero ? undefined : '3 3'}
                  />
                  <text
                    x={chartGeometry.padLeft - 6}
                    y={y + 3.5}
                    textAnchor="end"
                    fontSize="10"
                    fill="#64748b"
                    className="tabular-nums"
                  >
                    {formatCompactVndAxis(val)}
                  </text>
                </g>
              );
            })}

            {chartGeometry.bars.map((b) => {
              const isActive = b.point.month === activeMonthNum;
              return (
                <g
                  key={b.point.month}
                  onMouseEnter={() => setHoveredMonth(b.point.month)}
                  onMouseLeave={() => setHoveredMonth(null)}
                  onClick={() => setSelectedMonth(b.point.month)}
                  className="cursor-pointer"
                >
                  <rect
                    x={b.slotX + 2}
                    y={chartGeometry.padTop - 4}
                    width={b.slotW - 4}
                    height={chartGeometry.height - chartGeometry.padTop - chartGeometry.padBottom + 6}
                    rx={6}
                    fill={isActive ? '#eff6ff' : 'transparent'}
                  />
                  {b.incomeH > 0 && (
                    <rect
                      x={b.incomeX}
                      y={b.incomeY}
                      width={b.barW}
                      height={b.incomeH}
                      rx={3}
                      fill={isActive ? '#059669' : '#10b981'}
                    />
                  )}
                  {b.expH > 0 && (
                    <rect
                      x={b.expX}
                      y={b.expY}
                      width={b.barW}
                      height={b.expH}
                      rx={3}
                      fill={isActive ? '#e11d48' : '#f43f5e'}
                    />
                  )}
                  <text
                    x={b.cx}
                    y={chartGeometry.height - 8}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight={isActive ? '700' : '500'}
                    fill={isActive ? '#1d4ed8' : '#475569'}
                  >
                    {b.point.label}
                  </text>
                </g>
              );
            })}

            {summary.hasData && (
              <>
                <path
                  d={chartGeometry.linePath}
                  fill="none"
                  stroke="#1d4ed8"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="pointer-events-none"
                />
                {chartGeometry.bars.map((b) => {
                  const isActive = b.point.month === activeMonthNum;
                  return (
                    <circle
                      key={`pt-${b.point.month}`}
                      cx={b.cx}
                      cy={b.netY}
                      r={isActive ? 4.5 : 3}
                      fill={b.point.netCashflow < 0 ? '#e11d48' : '#1d4ed8'}
                      stroke="#ffffff"
                      strokeWidth={1.5}
                      className="pointer-events-none"
                    />
                  );
                })}
              </>
            )}
          </svg>
        </div>
      </section>

      {/* Row 3: 4-Block Expense Structure Donut + Automated Financial Health Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 sm:gap-3 items-start">
        {/* Left: 4-Block Expense Structure */}
        <section className="lg:col-span-7 rounded-lg bg-white border border-slate-200 p-2.5 sm:p-3.5 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <NsIcon name="chart-pie" className="h-4 w-4 text-blue-700" />
              <div className="min-w-0">
                <h2 className="font-display text-xs sm:text-sm font-bold text-slate-900">
                  Cơ cấu chi tiêu theo 4 khối ({summary.year})
                </h2>
                <p className="text-[10.5px] text-slate-500">
                  Phân loại chi sinh hoạt gia đình (tách riêng Quỹ dự phòng)
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold text-slate-900 tabular-nums whitespace-nowrap">
              {formatVnd(summary.totalLivingExpense)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            {/* Donut SVG */}
            <div className="sm:col-span-4 flex items-center justify-center">
              <div className="relative h-32 w-32 sm:h-36 sm:w-36">
                <svg viewBox="0 0 132 132" className="h-full w-full -rotate-90">
                  <circle
                    cx="66"
                    cy="66"
                    r="50"
                    fill="none"
                    stroke="#f1f5f9"
                    strokeWidth="16"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.block.id}
                      cx="66"
                      cy="66"
                      r={seg.radius}
                      fill="none"
                      stroke={seg.block.colorHex}
                      strokeWidth="16"
                      strokeDasharray={`${seg.dash} ${seg.gap}`}
                      strokeDashoffset={-seg.offset}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                  <span className="text-[9.5px] font-medium text-slate-500">Chi sinh hoạt</span>
                  <span className="font-display text-xs font-extrabold text-slate-900 tabular-nums leading-tight mt-0.5">
                    {formatCompactVndAxis(summary.totalLivingExpense)}
                  </span>
                </div>
              </div>
            </div>

            {/* 4-Block Breakdown Rows */}
            <div className="sm:col-span-8 space-y-2.5">
              {summary.expenseBlocks.map((block) => (
                <div key={block.id} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: block.colorHex }}
                      />
                      <span className="truncate">{block.label}</span>
                    </span>
                    <span className="font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatVnd(block.amount)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${block.amount > 0 ? Math.max(3, Math.min(100, block.pctOfExpense)) : 0}%`,
                        backgroundColor: block.colorHex,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                    <span className="truncate">{block.subtitle}</span>
                    <span className="tabular-nums whitespace-nowrap shrink-0 font-medium text-slate-600">
                      {block.pctOfExpense.toFixed(1)}% chi ·{' '}
                      {block.pctOfIncome !== null ? `${block.pctOfIncome.toFixed(1)}% thu` : '--% thu'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {summary.yearlyEmergencyContribution > 0 && (
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-blue-900">
                <NsIcon name="shield-check" className="h-3.5 w-3.5 text-blue-700" />
                Trích quỹ dự phòng năm {summary.year} (tách riêng)
              </span>
              <span className="font-bold text-blue-700 tabular-nums">
                +{formatVnd(summary.yearlyEmergencyContribution)}
              </span>
            </div>
          )}
        </section>

        {/* Right: Automated Financial Health Insights + STUPID Damage Card */}
        <section className="lg:col-span-5 rounded-lg bg-white border border-slate-200 p-2.5 sm:p-3.5 space-y-2.5">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-xs sm:text-sm font-bold text-slate-900">
              Nhận xét nhanh sức khỏe tài chính
            </h2>
          </div>

          {/* Dedicated STUPID (Chi ngu) Damage Tracker Row */}
          <div className="rounded-lg bg-orange-50/90 border border-orange-200 px-2.5 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold text-orange-950 flex items-center gap-1 flex-wrap">
                <span aria-hidden="true">⚠️</span>
                <span>Thiệt hại STUPID:</span>
                <span className="text-rose-700 tabular-nums">
                  {formatVnd(summary.insights.stupidTotal)}
                </span>
                <span className="text-orange-800 font-semibold tabular-nums">
                  ({summary.insights.stupidPctOfLivingExpense.toFixed(1)}% trên tổng chi)
                </span>
              </p>
              <p className="text-[10px] text-orange-800 mt-0.5">
                {summary.insights.stupidCount > 0
                  ? `${summary.insights.stupidCount} giao dịch chi ngu trong năm ${summary.year}`
                  : `Tuyệt vời! Chưa ghi nhận khoản chi ngu nào năm ${summary.year}.`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setStupidListOpen(true)}
              className="min-h-[28px] px-2.5 py-1 rounded-md bg-orange-600 hover:bg-orange-700 text-white text-[10.5px] font-bold transition-colors whitespace-nowrap shrink-0"
            >
              Lọc chi ngu ({summary.insights.stupidCount})
            </button>
          </div>

          {/* Fixed Debt Ratio Alert (> 35% warning vs <= 35% safe) */}
          {summary.insights.fixedDebtToIncomePct !== null ? (
            summary.insights.isFixedDebtWarning ? (
              <div
                role="alert"
                className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-2 flex items-start gap-2 text-xs text-rose-900"
              >
                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold leading-snug">
                    Cảnh báo: Nợ cố định chiếm {summary.insights.fixedDebtToIncomePct.toFixed(1)}%
                    tổng thu nhập (vượt ngưỡng 35%)
                  </p>
                  <p className="text-[11px] text-rose-800">
                    Tổng Trả góp xe + Trả nợ / Lãi vay: {formatVnd(summary.insights.fixedDebtAmount)}.
                    Nên duy trì quỹ dự phòng tối thiểu 6 tháng chi sinh tồn để giảm rủi ro dòng tiền.
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-2 flex items-start gap-2 text-xs text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold leading-snug">
                    An toàn: Nợ cố định chiếm {summary.insights.fixedDebtToIncomePct.toFixed(1)}%
                    tổng thu nhập (≤ 35%)
                  </p>
                  <p className="text-[11px] text-emerald-800">
                    Áp lực nợ cố định ({formatVnd(summary.insights.fixedDebtAmount)}) đang nằm trong
                    vùng kiểm soát tốt.
                  </p>
                </div>
              </div>
            )
          ) : (
            <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-2 text-[11px] text-slate-600">
              Ghi thêm khoản Thu nhập năm {summary.year} để đánh giá tỷ lệ Nợ cố định / Tổng thu
              (ngưỡng an toàn ≤ 35%).
            </div>
          )}

          {/* Yellow warning when "Chi khác" > 10% */}
          {summary.insights.isOtherExpenseWarning && (
            <div
              role="alert"
              className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-2 flex items-start gap-2 text-[11px] text-amber-950"
            >
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
              <p className="leading-snug">
                <strong>Cảnh báo phân loại:</strong> Mục <strong>Chi khác</strong> đang chiếm{' '}
                <strong>{summary.insights.otherExpensePctOfLivingExpense.toFixed(1)}%</strong> tổng
                chi (&gt; 10%). Hãy rà soát và phân loại lại vào đúng nhóm để số liệu chính xác hơn.
              </p>
            </div>
          )}

          {/* Auto-calculated Yearly Highlights */}
          <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200/80 px-2.5 text-xs">
            <div className="py-2 flex items-baseline justify-between gap-2">
              <dt className="text-slate-600">Tháng chi cao nhất</dt>
              <dd className="font-bold text-rose-700 tabular-nums text-right">
                {summary.insights.highestExpenseMonth
                  ? `Tháng ${summary.insights.highestExpenseMonth.month} · ${formatVnd(
                      summary.insights.highestExpenseMonth.amount
                    )}`
                  : 'Chưa có'}
              </dd>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-2">
              <dt className="text-slate-600">Tháng thu cao nhất</dt>
              <dd className="font-bold text-emerald-700 tabular-nums text-right">
                {summary.insights.highestIncomeMonth
                  ? `Tháng ${summary.insights.highestIncomeMonth.month} · ${formatVnd(
                      summary.insights.highestIncomeMonth.amount
                    )}`
                  : 'Chưa có'}
              </dd>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-2">
              <dt className="text-slate-600">Danh mục chi nhiều nhất</dt>
              <dd className="font-bold text-slate-900 tabular-nums text-right">
                {summary.insights.topExpenseCategory
                  ? `${summary.insights.topExpenseCategory.category} (${summary.insights.topExpenseCategory.pctOfLivingExpense.toFixed(
                      1
                    )}%)`
                  : 'Chưa có'}
              </dd>
            </div>
            <div className="py-2 flex items-baseline justify-between gap-2">
              <dt className="text-slate-600">
                Mức sinh tồn TB/tháng ({includeFixedDebtInSurvival ? 'Khối 1+2' : 'Khối 2'})
              </dt>
              <dd className="font-bold text-slate-900 tabular-nums text-right">
                {summary.effectiveMonthlyEssential > 0
                  ? formatVnd(summary.effectiveMonthlyEssential)
                  : 'Chưa có'}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Row 4: Full Category Ranking Table */}
      <section className="rounded-lg bg-white border border-slate-200 overflow-hidden">
        <div className="px-2.5 sm:px-3.5 py-2 border-b border-slate-100 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xs sm:text-sm font-bold text-slate-900">
            Xếp hạng {summary.categoryRankings.length} danh mục chi tiêu năm {summary.year}
          </h2>
          <span className="text-[10.5px] text-slate-500">
            Sắp xếp cao → thấp · TB tính trên {summary.hasData ? `${summary.activeMonthsCount} tháng` : '12 tháng'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-100 text-[10px] sm:text-[11px] font-semibold text-slate-500">
                <th className="py-1.5 pl-2.5 sm:pl-3.5 pr-1.5 w-7">#</th>
                <th className="py-1.5 px-1.5">Danh mục</th>
                <th className="py-1.5 px-1.5 text-right whitespace-nowrap">Tổng cả năm</th>
                <th className="py-1.5 px-1.5 text-right whitespace-nowrap">TB/tháng</th>
                <th className="py-1.5 pl-1.5 pr-2.5 sm:pr-3.5 text-right whitespace-nowrap">
                  % tỷ trọng
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[11px] sm:text-xs">
              {summary.categoryRankings.map((row, idx) => (
                <tr
                  key={row.category}
                  className={`transition-colors ${
                    row.isStupid
                      ? 'bg-orange-50/40 hover:bg-orange-50/70'
                      : row.isOtherWarning
                      ? 'bg-amber-50/50 hover:bg-amber-50/80'
                      : 'hover:bg-slate-50/70'
                  }`}
                >
                  <td className="py-1.5 pl-2.5 sm:pl-3.5 pr-1.5 font-semibold text-slate-400 tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="py-1.5 px-1.5">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <NsIcon
                        name={getCategoryIconName(row.category)}
                        className={`h-3.5 w-3.5 ${
                          row.isStupid
                            ? 'text-orange-600'
                            : row.isEmergencyFund
                            ? 'text-blue-700'
                            : 'text-slate-500'
                        }`}
                      />
                      <span
                        className={`font-semibold truncate ${
                          row.isStupid ? 'text-orange-950' : 'text-slate-900'
                        }`}
                      >
                        {row.category}
                      </span>
                      {row.isStupid && (
                        <span className="px-1.5 py-0.5 rounded bg-orange-100 border border-orange-300 text-orange-800 text-[9.5px] font-bold whitespace-nowrap shrink-0">
                          ⚠️ Chi ngu
                        </span>
                      )}
                      {row.isOtherWarning && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[9.5px] font-bold whitespace-nowrap shrink-0">
                          ⚠️ &gt;10% · Phân loại lại
                        </span>
                      )}
                      {row.isEmergencyFund && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[9.5px] font-semibold whitespace-nowrap shrink-0">
                          Tích lũy quỹ
                        </span>
                      )}
                    </div>
                  </td>
                  <td
                    className={`py-1.5 px-1.5 text-right font-bold tabular-nums whitespace-nowrap ${
                      row.totalAmount === 0
                        ? 'text-slate-400'
                        : row.isEmergencyFund
                        ? 'text-blue-700'
                        : row.isStupid
                        ? 'text-orange-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {formatVnd(row.totalAmount)}
                  </td>
                  <td className="py-1.5 px-1.5 text-right text-slate-600 tabular-nums whitespace-nowrap">
                    {formatVnd(row.monthlyAverage)}
                  </td>
                  <td className="py-1.5 pl-1.5 pr-2.5 sm:pr-3.5 text-right tabular-nums whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <div className="hidden sm:block w-14 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            row.isEmergencyFund
                              ? 'bg-emerald-600'
                              : row.isStupid
                              ? 'bg-orange-600'
                              : row.isOtherWarning
                              ? 'bg-amber-500'
                              : 'bg-blue-600'
                          }`}
                          style={{ width: `${row.pctShare > 0 ? Math.max(4, Math.min(100, row.pctShare)) : 0}%` }}
                        />
                      </div>
                      <span
                        className={`font-semibold w-10 text-right ${
                          row.isOtherWarning
                            ? 'text-amber-800'
                            : row.isStupid
                            ? 'text-orange-700'
                            : 'text-slate-700'
                        }`}
                      >
                        {row.pctShare.toFixed(1)}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Yearly STUPID (Chi ngu) Filtered Drawer */}
      <BottomSheet
        open={stupidListOpen}
        title={`⚠️ Các khoản STUPID (Chi ngu) năm ${summary.year}`}
        subtitle={`Tổng thiệt hại: ${formatVnd(summary.insights.stupidTotal)} (${summary.insights.stupidPctOfLivingExpense.toFixed(1)}% tổng chi sinh hoạt)`}
        onClose={() => setStupidListOpen(false)}
      >
        <div className="space-y-3">
          {summary.stupidTransactions.length === 0 ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-center space-y-1">
              <p className="text-sm font-bold text-emerald-900">
                Không có khoản chi STUPID nào trong năm {summary.year}!
              </p>
              <p className="text-xs text-emerald-700">
                Tiếp tục giữ kỷ luật tài chính gia đình thật tốt nhé.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-orange-100 rounded-xl border border-orange-200 bg-orange-50/30 overflow-hidden">
              {summary.stupidTransactions.map((tx) => {
                const { note, lesson } = parseStupidNote(tx.note);
                const mk = tx.date.slice(0, 7);
                return (
                  <li
                    key={tx.id}
                    className="px-3 py-2.5 bg-white hover:bg-orange-50/40 transition-colors flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded bg-orange-100 border border-orange-200 text-orange-800 text-[10px] font-bold">
                          ⚠️ STUPID
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                          {tx.date}
                        </span>
                        <span className="text-[11px] text-slate-400">· {tx.paymentMethod}</span>
                      </div>
                      <p className="text-xs font-bold text-slate-900">
                        {note || tx.category}
                      </p>
                      {lesson && (
                        <p className="text-[11px] text-orange-800 bg-orange-50 border border-orange-200/80 rounded-md px-2 py-1 mt-1">
                          <strong>Bài học:</strong> {lesson}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="text-xs sm:text-sm font-extrabold text-rose-700 tabular-nums whitespace-nowrap">
                        -{formatVnd(tx.amount)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {onEditTransaction && (
                          <button
                            type="button"
                            onClick={() => {
                              setStupidListOpen(false);
                              onEditTransaction(tx);
                            }}
                            className="text-[10.5px] font-semibold text-slate-600 hover:text-slate-900 underline underline-offset-2"
                          >
                            Sửa
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setStupidListOpen(false);
                            if (onFilterStupidInMonth) {
                              onFilterStupidInMonth(mk);
                            } else {
                              onSelectMonth(mk);
                            }
                          }}
                          className="text-[10.5px] font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-2 whitespace-nowrap"
                        >
                          Xem tháng {Number(mk.slice(5, 7))}
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => setStupidListOpen(false)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Đóng
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
