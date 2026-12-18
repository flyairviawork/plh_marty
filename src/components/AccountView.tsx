import { useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
  WalletCards,
} from 'lucide-react';
import type { AccountProfile, CalendarViewMode } from '../types';
import { formatVnd } from '../utils/domainMath';
import { DEFAULT_WALLETS, TAB_NAMES } from '../utils/sheetsCodec';

interface AccountViewProps {
  userEmail: string;
  userName: string;
  userPhotoUrl: string | null;
  spreadsheetTitle: string;
  profile: AccountProfile;
  isBusy: boolean;
  onSaveProfile: (nextProfile: AccountProfile) => void;
  onSwitchAccount: () => void;
  onRefreshSession: () => void;
  onClearLocalSheetCache: () => void;
  onSignOut: () => void;
}

export function AccountView({
  userEmail,
  userName,
  userPhotoUrl,
  spreadsheetTitle,
  profile,
  isBusy,
  onSaveProfile,
  onSwitchAccount,
  onRefreshSession,
  onClearLocalSheetCache,
  onSignOut,
}: AccountViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [monthlyBudgetInput, setMonthlyBudgetInput] = useState(
    profile.monthlyBudget > 0 ? String(profile.monthlyBudget) : ''
  );
  const [defaultTab, setDefaultTab] = useState<AccountProfile['defaultTab']>(profile.defaultTab);
  const [defaultCalendarView, setDefaultCalendarView] = useState<CalendarViewMode>(
    profile.defaultCalendarView
  );
  const [motto, setMotto] = useState(profile.motto);
  const [formError, setFormError] = useState<string | null>(null);

  const [newWallet, setNewWallet] = useState('');
  const [walletError, setWalletError] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  // Sync local form state when Google Sheets data refreshes
  useEffect(() => {
    setDisplayName(profile.displayName);
    setMonthlyBudgetInput(profile.monthlyBudget > 0 ? String(profile.monthlyBudget) : '');
    setDefaultTab(profile.defaultTab);
    setDefaultCalendarView(profile.defaultCalendarView);
    setMotto(profile.motto);
  }, [
    profile.displayName,
    profile.monthlyBudget,
    profile.defaultTab,
    profile.defaultCalendarView,
    profile.motto,
    profile.updatedAt,
  ]);

  useEffect(() => {
    setAvatarFailed(false);
  }, [userPhotoUrl]);

  const effectiveDisplayName = profile.displayName.trim() || userName.trim() || 'Người dùng cá nhân';
  const avatarInitial = (effectiveDisplayName || userEmail || 'P').charAt(0).toUpperCase();
  const parsedBudgetPreview = Number(monthlyBudgetInput.replace(/[^\d]/g, '')) || 0;

  const hasProfileChanges =
    displayName.trim() !== profile.displayName.trim() ||
    parsedBudgetPreview !== profile.monthlyBudget ||
    defaultTab !== profile.defaultTab ||
    defaultCalendarView !== profile.defaultCalendarView ||
    motto.trim() !== profile.motto.trim();

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const numericBudget = monthlyBudgetInput.trim()
      ? Number(monthlyBudgetInput.replace(/[^\d]/g, ''))
      : 0;

    if (!Number.isFinite(numericBudget) || numericBudget < 0) {
      setFormError('Ngân sách tháng phải là số nguyên không âm.');
      return;
    }

    setFormError(null);
    onSaveProfile({
      ...profile,
      displayName: displayName.trim(),
      monthlyBudget: Math.round(numericBudget),
      defaultTab,
      defaultCalendarView,
      motto: motto.trim(),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddWallet = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newWallet.trim();
    if (!trimmed) {
      setWalletError('Vui lòng nhập tên ví hoặc tài khoản ngân hàng.');
      return;
    }
    if (trimmed.includes(',')) {
      setWalletError('Tên ví không nên chứa dấu phẩy (,).');
      return;
    }
    const exists = profile.wallets.some((w) => w.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      setWalletError('Nguồn tiền này đã có trong danh sách.');
      return;
    }

    setWalletError(null);
    setNewWallet('');
    onSaveProfile({
      ...profile,
      wallets: [...profile.wallets, trimmed],
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRemoveWallet = (walletToRemove: string) => {
    if (profile.wallets.length <= 1) return;
    onSaveProfile({
      ...profile,
      wallets: profile.wallets.filter((w) => w !== walletToRemove),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleResetDefaultWallets = () => {
    onSaveProfile({
      ...profile,
      wallets: [...DEFAULT_WALLETS],
      updatedAt: new Date().toISOString(),
    });
  };

  const isDefaultWallets =
    profile.wallets.length === DEFAULT_WALLETS.length &&
    profile.wallets.every((w, i) => w === DEFAULT_WALLETS[i]);

  return (
    <div className="space-y-3 sm:space-y-6 max-w-4xl">
      {/* Section 1: Active Google Account */}
      <section className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 space-y-3 sm:space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            {userPhotoUrl && !avatarFailed ? (
              <img
                src={userPhotoUrl}
                alt={effectiveDisplayName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="h-11 w-11 sm:h-14 sm:w-14 rounded-xl sm:rounded-2xl object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-11 w-11 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-xl sm:rounded-2xl bg-blue-700 text-white font-display text-lg sm:text-xl font-extrabold"
              >
                {avatarInitial}
              </div>
            )}

            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {effectiveDisplayName}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 truncate">{userEmail}</p>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">
                Đăng nhập Google
                <span aria-hidden="true"> · </span>
                Bảng tính: <span className="text-slate-700 font-medium">{spreadsheetTitle}</span>
              </p>
              {profile.motto && (
                <p className="text-[11px] sm:text-xs text-slate-600 italic mt-1 line-clamp-2">
                  “{profile.motto}”
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="pt-2.5 sm:pt-4 border-t border-slate-100 flex flex-wrap items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={onSwitchAccount}
            disabled={isBusy}
            className="min-h-[36px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap disabled:opacity-60"
          >
            <Users className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            Đổi tài khoản Google
          </button>

          <button
            type="button"
            onClick={onRefreshSession}
            disabled={isBusy}
            className="min-h-[36px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            Làm mới phiên
          </button>

          <button
            type="button"
            onClick={onSignOut}
            disabled={isBusy}
            className="min-h-[36px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-xs sm:text-sm font-semibold text-slate-700 transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap sm:ml-auto disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            Đăng xuất
          </button>
        </div>
      </section>

      {/* Section 2: Personal Profile & App Preferences (2-way synced with tab TaiKhoan) */}
      <section className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 space-y-3.5 sm:space-y-5">
        <div className="flex items-start gap-2.5 sm:gap-3">
          <div className="flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-blue-50 text-blue-700">
            <UserCog className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Hồ sơ & Tùy chỉnh cá nhân
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
              Lưu 2 chiều vào tab <span className="font-mono text-slate-700">{TAB_NAMES.ACCOUNT}</span>{' '}
              trên Google Sheet của bạn để giữ đồng bộ giữa điện thoại và máy tính.
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveSettings} className="space-y-3 sm:space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label
                htmlFor="account-display-name"
                className="block text-[11px] sm:text-xs font-medium text-slate-700 mb-1 sm:mb-1.5"
              >
                Tên hiển thị trong ứng dụng
              </label>
              <input
                id="account-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={userName || 'Ví dụ: Marty'}
                className="w-full min-h-[38px] sm:min-h-[44px] rounded-lg sm:rounded-xl border border-slate-300 bg-white px-3 sm:px-3.5 text-[13px] sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label
                htmlFor="account-monthly-budget"
                className="block text-[11px] sm:text-xs font-medium text-slate-700 mb-1 sm:mb-1.5"
              >
                Hạn mức chi tiêu mỗi tháng (VNĐ)
              </label>
              <input
                id="account-monthly-budget"
                type="number"
                inputMode="numeric"
                min="0"
                step="100000"
                value={monthlyBudgetInput}
                onChange={(e) => {
                  setMonthlyBudgetInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Để trống hoặc 0 nếu không đặt hạn mức"
                className="w-full min-h-[38px] sm:min-h-[44px] rounded-lg sm:rounded-xl border border-slate-300 bg-white px-3 sm:px-3.5 text-[13px] sm:text-sm font-semibold tabular-nums text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
              <p className="mt-1 text-[11px] sm:text-xs text-slate-500 tabular-nums">
                {parsedBudgetPreview > 0
                  ? `Hiển thị cảnh báo ngân sách tại tab Thu chi: ${formatVnd(parsedBudgetPreview)} / tháng`
                  : 'Chưa bật giới hạn chi tiêu tháng'}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {[5_000_000, 10_000_000, 15_000_000, 20_000_000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMonthlyBudgetInput(String(preset))}
                    className="min-h-[30px] sm:min-h-[34px] px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] sm:text-xs font-semibold text-slate-700 tabular-nums transition-colors"
                  >
                    {preset / 1_000_000} triệu
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
            <div>
              <label
                htmlFor="account-default-tab"
                className="block text-[11px] sm:text-xs font-medium text-slate-700 mb-1 sm:mb-1.5"
              >
                Màn hình mặc định
              </label>
              <select
                id="account-default-tab"
                value={defaultTab}
                onChange={(e) => setDefaultTab(e.target.value as AccountProfile['defaultTab'])}
                className="w-full min-h-[38px] sm:min-h-[44px] rounded-lg sm:rounded-xl border border-slate-300 bg-white px-2.5 sm:px-3.5 text-[13px] sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="calendar">Lịch công việc</option>
                <option value="finance">Thu chi cá nhân</option>
                <option value="goals">Mục tiêu cá nhân</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="account-default-cal"
                className="block text-[11px] sm:text-xs font-medium text-slate-700 mb-1 sm:mb-1.5"
              >
                Chế độ xem lịch
              </label>
              <select
                id="account-default-cal"
                value={defaultCalendarView}
                onChange={(e) => setDefaultCalendarView(e.target.value as CalendarViewMode)}
                className="w-full min-h-[38px] sm:min-h-[44px] rounded-lg sm:rounded-xl border border-slate-300 bg-white px-2.5 sm:px-3.5 text-[13px] sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="day">Theo Ngày</option>
                <option value="3day">3 Ngày</option>
                <option value="week">Theo Tuần</option>
                <option value="month">Theo Tháng</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="account-motto"
              className="block text-[11px] sm:text-xs font-medium text-slate-700 mb-1 sm:mb-1.5"
            >
              Ghi chú / Khẩu hiệu cá nhân
            </label>
            <input
              id="account-motto"
              type="text"
              value={motto}
              onChange={(e) => setMotto(e.target.value)}
              placeholder="Ví dụ: Kỷ luật mỗi ngày, tự do tài chính bền vững"
              className="w-full min-h-[38px] sm:min-h-[44px] rounded-lg sm:rounded-xl border border-slate-300 bg-white px-3 sm:px-3.5 text-[13px] sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {formError && <p className="text-xs text-rose-600">{formError}</p>}

          <div className="pt-1 sm:pt-2 flex items-center justify-between gap-2.5 sm:gap-3 flex-wrap">
            <p className="text-[11px] sm:text-xs text-slate-500">
              {hasProfileChanges
                ? 'Có thay đổi chưa lưu lên Google Sheet.'
                : 'Cấu hình hiện tại đã khớp với Google Sheet.'}
            </p>
            <button
              type="submit"
              disabled={isBusy || !hasProfileChanges}
              className="min-h-[38px] sm:min-h-[44px] px-4 sm:px-5 py-2 sm:py-2.5 rounded-lg sm:rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              Lưu cấu hình vào Sheet
            </button>
          </div>
        </form>
      </section>

      {/* Section 3: Custom Wallets / Payment Sources */}
      <section className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3">
          <div className="flex items-start gap-2.5 sm:gap-3">
            <div className="flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-emerald-50 text-emerald-700">
              <WalletCards className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Ví & Nguồn tiền cá nhân
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                Hiển thị trực tiếp trong mục Phương thức khi ghi thu chi mới.
              </p>
            </div>
          </div>

          {!isDefaultWallets && (
            <button
              type="button"
              onClick={handleResetDefaultWallets}
              disabled={isBusy}
              className="min-h-[32px] sm:min-h-[38px] px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Khôi phục mặc định
            </button>
          )}
        </div>

        <ul className="divide-y divide-slate-100 rounded-lg sm:rounded-xl border border-slate-200/80 px-3 sm:px-4">
          {profile.wallets.map((wallet) => (
            <li key={wallet} className="py-2 sm:py-3 flex items-center justify-between gap-2.5 sm:gap-3">
              <span className="text-[13px] sm:text-sm font-medium text-slate-900 truncate">{wallet}</span>
              <button
                type="button"
                onClick={() => handleRemoveWallet(wallet)}
                disabled={isBusy || profile.wallets.length <= 1}
                aria-label={`Xóa nguồn tiền ${wallet}`}
                title={
                  profile.wallets.length <= 1
                    ? 'Cần giữ lại ít nhất 1 nguồn tiền'
                    : `Xóa nguồn tiền ${wallet}`
                }
                className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-400"
              >
                <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            </li>
          ))}
        </ul>

        <form onSubmit={handleAddWallet} className="flex flex-col sm:flex-row gap-2 sm:gap-2.5">
          <input
            type="text"
            value={newWallet}
            onChange={(e) => {
              setNewWallet(e.target.value);
              if (walletError) setWalletError(null);
            }}
            placeholder="Thêm ngân hàng hoặc ví (VD: Vietcombank, MoMo)..."
            aria-label="Tên ví hoặc tài khoản mới"
            className="flex-1 min-h-[38px] sm:min-h-[44px] rounded-lg sm:rounded-xl border border-slate-300 bg-white px-3 sm:px-3.5 text-[13px] sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
          <button
            type="submit"
            disabled={isBusy}
            className="min-h-[38px] sm:min-h-[44px] px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            Thêm nguồn tiền
          </button>
        </form>
        {walletError && <p className="text-xs text-rose-600">{walletError}</p>}
      </section>

      {/* Section 4: Permissions & Device Privacy */}
      <section className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 space-y-3 sm:space-y-4">
        <div className="flex items-start gap-2.5 sm:gap-3">
          <div className="flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-slate-100 text-slate-700">
            <ShieldCheck className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Quyền Google Workspace & Bảo mật thiết bị
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 sm:mt-1 leading-relaxed">
              Dữ liệu chỉ lưu trực tiếp trong Google Sheet thuộc tài khoản của bạn. Mã truy cập
              OAuth chỉ giữ tạm trong bộ nhớ khi mở ứng dụng và tự hủy khi bạn đóng hoặc đăng xuất.
            </p>
          </div>
        </div>

        <div className="space-y-1.5 sm:space-y-2 text-[11px] sm:text-xs text-slate-600 rounded-lg sm:rounded-xl bg-slate-50 border border-slate-200/80 p-3 sm:p-4">
          <p>
            <span className="font-semibold text-slate-900">Google Sheets:</span> Đọc và cập nhật 2
            chiều 4 trang tính ({TAB_NAMES.FINANCE}, {TAB_NAMES.CALENDAR}, {TAB_NAMES.GOALS},{' '}
            {TAB_NAMES.ACCOUNT}) sau khi bạn xác nhận.
          </p>
          <p>
            <span className="font-semibold text-slate-900">Google Drive (giới hạn tệp ứng dụng):</span>{' '}
            Chỉ tìm và mở bảng tính do ứng dụng này tạo hoặc được bạn chọn kết nối.
          </p>
        </div>

        <div className="pt-0.5 sm:pt-1 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <a
            href="https://myaccount.google.com/permissions"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] sm:min-h-[42px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            Quản lý quyền tài khoản Google
            <ExternalLink className="h-3.5 w-3.5" />
          </a>

          <button
            type="button"
            onClick={onClearLocalSheetCache}
            disabled={isBusy}
            className="min-h-[36px] sm:min-h-[42px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            Chọn lại Google Sheet trên trình duyệt này
          </button>
        </div>
      </section>
    </div>
  );
}
