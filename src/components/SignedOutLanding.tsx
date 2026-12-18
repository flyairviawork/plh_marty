import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarDays,
  Check,
  Copy,
  Loader2,
  ShieldCheck,
  Target,
  Wallet,
} from 'lucide-react';
import { getMobileAuthEnvironment } from '../utils/mobileAuthEnv';
import { PWAInstallButton } from './PWAInstallButton';

interface SignedOutLandingProps {
  onSignIn: () => void;
  onSwitchAccount?: () => void;
  returningUserEmail?: string | null;
  isSigningIn: boolean;
  notice: string | null;
}

export function SignedOutLanding({
  onSignIn,
  onSwitchAccount,
  returningUserEmail,
  isSigningIn,
  notice,
}: SignedOutLandingProps) {
  const env = useMemo(() => getMobileAuthEnvironment(), []);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const isDomainError = Boolean(notice && notice.includes('Authorized domains') && currentHost);

  const copyText = async (text: string, onDone: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      onDone(true);
      window.setTimeout(() => onDone(false), 2500);
    } catch {
      // Fallback ignored on restricted WebViews
    }
  };

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex flex-col">
      {/* Clean Top Bar */}
      <header className="w-full border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-3.5 sm:px-8 h-12 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0">
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/navbar-logo-2x_11117baa.png`}
              alt="PLH-Marty"
              referrerPolicy="no-referrer"
              className="h-7 sm:h-10 w-auto object-contain shrink-0"
            />
            <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-slate-900">
              PLH-Marty
            </span>
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#thu-chi" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Thu chi
            </a>
            <a href="#lich-viec" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Lịch công việc
            </a>
            <a href="#muc-tieu" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Mục tiêu
            </a>
            <a href="#dong-bo" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Google Drive
            </a>
          </nav>
          <button
            type="button"
            onClick={onSignIn}
            disabled={isSigningIn}
            className="min-h-[36px] sm:min-h-[40px] px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {isSigningIn ? 'Đang kết nối...' : returningUserEmail ? 'Tiếp tục' : 'Đăng nhập'}
          </button>
        </div>
      </header>

      {/* Main Hero & Connect Card */}
      <main className="flex-1 mx-auto w-full max-w-6xl px-3.5 sm:px-8 py-4 sm:py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-10 lg:gap-12 items-start">
          {/* Left editorial column */}
          <div className="lg:col-span-7 space-y-3 sm:space-y-6">
            <p className="text-xs sm:text-sm font-medium text-blue-700">
              Webapp chạy trực tiếp trên điện thoại · Liên kết Google Drive & Google Sheets
            </p>
            <h1 className="font-display text-2xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.18] text-balance">
              Thu chi, lịch việc và mục tiêu đồng bộ hai chiều với Google Sheets
            </h1>
            <p className="text-sm sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
              Mở trực tiếp trên trình duyệt điện thoại hoặc ghim ra màn hình chính mà không cần App
              Store hay CH Play. Toàn bộ dữ liệu lưu ngay trong Google Sheet thuộc Google Drive của
              bạn.
            </p>

            {/* Connect CTA block */}
            <div className="pt-1 sm:pt-2 space-y-2.5 sm:space-y-3.5 max-w-md">
              {env.isInAppBrowser && (
                <div
                  role="alert"
                  className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 space-y-2 text-sm text-amber-950"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                    <p className="text-xs leading-relaxed">
                      Bạn đang mở trong trình duyệt nhúng (Zalo, Messenger, Facebook…). Google chặn
                      đăng nhập tại đây — hãy mở đường dẫn bằng <strong>Chrome</strong> hoặc{' '}
                      <strong>Safari</strong>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(window.location.href, setCopiedUrl)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100 inline-flex items-center gap-1.5"
                  >
                    {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedUrl ? 'Đã sao chép đường dẫn!' : 'Sao chép link để mở Chrome / Safari'}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="gsi-material-button w-full sm:w-auto min-w-[240px]"
                >
                  {isSigningIn ? (
                    <Loader2 className="h-5 w-5 animate-spin text-blue-700" />
                  ) : (
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      className="h-5 w-5 shrink-0 block"
                      aria-hidden="true"
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                  )}
                  <span className="truncate">
                    {isSigningIn
                      ? 'Đang đăng nhập Google...'
                      : returningUserEmail
                      ? `Tiếp tục với ${returningUserEmail}`
                      : 'Đăng nhập bằng Google'}
                  </span>
                </button>

                <PWAInstallButton variant="compact" />
              </div>

              {returningUserEmail && onSwitchAccount && (
                <button
                  type="button"
                  onClick={onSwitchAccount}
                  disabled={isSigningIn}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2"
                >
                  Đổi sang tài khoản Google khác
                </button>
              )}

              {notice && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs sm:text-sm text-rose-800 space-y-2"
                >
                  <p className="leading-relaxed">{notice}</p>
                  {isDomainError && (
                    <button
                      type="button"
                      onClick={() => void copyText(currentHost, setCopiedHost)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-semibold text-rose-800 hover:bg-rose-100 inline-flex items-center gap-1.5"
                    >
                      {copiedHost ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedHost ? `Đã sao chép ${currentHost}` : `Sao chép tên miền: ${currentHost}`}
                    </button>
                  )}
                </div>
              )}

              <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed">
                Kết nối trực tiếp với Google Drive và Google Sheets trong tài khoản Google của bạn
                để tạo và đồng bộ bảng tính cá nhân theo hai chiều.
              </p>
            </div>
          </div>

          {/* Right structured capability list (no fake data, clean architectural card) */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-7 space-y-3.5 sm:space-y-6">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 text-balance">
                  Mở khóa không gian cá nhân của bạn
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5 sm:mt-1">
                  Tự động tạo 4 trang tính sạch đẹp trong Google Drive của bạn sau khi đăng nhập.
                </p>
              </div>

              <div className="divide-y divide-slate-100">
                <div id="thu-chi" className="py-2.5 sm:py-4 first:pt-0 flex items-start gap-3 sm:gap-4 scroll-mt-20">
                  <div className="flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-emerald-50 text-emerald-700">
                    <Wallet className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  <div>
                    <h3 className="text-[13px] sm:text-sm font-semibold text-slate-900">
                      Thu chi cá nhân
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 sm:mt-1 leading-relaxed">
                      Ghi nhanh khoản thu, chi theo danh mục và tháng. Tổng hợp dòng tiền rõ ràng và
                      lưu tại tab <span className="font-mono text-slate-800">ThuChi</span>.
                    </p>
                  </div>
                </div>

                <div id="lich-viec" className="py-2.5 sm:py-4 flex items-start gap-3 sm:gap-4 scroll-mt-20">
                  <div className="flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-blue-50 text-blue-700">
                    <CalendarDays className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  <div>
                    <h3 className="text-[13px] sm:text-sm font-semibold text-slate-900">
                      Lịch công việc kiểu Google Calendar
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 sm:mt-1 leading-relaxed">
                      Xem theo Ngày, 3 Ngày, Tuần hoặc Tháng với lưới khung giờ trực quan. Chạm vào
                      khung giờ trống để lên lịch ngay tại tab{' '}
                      <span className="font-mono text-slate-800">CongViec</span>.
                    </p>
                  </div>
                </div>

                <div id="muc-tieu" className="py-2.5 sm:py-4 flex items-start gap-3 sm:gap-4 scroll-mt-20">
                  <div className="flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-amber-50 text-amber-700">
                    <Target className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  <div>
                    <h3 className="text-[13px] sm:text-sm font-semibold text-slate-900">
                      Mục tiêu cá nhân
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 sm:mt-1 leading-relaxed">
                      Theo dõi phần trăm hoàn thành, hạn chót và cập nhật tiến độ nhanh một chạm,
                      đồng bộ tại tab <span className="font-mono text-slate-800">MucTieu</span>.
                    </p>
                  </div>
                </div>

                <div id="dong-bo" className="pt-2.5 sm:pt-4 flex items-start gap-3 sm:gap-4">
                  <div className="flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-slate-100 text-slate-700">
                    <ArrowLeftRight className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  <div>
                    <h3 className="text-[13px] sm:text-sm font-semibold text-slate-900">
                      Đồng bộ hai chiều an toàn
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 sm:mt-1 leading-relaxed">
                      Chỉnh sửa trên điện thoại cập nhật ngay vào Google Sheet, hoặc nhập trực tiếp
                      trong Google Sheet để tự động tải về điện thoại.
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center gap-2 text-[11px] sm:text-xs text-slate-500">
                <ShieldCheck className="h-4 w-4 text-slate-400 shrink-0" />
                <span>Không lưu dữ liệu lên máy chủ bên thứ ba — bạn toàn quyền sở hữu file Sheet.</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
