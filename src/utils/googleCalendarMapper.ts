import type { CalendarTask, TaskColor, TaskPriority } from '../types';
import { addDays } from './domainMath';

export interface GoogleCalendarEventDateTime {
  date?: string; // YYYY-MM-DD (all-day)
  dateTime?: string; // RFC3339 timestamp
  timeZone?: string;
}

export interface GoogleCalendarEvent {
  id: string;
  status?: 'confirmed' | 'tentative' | 'cancelled' | string;
  htmlLink?: string;
  summary?: string;
  description?: string;
  location?: string;
  colorId?: string;
  updated?: string;
  start?: GoogleCalendarEventDateTime;
  end?: GoogleCalendarEventDateTime;
  extendedProperties?: {
    private?: Record<string, string>;
    shared?: Record<string, string>;
  };
}

export interface GoogleCalendarEventWritePayload {
  summary: string;
  description?: string;
  colorId: string;
  start: GoogleCalendarEventDateTime;
  end: GoogleCalendarEventDateTime;
  extendedProperties: {
    private: {
      plhTaskId: string;
      plhPriority: TaskPriority;
      plhCompleted: string;
      plhColor: TaskColor;
    };
  };
}

export interface CalendarSyncPlan {
  toPushToGoogle: CalendarTask[];
  toPullToSheet: CalendarTask[];
  toUpdateInSheet: Array<{ sheetTask: CalendarTask; fromGoogle: CalendarTask }>;
  toUpdateInGoogle: Array<{ sheetTask: CalendarTask; googleEventId: string }>;
  totalOperations: number;
}

const TASK_COLOR_TO_GCAL_ID: Record<TaskColor, string> = {
  blue: '9',
  emerald: '10',
  amber: '5',
  rose: '11',
  violet: '3',
  slate: '8',
};

const GCAL_ID_TO_TASK_COLOR: Record<string, TaskColor> = {
  '1': 'blue',
  '2': 'emerald',
  '3': 'violet',
  '4': 'rose',
  '5': 'amber',
  '6': 'amber',
  '7': 'blue',
  '8': 'slate',
  '9': 'blue',
  '10': 'emerald',
  '11': 'rose',
};

const VALID_COLORS: ReadonlySet<TaskColor> = new Set([
  'blue',
  'emerald',
  'amber',
  'rose',
  'violet',
  'slate',
]);

const VALID_PRIORITIES: ReadonlySet<TaskPriority> = new Set(['low', 'medium', 'high']);

export function taskColorToGoogleColorId(color: TaskColor): string {
  return TASK_COLOR_TO_GCAL_ID[color] ?? '9';
}

export function googleColorIdToTaskColor(colorId?: string): TaskColor {
  if (!colorId) return 'blue';
  return GCAL_ID_TO_TASK_COLOR[colorId] ?? 'blue';
}

export function getLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh';
  } catch {
    return 'Asia/Ho_Chi_Minh';
  }
}

/**
 * Formats a local date (YYYY-MM-DD) + time (HH:mm) into an RFC3339 timestamp with explicit offset
 * (required by Google Calendar API v3). Accepts an optional fixed offset in minutes east of UTC
 * for deterministic testing (e.g. +420 for GMT+7).
 */
export function buildRfc3339LocalDateTime(
  dateIso: string,
  timeHHmm: string,
  fixedOffsetMinutesEast?: number
): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const [hh, mm] = timeHHmm.split(':').map(Number);

  const offsetEast =
    typeof fixedOffsetMinutesEast === 'number'
      ? fixedOffsetMinutesEast
      : -new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0).getTimezoneOffset();

  const sign = offsetEast >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetEast);
  const offH = String(Math.floor(absOffset / 60)).padStart(2, '0');
  const offM = String(absOffset % 60).padStart(2, '0');

  const safeTime = `${String(hh || 0).padStart(2, '0')}:${String(mm || 0).padStart(2, '0')}:00`;
  return `${dateIso}T${safeTime}${sign}${offH}:${offM}`;
}

/**
 * Converts an app CalendarTask into a Google Calendar API v3 event payload.
 */
export function buildGoogleEventPayload(
  task: Omit<CalendarTask, 'rowIndex'>,
  timeZone = getLocalTimeZone(),
  fixedOffsetMinutesEast?: number
): GoogleCalendarEventWritePayload {
  const summary = task.completed ? `✓ ${task.title}` : task.title;

  let start: GoogleCalendarEventDateTime;
  let end: GoogleCalendarEventDateTime;

  if (task.allDay) {
    // Google Calendar all-day end.date is exclusive (next calendar day)
    start = { date: task.date };
    end = { date: addDays(task.date, 1) };
  } else {
    const safeStart = task.startTime || '09:00';
    const safeEnd = task.endTime && task.endTime > safeStart ? task.endTime : '23:59';
    start = {
      dateTime: buildRfc3339LocalDateTime(task.date, safeStart, fixedOffsetMinutesEast),
      timeZone,
    };
    end = {
      dateTime: buildRfc3339LocalDateTime(task.date, safeEnd, fixedOffsetMinutesEast),
      timeZone,
    };
  }

  return {
    summary,
    description: task.note || undefined,
    colorId: taskColorToGoogleColorId(task.color),
    start,
    end,
    extendedProperties: {
      private: {
        plhTaskId: task.id,
        plhPriority: task.priority,
        plhCompleted: task.completed ? 'true' : 'false',
        plhColor: task.color,
      },
    },
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function extractDateAndTime(
  dtString: string,
  useUtcForTest = false
): { date: string; time: string } | null {
  const parsed = new Date(dtString);
  if (Number.isNaN(parsed.getTime())) return null;

  if (useUtcForTest) {
    return {
      date: `${parsed.getUTCFullYear()}-${pad2(parsed.getUTCMonth() + 1)}-${pad2(
        parsed.getUTCDate()
      )}`,
      time: `${pad2(parsed.getUTCHours())}:${pad2(parsed.getUTCMinutes())}`,
    };
  }

  return {
    date: `${parsed.getFullYear()}-${pad2(parsed.getMonth() + 1)}-${pad2(parsed.getDate())}`,
    time: `${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())}`,
  };
}

/**
 * Converts a raw Google Calendar v3 event into a CalendarTask usable across all calendar views.
 */
export function mapGoogleEventToCalendarTask(
  event: GoogleCalendarEvent,
  options?: { useUtc?: boolean }
): CalendarTask | null {
  if (!event.id || event.status === 'cancelled') return null;

  const priv = event.extendedProperties?.private ?? {};
  const rawSummary = (event.summary || '').trim() || '(Không tiêu đề)';
  const hasCheckPrefix = rawSummary.startsWith('✓ ') || rawSummary.startsWith('[✓] ');
  const cleanTitle = rawSummary.replace(/^(✓ |\[✓\] )/, '').trim() || rawSummary;

  const completed =
    priv.plhCompleted === 'true' || (priv.plhCompleted !== 'false' && hasCheckPrefix);

  const rawPriority = priv.plhPriority as TaskPriority | undefined;
  const priority: TaskPriority =
    rawPriority && VALID_PRIORITIES.has(rawPriority) ? rawPriority : 'medium';

  const rawColor = priv.plhColor as TaskColor | undefined;
  const color: TaskColor =
    rawColor && VALID_COLORS.has(rawColor)
      ? rawColor
      : googleColorIdToTaskColor(event.colorId);

  let date = '';
  let startTime = '09:00';
  let endTime = '10:00';
  let allDay = false;

  if (event.start?.date) {
    allDay = true;
    date = event.start.date.slice(0, 10);
    startTime = '00:00';
    endTime = '23:59';
  } else if (event.start?.dateTime) {
    const startParts = extractDateAndTime(event.start.dateTime, options?.useUtc);
    if (!startParts) return null;
    date = startParts.date;
    startTime = startParts.time;

    if (event.end?.dateTime) {
      const endParts = extractDateAndTime(event.end.dateTime, options?.useUtc);
      if (endParts && endParts.date === startParts.date && endParts.time > startParts.time) {
        endTime = endParts.time;
      } else if (endParts && endParts.date > startParts.date) {
        endTime = '23:59';
      } else {
        // Ensure at least 30m visible block
        const [sh, sm] = startTime.split(':').map(Number);
        const endMins = Math.min(23 * 60 + 59, sh * 60 + sm + 60);
        endTime = `${pad2(Math.floor(endMins / 60))}:${pad2(endMins % 60)}`;
      }
    }
  } else {
    return null;
  }

  const noteParts = [event.location?.trim(), event.description?.trim()].filter(Boolean);
  const note = noteParts.join(' · ');

  return {
    id: priv.plhTaskId || `gcal_${event.id}`,
    rowIndex: 0,
    title: cleanTitle,
    date,
    startTime,
    endTime,
    allDay,
    color,
    completed,
    priority,
    note,
    updatedAt: event.updated || '',
    googleEventId: event.id,
    googleEventLink: event.htmlLink,
    source: 'google_calendar',
  };
}

function parseTimestampMs(iso: string | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function areTaskFieldsEquivalent(a: CalendarTask, b: CalendarTask): boolean {
  return (
    a.title.trim() === b.title.trim() &&
    a.date === b.date &&
    a.allDay === b.allDay &&
    (a.allDay || (a.startTime === b.startTime && a.endTime === b.endTime)) &&
    a.completed === b.completed &&
    a.note.trim() === b.note.trim()
  );
}

/**
 * Merges Sheet tasks with live Google Calendar events for unified display across all views.
 * - Linked tasks combine Sheet metadata (rowIndex, id) with Google Calendar link & fresher edits.
 * - Native Google Calendar events appear directly alongside Sheet tasks (with source: 'google_calendar').
 */
export function mergeTasksWithGoogleEvents(
  sheetTasks: CalendarTask[],
  googleEvents: GoogleCalendarEvent[],
  options?: { useUtc?: boolean }
): CalendarTask[] {
  const mappedGoogle = googleEvents
    .map((ev) => mapGoogleEventToCalendarTask(ev, options))
    .filter((t): t is CalendarTask => t !== null);

  const byEventId = new Map<string, CalendarTask>();
  const byPlhTaskId = new Map<string, CalendarTask>();

  for (const gTask of mappedGoogle) {
    if (gTask.googleEventId) byEventId.set(gTask.googleEventId, gTask);
    if (!gTask.id.startsWith('gcal_')) {
      byPlhTaskId.set(gTask.id, gTask);
    }
  }

  const matchedEventIds = new Set<string>();
  const merged: CalendarTask[] = [];

  for (const sTask of sheetTasks) {
    const matched =
      (sTask.googleEventId ? byEventId.get(sTask.googleEventId) : undefined) ??
      byPlhTaskId.get(sTask.id);

    if (matched && matched.googleEventId) {
      matchedEventIds.add(matched.googleEventId);
      const sheetTs = parseTimestampMs(sTask.updatedAt);
      const gcalTs = parseTimestampMs(matched.updatedAt);

      if (gcalTs > sheetTs + 5_000 && !areTaskFieldsEquivalent(sTask, matched)) {
        merged.push({
          ...sTask,
          title: matched.title,
          date: matched.date,
          startTime: matched.startTime,
          endTime: matched.endTime,
          allDay: matched.allDay,
          completed: matched.completed,
          note: matched.note || sTask.note,
          color: matched.color,
          googleEventId: matched.googleEventId,
          googleEventLink: matched.googleEventLink,
          updatedAt: matched.updatedAt || sTask.updatedAt,
          source: 'sheet',
        });
      } else {
        merged.push({
          ...sTask,
          googleEventId: matched.googleEventId,
          googleEventLink: matched.googleEventLink,
          source: 'sheet',
        });
      }
    } else {
      merged.push({
        ...sTask,
        source: 'sheet',
      });
    }
  }

  // Append Google Calendar events not yet stored in the Sheet
  for (const gTask of mappedGoogle) {
    if (gTask.googleEventId && !matchedEventIds.has(gTask.googleEventId)) {
      merged.push(gTask);
    }
  }

  return merged;
}

/**
 * Computes the exact 2-way diff between CongViec Sheet rows and Google Calendar events
 * so the app can present a clear confirmation dialog before executing bulk mutations.
 */
export function computeCalendarSyncPlan(
  sheetTasks: CalendarTask[],
  googleEvents: GoogleCalendarEvent[],
  options?: { useUtc?: boolean }
): CalendarSyncPlan {
  const mappedGoogle = googleEvents
    .map((ev) => mapGoogleEventToCalendarTask(ev, options))
    .filter((t): t is CalendarTask => t !== null);

  const byEventId = new Map<string, CalendarTask>();
  const byPlhTaskId = new Map<string, CalendarTask>();

  for (const gTask of mappedGoogle) {
    if (gTask.googleEventId) byEventId.set(gTask.googleEventId, gTask);
    if (!gTask.id.startsWith('gcal_')) {
      byPlhTaskId.set(gTask.id, gTask);
    }
  }

  const matchedEventIds = new Set<string>();
  const toPushToGoogle: CalendarTask[] = [];
  const toUpdateInSheet: Array<{ sheetTask: CalendarTask; fromGoogle: CalendarTask }> = [];
  const toUpdateInGoogle: Array<{ sheetTask: CalendarTask; googleEventId: string }> = [];

  for (const sTask of sheetTasks) {
    const matched =
      (sTask.googleEventId ? byEventId.get(sTask.googleEventId) : undefined) ??
      byPlhTaskId.get(sTask.id);

    if (!matched || !matched.googleEventId) {
      toPushToGoogle.push(sTask);
      continue;
    }

    matchedEventIds.add(matched.googleEventId);

    const needsLinkBack = sTask.googleEventId !== matched.googleEventId;
    const differs = !areTaskFieldsEquivalent(sTask, matched);

    if (differs) {
      const sheetTs = parseTimestampMs(sTask.updatedAt);
      const gcalTs = parseTimestampMs(matched.updatedAt);
      if (gcalTs > sheetTs + 5_000) {
        toUpdateInSheet.push({ sheetTask: sTask, fromGoogle: matched });
      } else {
        toUpdateInGoogle.push({ sheetTask: sTask, googleEventId: matched.googleEventId });
      }
    } else if (needsLinkBack) {
      toUpdateInSheet.push({ sheetTask: sTask, fromGoogle: matched });
    }
  }

  const toPullToSheet: CalendarTask[] = [];
  for (const gTask of mappedGoogle) {
    if (gTask.googleEventId && !matchedEventIds.has(gTask.googleEventId)) {
      toPullToSheet.push(gTask);
    }
  }

  const totalOperations =
    toPushToGoogle.length +
    toPullToSheet.length +
    toUpdateInSheet.length +
    toUpdateInGoogle.length;

  return {
    toPushToGoogle,
    toPullToSheet,
    toUpdateInSheet,
    toUpdateInGoogle,
    totalOperations,
  };
}
