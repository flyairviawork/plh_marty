import type { CalendarTask } from '../types';
import { AuthExpiredError } from './sheetsApi';
import {
  buildGoogleEventPayload,
  type GoogleCalendarEvent,
} from '../utils/googleCalendarMapper';
import { formatGoogleApiError } from '../utils/sheetsBatch';

const GCAL_BASE = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

export class CalendarPermissionError extends Error {
  constructor(
    message = 'Tài khoản Google hiện tại chưa cấp quyền đồng bộ Google Calendar. Nhấn "Cấp quyền Calendar" để kích hoạt.'
  ) {
    super(message);
    this.name = 'CalendarPermissionError';
  }
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

const GCAL_EVENT_FIELDS =
  'etag,items(id,summary,description,start,end,colorId,status,updated,extendedProperties)';

let cachedCalendarState: {
  rangeKey: string;
  etag: string | null;
  events: GoogleCalendarEvent[];
} | null = null;

export function invalidateGoogleCalendarCache(): void {
  cachedCalendarState = null;
}

async function calendarFetch(
  url: string,
  token: string,
  init?: RequestInit,
  maxRetries = 2
): Promise<Response> {
  const hasBody = init?.body !== undefined && init?.body !== null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    });

    if (res.status === 304) {
      return res;
    }

    if (res.status === 401) {
      throw new AuthExpiredError();
    }

    if (res.status === 429) {
      if (attempt < maxRetries) {
        await waitMs(1200 * (attempt + 1));
        continue;
      }
      throw new Error(formatGoogleApiError(429, 'Quota exceeded', 'Google Calendar'));
    }

    if (res.status === 403) {
      let reason = '';
      let errorReasonCode = '';
      try {
        const errBody = await res.json();
        reason = errBody?.error?.message || '';
        errorReasonCode = errBody?.error?.errors?.[0]?.reason || '';
      } catch {
        reason = '';
      }
      const lower = `${reason} ${errorReasonCode}`.toLowerCase();
      const isRateLimit =
        lower.includes('ratelimit') ||
        lower.includes('rate limit') ||
        lower.includes('quota');
      if (isRateLimit) {
        if (attempt < maxRetries) {
          await waitMs(1200 * (attempt + 1));
          continue;
        }
        throw new Error(formatGoogleApiError(429, reason, 'Google Calendar'));
      }
      if (
        lower.includes('insufficient') ||
        lower.includes('scope') ||
        lower.includes('permission') ||
        lower.includes('forbidden') ||
        !reason
      ) {
        throw new CalendarPermissionError();
      }
      throw new Error(reason);
    }

    if (!res.ok) {
      let details = '';
      try {
        const errBody = await res.json();
        details = errBody?.error?.message || '';
      } catch {
        details = res.statusText;
      }
      throw new Error(formatGoogleApiError(res.status, details, 'Google Calendar'));
    }

    return res;
  }

  throw new Error(formatGoogleApiError(429, 'Quota exceeded', 'Google Calendar'));
}

/**
 * Lists primary Google Calendar events with compact `fields` projection (~75% smaller payload)
 * and HTTP `ETag` (`If-None-Match`) support so unchanged background syncs finish with 304 Not Modified.
 */
export async function listGoogleCalendarEvents(
  token: string,
  range?: { timeMinIso?: string; timeMaxIso?: string; forceRefresh?: boolean }
): Promise<GoogleCalendarEvent[]> {
  const now = new Date();
  const defaultMin = new Date(now.getFullYear(), now.getMonth() - 6, 1).toISOString();
  const defaultMax = new Date(now.getFullYear() + 1, now.getMonth() + 6, 0, 23, 59, 59).toISOString();
  const timeMin = range?.timeMinIso ?? defaultMin;
  const timeMax = range?.timeMaxIso ?? defaultMax;
  const rangeKey = `${timeMin.slice(0, 10)}_${timeMax.slice(0, 10)}`;

  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '500',
    timeMin,
    timeMax,
    fields: GCAL_EVENT_FIELDS,
  });

  const headers: Record<string, string> = {};
  if (
    !range?.forceRefresh &&
    cachedCalendarState &&
    cachedCalendarState.rangeKey === rangeKey &&
    cachedCalendarState.etag
  ) {
    headers['If-None-Match'] = cachedCalendarState.etag;
  }

  const res = await calendarFetch(`${GCAL_BASE}?${params.toString()}`, token, { headers });
  if (res.status === 304 && cachedCalendarState && cachedCalendarState.rangeKey === rangeKey) {
    return cachedCalendarState.events;
  }

  const data = await res.json();
  const events: GoogleCalendarEvent[] = Array.isArray(data?.items)
    ? (data.items as GoogleCalendarEvent[])
    : [];
  const nextEtag = res.headers.get('etag') || (typeof data?.etag === 'string' ? data.etag : null);
  cachedCalendarState = { rangeKey, etag: nextEtag, events };
  return events;
}

/**
 * Creates a new event on the user's primary Google Calendar.
 */
export async function createGoogleCalendarEvent(
  token: string,
  task: Omit<CalendarTask, 'rowIndex'>
): Promise<GoogleCalendarEvent> {
  const payload = buildGoogleEventPayload(task);
  const res = await calendarFetch(GCAL_BASE, token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  invalidateGoogleCalendarCache();
  return (await res.json()) as GoogleCalendarEvent;
}

/**
 * Updates an existing event on the user's primary Google Calendar.
 */
export async function updateGoogleCalendarEvent(
  token: string,
  googleEventId: string,
  task: Omit<CalendarTask, 'rowIndex'>
): Promise<GoogleCalendarEvent> {
  const payload = buildGoogleEventPayload(task);
  const res = await calendarFetch(`${GCAL_BASE}/${encodeURIComponent(googleEventId)}`, token, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  invalidateGoogleCalendarCache();
  return (await res.json()) as GoogleCalendarEvent;
}

/**
 * Deletes an event from the user's primary Google Calendar.
 * Gracefully ignores 404/410 if the event was already removed in Google Calendar.
 */
export async function deleteGoogleCalendarEvent(
  token: string,
  googleEventId: string
): Promise<void> {
  const res = await fetch(`${GCAL_BASE}/${encodeURIComponent(googleEventId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  if (res.status === 403) {
    throw new CalendarPermissionError();
  }
  if (res.status === 404 || res.status === 410 || res.ok) {
    invalidateGoogleCalendarCache();
    return;
  }

  let details = '';
  try {
    const errBody = await res.json();
    details = errBody?.error?.message || '';
  } catch {
    details = res.statusText;
  }
  throw new Error(details || `Không thể xóa sự kiện trên Google Calendar (${res.status})`);
}
