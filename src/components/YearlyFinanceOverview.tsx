import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  PiggyBank,
  Shield,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { MonthlyTrendPoint, YearlyFinanceSummary } from '../utils/yearlyFinance';
import { formatVnd } from '../utils/domainMath';

interface YearlyFinanceOverviewProps {
  summary: YearlyFinanceSummary;
  isLoading: boolean;
  onSelectMonth: (monthKey: string) => void;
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
  onSelectMonth,
  onOpenEmergencySettings,
  onOpenCreateTransaction,
}: YearlyFinanceOverviewProps) {
  const defaultFocusMonth = useMemo(() => {
    const withData = [...summary.monthlySeries].reverse().find((m) => m.transactionCount > 0);
    return withData?.month ?? new Date().getMonth() + 1;
  }, [summary.monthlySeries]);

  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);

  const activeMonthNum = hoveredMonth ?? selectedMonth ?? defaultFocusMonth;
  const activePoint: MonthlyTrendPoint =
    summary.monthlySeries[activeMonthNum - 1] ?? summary.monthlySeries[0];

  const runwayTone =
    summary.runwayStatus === 'safe'
      ? {
          text: 'text-emerald-700',
          bar: 'bg-emerald-600',
          iconBg: 'bg-emerald-50 text-emerald-700',
        }
      : summary.runwayStatus === 'warning'
      ? {
          text: 'text-amber-600',
          bar: 'bg-amber-500',
          iconBg: 'bg-amber-50 text-amber-700',
        }
      : summary.runwayStatus === 'danger'
      ? {
          text: 'text-rose-700',
          bar: 'bg-rose-600',
          iconBg: 'bg-rose-50 text-rose-700',
        }
      : {
          text: 'text-slate-700',
          bar: 'bg-slate-300',
          iconBg: 'bg-slate-100 text-slate-600',
        };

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
      {/* Row 1: 4 Annual KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 sm:gap-2">
        {/* KPI 1: Total Income */}
        <div className="rounded-lg bg-white border border-slate-200 px-2.5 py-2 sm:px-3 sm:py-2.5">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 truncate">
              Tổng Thu {summary.year}
            </p>
            <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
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
            <ArrowUpRight className="h-3.5 w-3.5 text-rose-600 shrink-0" aria-hidden="true" />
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
            <PiggyBank className="h-3.5 w-3.5 text-blue-700 shrink-0" aria-hidden="true" />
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

        {/* KPI 4: Cumulative Emergency Fund & 12-Month Essential Runway */}
        <button
          type="button"
          onClick={onOpenEmergencySettings}
          aria-label="Chỉnh sửa Quỹ dự phòng và mức chi thiết yếu"
          className="text-left rounded-lg bg-white border border-slate-200 hover:border-blue-300 px-2.5 py-2 sm:px-3 sm:py-2.5 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600/20"
        >
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 truncate inline-flex items-center gap-1">
              <Shield className="h-3 w-3 text-blue-700 shrink-0" aria-hidden="true" />
              Quỹ dự phòng
            </p>
            <SlidersHorizontal className="h-3 w-3 text-blue-700 shrink-0" aria-hidden="true" />
          </div>
          <p
            className={`font-display text-sm sm:text-base font-extrabold tabular-nums truncate mt-0.5 ${runwayTone.text}`}
          >
            {summary.runwayMonths !== null ? `${summary.runwayMonths.toFixed(1)} tháng` : '-- tháng'}
          </p>
          <div className="mt-1 h-1 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full ${runwayTone.bar}`}
              style={{
                width: `${
                  summary.runwayMonths !== null
                    ? Math.min(100, Math.max(summary.cumulativeEmergencyFund > 0 ? 5 : 0, summary.runwayProgressPct))
                    : 0
                }%`,
              }}
            />
          </div>
          <p className="text-[9.5px] sm:text-[10px] text-slate-500 tabular-nums truncate mt-0.5">
            Quỹ: <strong className="text-slate-800">{formatVnd(summary.cumulativeEmergencyFund)}</strong>
          </p>
        </button>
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
            <TrendingUp className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-xs sm:text-sm font-bold text-slate-900">
              Thu – Chi & Dư ròng 12 tháng ({summary.year})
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

        {/* Live Interactive Tooltip Detail Strip (works seamlessly on Desktop hover + Mobile tap) */}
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
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>

        {/* Responsive SVG Chart */}
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
            role="img"
            aria-label={`Biểu đồ Thu Chi và tiền dư ròng 12 tháng năm ${summary.year}`}
            className="w-full h-auto select-none"
            onMouseLeave={() => setHoveredMonth(null)}
          >
            {/* Horizontal grid lines + Y-axis labels */}
            {chartGeometry.tickValues.map((val, idx) => {
              const y = chartGeometry.yFor(val);
              const isZero = Math.abs(val) < 1;
              return (
                <g key={idx}>
                  <line
                    x1={chartGeometry.padLeft}
                    y1={y}
                    x2={chartGeometry.width - chartGeometry.padRight}
                    y2={y}
                    stroke={isZero ? '#94a3b8' : '#e2e8f0'}
                    strokeWidth={isZero ? 1.2 : 0.8}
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

            {/* Month columns + grouped bars */}
            {chartGeometry.bars.map((b) => {
              const isActive = b.point.month === activeMonthNum;
              return (
                <g
                  key={b.point.month}
                  onMouseEnter={() => setHoveredMonth(b.point.month)}
                  onClick={() => setSelectedMonth(b.point.month)}
                  className="cursor-pointer"
                >
                  {/* Hover/Selected column highlight */}
                  <rect
                    x={b.slotX + 2}
                    y={chartGeometry.padTop}
                    width={Math.max(4, b.slotW - 4)}
                    height={chartGeometry.height - chartGeometry.padTop - chartGeometry.padBottom}
                    rx={6}
                    fill={isActive ? '#eff6ff' : 'transparent'}
                  />

                  {/* Income bar (Green) */}
                  {b.incomeH > 0 && (
                    <rect
                      x={b.incomeX}
                      y={b.incomeY}
                      width={b.barW}
                      height={b.incomeH}
                      rx={3}
                      fill="#10b981"
                      opacity={isActive ? 1 : 0.85}
                    />
                  )}

                  {/* Living Expense bar (Red) */}
                  {b.expH > 0 && (
                    <rect
                      x={b.expX}
                      y={b.expY}
                      width={b.barW}
                      height={b.expH}
                      rx={3}
                      fill="#f43f5e"
                      opacity={isActive ? 1 : 0.85}
                    />
                  )}

                  {/* X-axis month label */}
                  <text
                    x={b.cx}
                    y={chartGeometry.height - 10}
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

            {/* Net Cashflow Trend Line */}
            <path
              d={chartGeometry.linePath}
              fill="none"
              stroke="#1d4ed8"
              strokeWidth="2.2"
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />

            {/* Net Cashflow Dots */}
            {chartGeometry.bars.map((b) => {
              const isActive = b.point.month === activeMonthNum;
              const isNeg = b.point.netCashflow < 0;
              return (
                <circle
                  key={`dot-${b.point.month}`}
                  cx={b.cx}
                  cy={b.netY}
                  r={isActive ? 5 : 3.2}
                  fill={isNeg ? '#e11d48' : '#1d4ed8'}
                  stroke="#ffffff"
                  strokeWidth={isActive ? 2 : 1.5}
                  pointerEvents="none"
                />
              );
            })}
          </svg>
        </div>
      </section>

      {/* Row 3: 4-Block Expense Structure Donut + Automated Financial Health Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 sm:gap-3 items-start">
        {/* Left: 4-Block Expense Structure (Donut + Bars) */}
        <section className="lg:col-span-7 rounded-lg bg-white border border-slate-200 p-2.5 sm:p-3.5 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-xs sm:text-sm font-bold text-slate-900">
                Cơ cấu chi tiêu năm {summary.year} (4 khối lớn)
              </h2>
              <p className="text-[10.5px] text-slate-500">
                Tách riêng Trích quỹ dự phòng · Hiển thị % trên tổng chi & % trên tổng thu
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            {/* Donut SVG */}
            <div className="sm:col-span-5 flex flex-col items-center justify-center">
              <div className="relative w-36 h-36 sm:w-40 sm:h-40">
                <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                  <circle
                    cx="70"
                    cy="70"
                    r="50"
                    fill="none"
                    stroke="#f1f5f9"
                    strokeWidth="18"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.block.id}
                      cx="70"
                      cy="70"
                      r={seg.radius}
                      fill="none"
                      stroke={seg.block.colorHex}
                      strokeWidth="18"
                      strokeDasharray={`${seg.dash} ${seg.gap}`}
                      strokeDashoffset={-seg.offset}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                  <span className="text-[9.5px] font-medium text-slate-500">Chi sinh hoạt</span>
                  <span className="font-display text-xs sm:text-sm font-extrabold text-slate-900 tabular-nums leading-tight mt-0.5">
                    {formatCompactVndAxis(summary.totalLivingExpense)}
                  </span>
                </div>
              </div>
            </div>

            {/* 4-Block Detailed Legend & Bars */}
            <div className="sm:col-span-7 space-y-2">
              {summary.expenseBlocks.map((block) => (
                <div key={block.id} className="space-y-0.5">
                  <div className="flex items-baseline justify-between gap-2 text-[11px] sm:text-xs">
                    <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5 min-w-0 truncate">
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
                <Shield className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                Trích quỹ dự phòng năm {summary.year} (tách riêng)
              </span>
              <span className="font-bold text-blue-700 tabular-nums">
                +{formatVnd(summary.yearlyEmergencyContribution)}
              </span>
            </div>
          )}
        </section>

        {/* Right: Automated Financial Health Insights */}
        <section className="lg:col-span-5 rounded-lg bg-white border border-slate-200 p-2.5 sm:p-3.5 space-y-2.5">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-xs sm:text-sm font-bold text-slate-900">
              Nhận xét nhanh sức khỏe tài chính
            </h2>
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
                    Tổng Trả nợ nhà + Trả góp xe: {formatVnd(summary.insights.fixedDebtAmount)}. Nên
                    duy trì quỹ dự phòng tối thiểu 6 tháng chi thiết yếu để giảm rủi ro dòng tiền.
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
              <dt className="text-slate-600">Chi thiết yếu TB/tháng (7 mục)</dt>
              <dd className="font-bold text-slate-900 tabular-nums text-right">
                {summary.effectiveMonthlyEssential > 0
                  ? formatVnd(summary.effectiveMonthlyEssential)
                  : 'Chưa có'}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Row 4: Top 12 Expense Categories Ranking Table */}
      <section className="rounded-lg bg-white border border-slate-200 overflow-hidden">
        <div className="px-2.5 sm:px-3.5 py-2 border-b border-slate-100 flex items-baseline justify-between gap-2">
          <h2 className="font-display text-xs sm:text-sm font-bold text-slate-900">
            Xếp hạng 12 danh mục chi tiêu năm {summary.year}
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
                  className="hover:bg-slate-50/70 transition-colors"
                >
                  <td className="py-1.5 pl-2.5 sm:pl-3.5 pr-1.5 font-semibold text-slate-400 tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="py-1.5 px-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold text-slate-900 truncate">
                        {row.category}
                      </span>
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
                        ? 'text-slate-400 font-medium'
                        : row.isEmergencyFund
                        ? 'text-blue-700'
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
                            row.isEmergencyFund ? 'bg-blue-600' : 'bg-slate-700'
                          }`}
                          style={{ width: `${Math.min(100, row.pctShare)}%` }}
                        />
                      </div>
                      <span className="font-semibold text-slate-700 min-w-[38px] text-right">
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
    </div>
  );
}
