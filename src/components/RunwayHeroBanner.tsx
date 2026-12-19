import { formatVnd, type RunwayStatus } from '../utils/domainMath';
import { NsIcon } from './NsIcon';

interface RunwayHeroBannerProps {
  runwayMonths: number | null;
  runwayStatus: RunwayStatus;
  progressPercent: number;
  currentBalance: number;
  effectiveMonthlyEssential: number;
  amountNeededForTarget: number;
  targetMonths?: number;
  includeFixedDebtInSurvival: boolean;
  onToggleIncludeFixedDebt: (next: boolean) => void;
  onOpenSettings: () => void;
  contextLabel?: string;
}

export function RunwayHeroBanner({
  runwayMonths,
  runwayStatus,
  progressPercent,
  currentBalance,
  effectiveMonthlyEssential,
  amountNeededForTarget,
  targetMonths = 6,
  includeFixedDebtInSurvival,
  onToggleIncludeFixedDebt,
  onOpenSettings,
  contextLabel,
}: RunwayHeroBannerProps) {
  // Visual tone strictly follows safety thresholds:
  // < 3 months (or 0.0 / unset with no runway): Danger red/rose
  // 3 to < 6 months: Warning amber/orange
  // >= 6 months: Safe emerald/green
  const effectiveStatus: 'danger' | 'warning' | 'safe' =
    runwayStatus === 'safe'
      ? 'safe'
      : runwayStatus === 'warning'
      ? 'warning'
      : 'danger';

  const tone =
    effectiveStatus === 'safe'
      ? {
          card: 'bg-emerald-50/90 border-emerald-200',
          badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          iconWrap: 'bg-emerald-600 text-white',
          number: 'text-emerald-700',
          statusText: 'text-emerald-800',
          barTrack: 'bg-emerald-200/70',
          barFill: 'bg-emerald-600',
          subCard: 'bg-white/85 border-emerald-200/70',
          statusMessage: 'An toàn tài chính gia đình',
        }
      : effectiveStatus === 'warning'
      ? {
          card: 'bg-amber-50/90 border-amber-200',
          badge: 'bg-amber-100 text-amber-900 border-amber-200',
          iconWrap: 'bg-amber-500 text-white',
          number: 'text-amber-700',
          statusText: 'text-amber-900',
          barTrack: 'bg-amber-200/70',
          barFill: 'bg-amber-500',
          subCard: 'bg-white/85 border-amber-200/70',
          statusMessage: 'Tạm ổn: Tiếp tục tích lũy lên mốc 6 tháng',
        }
      : {
          card: 'bg-rose-50/90 border-rose-200',
          badge: 'bg-rose-100 text-rose-800 border-rose-200',
          iconWrap: 'bg-rose-600 text-white',
          number: 'text-rose-700',
          statusText: 'text-rose-800',
          barTrack: 'bg-rose-200/70',
          barFill: 'bg-rose-600',
          subCard: 'bg-white/85 border-rose-200/70',
          statusMessage: 'Báo động: Cần cắt giảm STUPID & Hưởng thụ',
        };

  const displayMonths =
    runwayMonths !== null
      ? `${runwayMonths.toFixed(1)} tháng`
      : currentBalance === 0
      ? '0.0 tháng'
      : '-- tháng';

  const barWidth =
    runwayMonths !== null
      ? Math.min(100, Math.max(currentBalance > 0 ? 4 : 0, progressPercent))
      : 0;

  return (
    <section
      aria-label="Chỉ số số tháng trụ được nếu ngừng đi làm"
      className={`rounded-xl border p-3 sm:p-4 space-y-2.5 sm:space-y-3 transition-colors ${tone.card}`}
    >
      {/* Top Row: Eyebrow Title + Settings CTA */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg shadow-xs ${tone.iconWrap}`}
          >
            <NsIcon name="shield-check" className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[11px] sm:text-xs font-extrabold tracking-wide uppercase text-slate-800 leading-tight">
              SỐ THÁNG TRỤ ĐƯỢC NẾU NGỪNG ĐI LÀM
            </h2>
            {contextLabel && (
              <p className="text-[10px] text-slate-600 truncate">{contextLabel}</p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Cài đặt số dư Quỹ dự phòng và mức chi sinh tồn"
          className="min-h-[28px] px-2.5 py-1 rounded-lg bg-white/90 hover:bg-white border border-slate-200/90 text-[11px] font-semibold text-slate-800 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 shadow-2xs"
        >
          <NsIcon name="sliders-horizontal" className="h-3.5 w-3.5 text-blue-700" />
          <span>Cài đặt quỹ</span>
        </button>
      </div>

      {/* Main Huge Metric + Status Line */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-1.5 sm:gap-4">
        <div className="flex items-baseline gap-2.5 flex-wrap">
          <p
            className={`font-display text-[34px] sm:text-[40px] font-extrabold leading-none tracking-tight tabular-nums ${tone.number}`}
          >
            {displayMonths}
          </p>
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold leading-snug ${tone.badge}`}
          >
            {tone.statusMessage}
          </span>
        </div>

        <span className="text-[11px] font-bold text-slate-700 tabular-nums whitespace-nowrap">
          Mục tiêu an toàn: {targetMonths} tháng ({runwayMonths !== null ? `${progressPercent}%` : '0%'})
        </span>
      </div>

      {/* 6-Month Progress Bar */}
      <div className="space-y-1">
        <div
          className={`h-2.5 w-full rounded-full overflow-hidden ${tone.barTrack}`}
          role="progressbar"
          aria-valuenow={runwayMonths !== null ? progressPercent : 0}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Tiến độ đạt mục tiêu ${targetMonths} tháng sinh tồn`}
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${tone.barFill}`}
            style={{ width: `${barWidth}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-medium text-slate-600 tabular-nums">
          <span>0 tháng</span>
          <span>Ngưỡng 3 tháng</span>
          <span>Mục tiêu {targetMonths} tháng</span>
        </div>
      </div>

      {/* 3 Sub-Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 sm:gap-2">
        <div className={`rounded-lg border px-2.5 py-2 ${tone.subCard}`}>
          <p className="text-[10.5px] font-medium text-slate-500">Quỹ hiện có</p>
          <p className="font-display text-sm sm:text-base font-extrabold text-slate-900 tabular-nums mt-0.5 truncate">
            {formatVnd(currentBalance)}
          </p>
        </div>

        <div className={`rounded-lg border px-2.5 py-2 ${tone.subCard}`}>
          <p className="text-[10.5px] font-medium text-slate-500">
            Mức sinh tồn tối thiểu/tháng
          </p>
          <p className="font-display text-sm sm:text-base font-extrabold text-slate-900 tabular-nums mt-0.5 truncate">
            {effectiveMonthlyEssential > 0 ? formatVnd(effectiveMonthlyEssential) : 'Chưa có dữ liệu'}
          </p>
        </div>

        <div className={`rounded-lg border px-2.5 py-2 ${tone.subCard}`}>
          <p className="text-[10.5px] font-medium text-slate-500">
            Số tiền cần thêm để đạt {targetMonths} tháng
          </p>
          <p
            className={`font-display text-sm sm:text-base font-extrabold tabular-nums mt-0.5 truncate ${
              effectiveMonthlyEssential > 0 && amountNeededForTarget === 0
                ? 'text-emerald-700'
                : 'text-slate-900'
            }`}
          >
            {effectiveMonthlyEssential <= 0
              ? 'Cần ghi chi sinh tồn'
              : amountNeededForTarget === 0
              ? 'Đã đạt mục tiêu!'
              : formatVnd(amountNeededForTarget)}
          </p>
        </div>
      </div>

      {/* Toggle: Include Block 1 Fixed Debt in Minimum Survival Cost */}
      <div className="pt-0.5 flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeFixedDebtInSurvival}
            onChange={(e) => onToggleIncludeFixedDebt(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
          />
          <span className="text-[11px] sm:text-xs font-semibold text-slate-800">
            Tính cả trả góp &amp; nợ cố định vào mức sinh tồn
          </span>
        </label>

        <span className="text-[10.5px] text-slate-600">
          {includeFixedDebtInSurvival
            ? 'Đang tính: Khối 1 (Nợ cố định) + Khối 2 (Thiết yếu)'
            : 'Chỉ tính: Khối 2 (Thiết yếu gia đình)'}
        </span>
      </div>
    </section>
  );
}
