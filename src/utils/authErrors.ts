export function formatGoogleAuthError(err: unknown, currentHost?: string): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const message = err instanceof Error ? err.message : '';
  const host = currentHost || (typeof window !== 'undefined' ? window.location.hostname : '');

  switch (code) {
    case 'auth/unauthorized-domain':
      return host
        ? `Tên miền "${host}" chưa được cấp phép đăng nhập Google. Vào Firebase Console → Authentication → Settings → Authorized domains và thêm "${host}".`
        : 'Tên miền hiện tại chưa được cấp phép trong Firebase Authentication (Authorized domains).';
    case 'auth/popup-blocked':
      return 'Trình duyệt đã chặn cửa sổ đăng nhập Google. Vui lòng bật cho phép pop-up hoặc mở trực tiếp bằng Chrome / Safari rồi thử lại.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất. Nhấn "Đăng nhập bằng Google" để thử lại.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Trình duyệt hiện tại không hỗ trợ cửa sổ đăng nhập Google (ví dụ trình duyệt nhúng trong Zalo/Facebook). Hãy mở link trực tiếp bằng Chrome hoặc Safari.';
    case 'auth/network-request-failed':
      return 'Không thể kết nối tới máy chủ Google. Vui lòng kiểm tra kết nối mạng và thử lại.';
    case 'auth/internal-error':
      return 'Lỗi tạm thời khi kết nối Google Auth. Vui lòng tải lại trang và thử lại.';
    default:
      if (code) {
        return `Đăng nhập Google thất bại (${code}). Vui lòng thử lại hoặc kiểm tra cấu hình tên miền trong Firebase.`;
      }
      if (message) {
        return `Đăng nhập Google thất bại: ${message}`;
      }
      return 'Đăng nhập Google chưa hoàn tất. Vui lòng cho phép cửa sổ bật lên và thử lại.';
  }
}
