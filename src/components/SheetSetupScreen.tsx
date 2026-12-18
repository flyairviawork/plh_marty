import { useState } from 'react';
import { ExternalLink, FileSpreadsheet, FolderOpen, Link2, Loader2, LogOut, Plus } from 'lucide-react';
import type { DriveSpreadsheetItem } from '../types';
import { extractSpreadsheetId } from '../utils/sheetsCodec';

interface SheetSetupScreenProps {
  userEmail: string;
  userName: string;
  driveFiles: DriveSpreadsheetItem[];
  isBusy: boolean;
  error: string | null;
  onCreateNewSheet: () => void;
  onConnectExistingSheet: (spreadsheetId: string) => void;
  onSignOut: () => void;
}

export function SheetSetupScreen({
  userEmail,
  userName,
  driveFiles,
  isBusy,
  error,
  onCreateNewSheet,
  onConnectExistingSheet,
  onSignOut,
}: SheetSetupScreenProps) {
  const [sheetInput, setSheetInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);

  const handleSubmitExisting = (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(sheetInput);
    if (!id) {
      setInputError('Vui lòng dán đúng đường dẫn Google Sheets hoặc mã Spreadsheet ID hợp lệ.');
      return;
    }
    setInputError(null);
    onConnectExistingSheet(id);
  };

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-3.5 sm:px-5 h-12 sm:h-14 flex items-center justify-between gap-3 sm:gap-4">
          <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0">
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/navbar-logo-2x_11117baa.png`}
              alt="PLH-Marty"
              referrerPolicy="no-referrer"
              className="h-7 sm:h-9 w-auto object-contain shrink-0"
            />
            <span className="font-display text-sm sm:text-base font-extrabold text-slate-900">
              PLH-Marty
            </span>
          </span>
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <span className="text-[11px] sm:text-xs text-slate-500 truncate">{userEmail}</span>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[34px] sm:min-h-[40px] px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              Đăng xuất
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-2xl px-3.5 sm:px-5 py-4 sm:py-12">
        <div className="space-y-3.5 sm:space-y-6">
          <div>
            <p className="text-[11px] sm:text-xs font-medium text-blue-700">Liên kết Google Drive & Google Sheets</p>
            <h1 className="font-display text-xl sm:text-3xl font-extrabold text-slate-900 mt-0.5 sm:mt-1 text-balance">
              Chọn Google Sheet lưu dữ liệu cho {userName || userEmail}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1.5 sm:mt-2 leading-relaxed">
              Tất cả khoản thu chi, lịch công việc và mục tiêu cá nhân sẽ được lưu và đồng bộ 2
              chiều ngay trong file Google Sheets trên Google Drive của bạn.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs sm:text-sm text-rose-800"
            >
              {error}
            </div>
          )}

          {driveFiles.length > 0 && (
            <section className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 space-y-2.5 sm:space-y-3.5">
              <div className="flex items-center justify-between gap-2.5 sm:gap-3">
                <div className="flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 sm:h-5 sm:w-5 text-blue-700 shrink-0" />
                  <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                    Bảng tính đã có trên Google Drive của bạn
                  </h2>
                </div>
                <a
                  href="https://drive.google.com/drive/my-drive"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                >
                  Mở Drive
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <ul className="divide-y divide-slate-100">
                {driveFiles.map((file) => (
                  <li key={file.id} className="py-2 sm:py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5 sm:gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] sm:text-sm font-semibold text-slate-900 truncate">{file.name}</p>
                      <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">
                        {file.modifiedTime
                          ? `Cập nhật ${new Date(file.modifiedTime).toLocaleDateString('vi-VN')}`
                          : file.id}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onConnectExistingSheet(file.id)}
                      disabled={isBusy}
                      className="min-h-[34px] sm:min-h-[40px] px-3 sm:px-3.5 py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-800 whitespace-nowrap shrink-0"
                    >
                      Chọn file này
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Option 1: Create new spreadsheet */}
          <section className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 space-y-3 sm:space-y-4">
            <div className="flex items-start gap-2.5 sm:gap-3.5">
              <div className="flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-emerald-50 text-emerald-700">
                <FileSpreadsheet className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
              <div>
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  Tạo Google Sheet mới tự động (Khuyên dùng)
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5 sm:mt-1 leading-relaxed">
                  Tạo bảng tính <span className="font-medium text-slate-900">Nhịp Sống - Quản Lý Cá Nhân</span> trong
                  Google Drive của bạn với sẵn 4 trang tính chuẩn: <span className="font-mono text-[11px] sm:text-xs">ThuChi</span>,{' '}
                  <span className="font-mono text-[11px] sm:text-xs">CongViec</span>,{' '}
                  <span className="font-mono text-[11px] sm:text-xs">MucTieu</span> và{' '}
                  <span className="font-mono text-[11px] sm:text-xs">TaiKhoan</span>.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onCreateNewSheet}
              disabled={isBusy}
              className="w-full min-h-[42px] sm:min-h-[48px] px-4 sm:px-5 py-2.5 sm:py-3 rounded-lg sm:rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Tạo Google Sheet mới trong Drive của tôi
            </button>
          </section>

          {/* Option 2: Connect existing Google Sheet */}
          <section className="rounded-xl sm:rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 space-y-3 sm:space-y-4">
            <div className="flex items-start gap-2.5 sm:gap-3.5">
              <div className="flex h-9 w-9 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-slate-100 text-slate-700">
                <Link2 className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
              <div>
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  Hoặc kết nối Google Sheet có sẵn
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5 sm:mt-1 leading-relaxed">
                  Dán đường dẫn (URL) hoặc ID của một Google Sheet đã tạo trong tài khoản của bạn.
                  Ứng dụng sẽ giữ nguyên dữ liệu cũ và tự bổ sung các tab còn thiếu nếu cần.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitExisting} className="space-y-2.5 sm:space-y-3">
              <div>
                <label htmlFor="existing-sheet-url" className="block text-[11px] sm:text-xs font-medium text-slate-700 mb-1 sm:mb-1.5">
                  Đường dẫn Google Sheet hoặc Spreadsheet ID
                </label>
                <input
                  id="existing-sheet-url"
                  type="text"
                  value={sheetInput}
                  onChange={(e) => {
                    setSheetInput(e.target.value);
                    if (inputError) setInputError(null);
                  }}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full min-h-[38px] sm:min-h-[44px] rounded-lg sm:rounded-xl border border-slate-300 bg-white px-3 sm:px-3.5 py-2 text-[13px] sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
                {inputError && <p className="mt-1 text-xs text-rose-600">{inputError}</p>}
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full min-h-[38px] sm:min-h-[44px] px-4 py-2 sm:py-2.5 rounded-lg sm:rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 transition-colors disabled:opacity-60"
              >
                Kết nối bảng tính này
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
