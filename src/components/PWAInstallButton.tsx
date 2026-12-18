import { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card' | 'sidebar';
}

export function PWAInstallButton({ variant = 'compact' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full min-h-[30px] px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 transition-colors inline-flex items-center justify-center gap-1.5 overflow-hidden"
        >
          {isInstallable ? (
            <>
              <Download className="h-3.5 w-3.5 text-blue-700 shrink-0" />
              <span className="truncate">Cài ra màn hình chính</span>
            </>
          ) : (
            <>
              <Smartphone className="h-3.5 w-3.5 text-blue-700 shrink-0" />
              <span className="truncate">Mở trên điện thoại</span>
            </>
          )}
        </button>
      ) : variant === 'card' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 transition-colors inline-flex items-center justify-center gap-2 text-center leading-snug"
        >
          {isInstallable ? (
            <>
              <Download className="h-4 w-4 text-blue-700 shrink-0" />
              <span>Ghim ứng dụng lên màn hình chính</span>
            </>
          ) : (
            <>
              <Smartphone className="h-4 w-4 text-blue-700 shrink-0" />
              <span>Cách mở như app trên điện thoại</span>
            </>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          {isInstallable ? (
            <>
              <Download className="h-3.5 w-3.5 text-blue-700" />
              Thêm ra màn hình chính
            </>
          ) : (
            <>
              <Smartphone className="h-3.5 w-3.5 text-blue-700" />
              Thêm ra màn hình chính
            </>
          )}
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="pwa-guide-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Chạy trên điện thoại không cần App Store / CH Play
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Ghim trực tiếp webapp ra màn hình chính để mở toàn màn hình như ứng dụng thật.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Đóng hướng dẫn"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-slate-700">
              {isIOS ? (
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900">Trên iPhone / iPad (Safari)</p>
                  <p className="text-xs leading-relaxed">
                    1. Nhấn nút <strong>Chia sẻ (Share)</strong> ở thanh công cụ phía dưới trình duyệt Safari.
                  </p>
                  <p className="text-xs leading-relaxed">
                    2. Kéo xuống và chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong> rồi nhấn <strong>Thêm</strong>.
                  </p>
                </div>
              ) : (
                <>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5">
                    <p className="font-semibold text-slate-900">Trên Android (Chrome)</p>
                    <p className="text-xs leading-relaxed">
                      Nhấn biểu tượng <strong>⋮ (Menu)</strong> góc trên bên phải Chrome → chọn{' '}
                      <strong>Thêm vào màn hình chính</strong> hoặc <strong>Cài đặt ứng dụng</strong>.
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5">
                    <p className="font-semibold text-slate-900">Trên iPhone (Safari)</p>
                    <p className="text-xs leading-relaxed">
                      Nhấn nút <strong>Chia sẻ (Share)</strong> ở dưới → chọn{' '}
                      <strong>Thêm vào MH chính (Add to Home Screen)</strong>.
                    </p>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>Đang mất kết nối mạng — Dữ liệu sẽ đồng bộ Google Sheets khi có mạng lại.</span>
    </div>
  );
}
