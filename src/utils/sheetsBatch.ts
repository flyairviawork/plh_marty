import type { CalendarTask } from '../types';
import { TAB_NAMES, serializeTaskRow } from './sheetsCodec';

export interface SheetValueRangeUpdate {
  range: string;
  values: Array<Array<string | boolean>>;
}

/**
 * Splits an array into fixed-size chunks for Google Sheets batch API requests.
 */
export function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  if (items.length === 0) return [];
  const safeSize = Math.max(1, Math.floor(chunkSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
}

/**
 * Builds `values:batchUpdate` payload entries for updating multiple CongViec rows
 * in a single Google Sheets API write request.
 */
export function buildBatchUpdateTaskRanges(tasks: CalendarTask[]): SheetValueRangeUpdate[] {
  const dedupedByRow = new Map<number, CalendarTask>();
  for (const task of tasks) {
    if (task.rowIndex > 1) {
      dedupedByRow.set(task.rowIndex, task);
    }
  }
  return Array.from(dedupedByRow.values())
    .sort((a, b) => a.rowIndex - b.rowIndex)
    .map((task) => ({
      range: `${TAB_NAMES.CALENDAR}!A${task.rowIndex}:L${task.rowIndex}`,
      values: [serializeTaskRow(task)],
    }));
}

/**
 * Translates common Google Sheets / Calendar API quota and network errors into concise Vietnamese.
 */
export function formatGoogleApiError(status: number, rawMessage: string, serviceLabel: string): string {
  const lower = rawMessage.toLowerCase();
  if (
    status === 429 ||
    lower.includes('quota exceeded') ||
    lower.includes('rate limit') ||
    lower.includes('ratelimitexceeded') ||
    lower.includes('userratelimitexceeded')
  ) {
    return `${serviceLabel} đang tạm giới hạn tốc độ ghi (Google Quota). Vui lòng đợi khoảng 30–60 giây rồi bấm "Thử lại".`;
  }
  return rawMessage || `Lỗi kết nối ${serviceLabel} (${status})`;
}
