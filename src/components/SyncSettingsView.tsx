import { useState } from 'react';
import {
  ArrowLeftRight,
  CalendarCheck2,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Link2,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import type { DriveSpreadsheetItem } from '../types';
import {
  ACCOUNT_HEADERS,
  CALENDAR_HEADERS,
  DEBTS_HEADERS,
  DEBT_HISTORY_HEADERS,
  FINANCE_HEADERS,
  GOALS_HEADERS,
  TAB_NAMES,
  extractSpreadsheetId,
} from '../utils/sheetsCodec';
import { PWAInstallButton } from './PWAInstallButton';

interface SyncSettingsViewProps {
  userEmail: string;
  userName: string;
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  driveFiles: DriveSpreadsheetItem[];
  lastSyncedAt: string | null;
  isSyncing: boolean;
  autoSyncEnabled: boolean;
  counts: {
    transactions: number;
    tasks: number;
    goals: number;
    debts: number;
    debtRepayments: number;
  };
  googleCalendarCount: number;
  pendingCalendarSyncCount: number;
  calendarSyncEnabled: boolean;
  isSyncingCalendar: boolean;
  calendarPermissionNeeded: boolean;
  onToggleCalendarSync: (enabled: boolean) => void;
  onSyncGoogleCalendar: () => void;
  onGrantCalendarPermission: () => void;
  onToggleAutoSync: (enabled: boolean) => void;
  onSyncNow: () => void;
  onConnectDifferentSheet: (newSpreadsheetId: string) => void;
  onCreateNewSheet: () => void;
  onSignOut: () => void;
}

export function SyncSettingsView({
  userEmail,
  userName,
  spreadsheetId,
  spreadsheetTitle,
  spreadsheetUrl,
  driveFiles,
  lastSyncedAt,
  isSyncing,
  autoSyncEnabled,
  counts,
  googleCalendarCount,
  pendingCalendarSyncCount,
  calendarSyncEnabled,
  isSyncingCalendar,
  calendarPermissionNeeded,
  onToggleCalendarSync,
  onSyncGoogleCalendar,
  onGrantCalendarPermission,
  onToggleAutoSync,
  onSyncNow,
  onConnectDifferentSheet,
  onCreateNewSheet,
  onSignOut,
}: SyncSettingsViewProps) {
  const [newUrl, setNewUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  const handleSwitchSheet = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedId = extractSpreadsheetId(newUrl);
    if (!parsedId) {
      setUrlError('Vui lòng dán đúng đường dẫn Google Sheet hoặc Spreadsheet ID hợp lệ.');
      return;
    }
    setUrlError(null);
    setNewUrl('');
    onConnectDifferentSheet(parsedId);
  };

  return (
    <div className="space-y-2 sm:space-y-3 max-w-4xl">
      {/* Connected Spreadsheet & Google Drive Card */}
      <section className="rounded-lg sm:rounded-xl bg-white border border-slate-200 p-2.5 sm:p-4 space-y-2 sm:space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-3">
          <div className="flex items-start gap-2 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate leading-tight">
                {spreadsheetTitle}
              </h2>
              <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 truncate">
                Drive: <span className="text-slate-800 font-medium">{userEmail}</span>
                {lastSyncedAt && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">Đồng bộ {lastSyncedAt}</span>
                  </>
                )}
              </p>
              <p className="text-[10px] font-mono text-slate-400 truncate">
                ID: {spreadsheetId}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onSyncNow}
              disabled={isSyncing}
              className="min-h-[30px] sm:min-h-[34px] px-2.5 sm:px-3 py-1 rounded-md sm:rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] sm:text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-60"
            >
              {isSyncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Cấu hình / Đồng bộ lại Sheet
            </button>

            <a
              href={spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[30px] sm:min-h-[34px] px-2.5 py-1 rounded-md sm:rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] sm:text-xs font-semibold text-slate-800 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
            >
              Mở Sheet
              <ExternalLink className="h-3 w-3" />
            </a>

            <a
              href="https://drive.google.com/drive/my-drive"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[30px] sm:min-h-[34px] px-2.5 py-1 rounded-md sm:rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] sm:text-xs font-semibold text-slate-800 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
            >
              <FolderOpen className="h-3.5 w-3.5 text-blue-700" />
              Drive
            </a>
          </div>
        </div>

        {/* Record counts */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-2 border-t border-slate-100">
          <div className="rounded-md bg-slate-50 px-2 py-1">
            <p className="text-[10px] text-slate-500">Tab {TAB_NAMES.FINANCE}</p>
            <p className="font-display text-sm sm:text-base font-bold text-slate-900 tabular-nums">
              {counts.transactions} dòng
            </p>
          </div>
          <div className="rounded-md bg-slate-50 px-2 py-1">
            <p className="text-[10px] text-slate-500">Tab {TAB_NAMES.CALENDAR}</p>
            <p className="font-display text-sm sm:text-base font-bold text-slate-900 tabular-nums">
              {counts.tasks} dòng
            </p>
          </div>
          <div className="rounded-md bg-slate-50 px-2 py-1">
            <p className="text-[10px] text-slate-500">Tab {TAB_NAMES.GOALS}</p>
            <p className="font-display text-sm sm:text-base font-bold text-slate-900 tabular-nums">
              {counts.goals} dòng
            </p>
          </div>
          <div className="rounded-md bg-slate-50 px-2 py-1">
            <p className="text-[10px] text-slate-500">Tab {TAB_NAMES.DEBTS}</p>
            <p className="font-display text-sm sm:text-base font-bold text-slate-900 tabular-nums">
              {counts.debts} dòng
            </p>
          </div>
          <div className="rounded-md bg-slate-50 px-2 py-1">
            <p className="text-[10px] text-slate-500">Tab {TAB_NAMES.DEBT_HISTORY}</p>
            <p className="font-display text-sm sm:text-base font-bold text-slate-900 tabular-nums">
              {counts.debtRepayments} dòng
            </p>
          </div>
        </div>

        {/* Auto-sync toggle */}
        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2.5">
          <div>
            <p className="text-xs font-semibold text-slate-900">
              Tự động cập nhật từ Google Sheet
            </p>
            <p className="text-[10px] sm:text-[11px] text-slate-500">
              Tải lại tự động khi mở lại app hoặc mỗi 45 giây.
            </p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={autoSyncEnabled}
              onChange={(e) => onToggleAutoSync(e.target.checked)}
              aria-label="Bật tự động đồng bộ từ Google Sheet"
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-slate-200 rounded-full peer peer-checked:bg-blue-700 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-600/40 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-transform peer-checked:translate-x-4" />
          </label>
        </div>
      </section>

      {/* Google Calendar 2-Way Sync Card */}
      <section className="rounded-lg sm:rounded-xl bg-white border border-slate-200 p-2.5 sm:p-4 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-700">
              <CalendarCheck2 className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                Đồng bộ 2 chiều Google Calendar
              </h3>
              <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {calendarPermissionNeeded
                  ? 'Chưa cấp quyền truy cập Google Calendar cho phiên hiện tại.'
                  : `${googleCalendarCount} sự kiện trên lịch chính · ${
                      pendingCalendarSyncCount > 0
                        ? `${pendingCalendarSyncCount} mục chờ đồng bộ`
                        : 'Đã đồng bộ khớp'
                    }`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {calendarPermissionNeeded ? (
              <button
                type="button"
                onClick={onGrantCalendarPermission}
                className="min-h-[30px] px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold whitespace-nowrap"
              >
                Cấp quyền Google Calendar
              </button>
            ) : (
              <button
                type="button"
                onClick={onSyncGoogleCalendar}
                disabled={isSyncingCalendar}
                className="min-h-[30px] px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-60"
              >
                {isSyncingCalendar ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {pendingCalendarSyncCount > 0
                  ? `Đồng bộ GCal (${pendingCalendarSyncCount})`
                  : 'Đồng bộ Google Calendar'}
              </button>
            )}

            <a
              href="https://calendar.google.com/calendar/u/0/r"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[30px] px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
            >
              Mở Google Calendar
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2.5">
          <div>
            <p className="text-xs font-semibold text-slate-900">
              Mặc định đồng bộ công việc mới lên Google Calendar
            </p>
            <p className="text-[10px] sm:text-[11px] text-slate-500">
              Khi thêm, sửa hoặc hoàn thành công việc trên app sẽ cập nhật cả Google Calendar và Sheet.
            </p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={calendarSyncEnabled}
              onChange={(e) => onToggleCalendarSync(e.target.checked)}
              aria-label="Mặc định đồng bộ công việc mới lên Google Calendar"
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-slate-200 rounded-full peer peer-checked:bg-blue-700 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-600/40 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-transform peer-checked:translate-x-4" />
          </label>
        </div>
      </section>

      {/* Run on Phone without App Store / CH Play Card */}
      <section className="rounded-lg sm:rounded-xl bg-white border border-slate-200 p-2.5 sm:p-4 space-y-2">
        <div className="flex items-start gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-700">
            <Smartphone className="h-3.5 w-3.5" />
          </div>
          <div>
            <h3 className="font-display text-xs sm:text-sm font-bold text-slate-900 leading-tight">
              Ghim ra màn hình chính (không cần App Store / CH Play)
            </h3>
            <p className="text-[10px] sm:text-[11px] text-slate-600 mt-0.5 leading-snug">
              Mở bằng Chrome (Android) hoặc Safari (iPhone) và thêm ra màn hình chính để chạy toàn màn hình.
            </p>
          </div>
        </div>
        <PWAInstallButton variant="card" />
      </section>

      {/* Direct Google Sheet Editing Guide */}
      <section className="rounded-lg sm:rounded-xl bg-white border border-slate-200 p-2.5 sm:p-4 space-y-2">
        <div className="flex items-start gap-2">
          <ArrowLeftRight className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-display text-xs sm:text-sm font-bold text-slate-900 leading-tight">
              Cấu trúc 6 tab Google Sheets (tự động khởi tạo &amp; đồng bộ 2 chiều)
            </h3>
            <p className="text-[10px] sm:text-[11px] text-slate-600 mt-0.5 leading-snug">
              Tự động kiểm tra và tạo đủ các tab chuẩn mà không ảnh hưởng dữ liệu cũ. Hỗ trợ sửa trực tiếp trong Sheet (ngày{' '}
              <span className="font-mono">DD/MM/YYYY</span> hoặc{' '}
              <span className="font-mono">YYYY-MM-DD</span>).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px] sm:text-[11px]">
          <div className="rounded-md bg-slate-50 border border-slate-200/80 p-2">
            <p className="font-semibold text-slate-900">1. {TAB_NAMES.FINANCE}</p>
            <p className="font-mono text-slate-600 mt-0.5 break-words leading-tight">
              {FINANCE_HEADERS.join(' | ')}
            </p>
          </div>
          <div className="rounded-md bg-slate-50 border border-slate-200/80 p-2">
            <p className="font-semibold text-slate-900">2. {TAB_NAMES.CALENDAR}</p>
            <p className="font-mono text-slate-600 mt-0.5 break-words leading-tight">
              {CALENDAR_HEADERS.join(' | ')}
            </p>
          </div>
          <div className="rounded-md bg-slate-50 border border-slate-200/80 p-2">
            <p className="font-semibold text-slate-900">3. {TAB_NAMES.GOALS}</p>
            <p className="font-mono text-slate-600 mt-0.5 break-words leading-tight">
              {GOALS_HEADERS.join(' | ')}
            </p>
          </div>
          <div className="rounded-md bg-slate-50 border border-slate-200/80 p-2">
            <p className="font-semibold text-slate-900">4. {TAB_NAMES.ACCOUNT}</p>
            <p className="font-mono text-slate-600 mt-0.5 break-words leading-tight">
              {ACCOUNT_HEADERS.join(' | ')}
            </p>
          </div>
          <div className="rounded-md bg-slate-50 border border-slate-200/80 p-2">
            <p className="font-semibold text-slate-900">5. {TAB_NAMES.DEBTS}</p>
            <p className="font-mono text-slate-600 mt-0.5 break-words leading-tight">
              {DEBTS_HEADERS.join(' | ')}
            </p>
          </div>
          <div className="rounded-md bg-slate-50 border border-slate-200/80 p-2">
            <p className="font-semibold text-slate-900">6. {TAB_NAMES.DEBT_HISTORY}</p>
            <p className="font-mono text-slate-600 mt-0.5 break-words leading-tight">
              {DEBT_HISTORY_HEADERS.join(' | ')}
            </p>
          </div>
        </div>
      </section>

      {/* Switch Sheet or Account */}
      <section className="rounded-lg sm:rounded-xl bg-white border border-slate-200 p-2.5 sm:p-4 space-y-2 sm:space-y-2.5">
        <div className="flex items-center gap-1.5">
          <Link2 className="h-3.5 w-3.5 text-slate-600" />
          <h3 className="font-display text-xs sm:text-sm font-bold text-slate-900">
            Đổi Google Sheet trong Google Drive
          </h3>
        </div>

        {driveFiles.length > 1 && (
          <div className="space-y-1">
            <p className="text-[10px] sm:text-[11px] font-medium text-slate-600">
              Bảng tính hiện có trong Drive:
            </p>
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200/80 px-2.5">
              {driveFiles.map((file) => {
                const isCurrent = file.id === spreadsheetId;
                return (
                  <li key={file.id} className="py-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900 truncate">{file.name}</p>
                      <p className="text-[10px] text-slate-500">
                        {isCurrent ? 'Đang kết nối' : 'Nhấn để chuyển'}
                      </p>
                    </div>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => onConnectDifferentSheet(file.id)}
                        disabled={isSyncing}
                        className="min-h-[26px] px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-800 whitespace-nowrap shrink-0"
                      >
                        Chuyển
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <form onSubmit={handleSwitchSheet} className="flex gap-1.5">
          <input
            type="text"
            value={newUrl}
            onChange={(e) => {
              setNewUrl(e.target.value);
              if (urlError) setUrlError(null);
            }}
            placeholder="Dán link Google Sheet khác hoặc Spreadsheet ID..."
            aria-label="Đường dẫn Google Sheet mới"
            className="flex-1 min-w-0 min-h-[30px] sm:min-h-[34px] rounded-md sm:rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
          <button
            type="submit"
            disabled={isSyncing}
            className="min-h-[30px] sm:min-h-[34px] px-2.5 sm:px-3 py-1 rounded-md sm:rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] sm:text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0"
          >
            Chuyển Sheet
          </button>
        </form>
        {urlError && <p className="text-[11px] text-rose-600">{urlError}</p>}

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={onCreateNewSheet}
            disabled={isSyncing}
            className="min-h-[30px] px-2.5 py-1 rounded-md text-[11px] font-semibold text-blue-700 hover:bg-blue-50 inline-flex items-center gap-1"
          >
            <Plus className="h-3.5 w-3.5" />
            Tạo Sheet mới
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[30px] px-2.5 py-1 rounded-md border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Đăng xuất ({userName || userEmail})
          </button>
        </div>
      </section>
    </div>
  );
}

