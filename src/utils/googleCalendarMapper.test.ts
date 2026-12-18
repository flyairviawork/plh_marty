import test from 'node:test';
import assert from 'node:assert/strict';
import type { CalendarTask } from '../types';
import {
  buildGoogleEventPayload,
  buildRfc3339LocalDateTime,
  computeCalendarSyncPlan,
  googleColorIdToTaskColor,
  mapGoogleEventToCalendarTask,
  mergeTasksWithGoogleEvents,
  taskColorToGoogleColorId,
  type GoogleCalendarEvent,
} from './googleCalendarMapper';

test('buildRfc3339LocalDateTime formats RFC3339 with positive and negative UTC offsets', () => {
  assert.equal(buildRfc3339LocalDateTime('2026-12-18', '09:30', 420), '2026-12-18T09:30:00+07:00');
  assert.equal(buildRfc3339LocalDateTime('2026-12-18', '14:05', -480), '2026-12-18T14:05:00-08:00');
});

test('buildGoogleEventPayload handles both timed and all-day tasks', () => {
  const timed: Omit<CalendarTask, 'rowIndex'> = {
    id: 'cv_1',
    title: 'Họp dự án',
    date: '2026-12-20',
    startTime: '09:00',
    endTime: '10:30',
    allDay: false,
    color: 'emerald',
    completed: false,
    priority: 'high',
    note: 'Phòng họp A',
    updatedAt: '2026-12-18T02:00:00.000Z',
  };

  const timedPayload = buildGoogleEventPayload(timed, 'Asia/Ho_Chi_Minh', 420);
  assert.equal(timedPayload.summary, 'Họp dự án');
  assert.equal(timedPayload.colorId, '10');
  assert.equal(timedPayload.start.dateTime, '2026-12-20T09:00:00+07:00');
  assert.equal(timedPayload.end.dateTime, '2026-12-20T10:30:00+07:00');
  assert.equal(timedPayload.extendedProperties.private.plhTaskId, 'cv_1');
  assert.equal(timedPayload.extendedProperties.private.plhCompleted, 'false');

  const allDay: Omit<CalendarTask, 'rowIndex'> = {
    ...timed,
    id: 'cv_2',
    allDay: true,
    completed: true,
    color: 'rose',
  };
  const allDayPayload = buildGoogleEventPayload(allDay, 'Asia/Ho_Chi_Minh', 420);
  assert.equal(allDayPayload.summary, '✓ Họp dự án');
  assert.equal(allDayPayload.start.date, '2026-12-20');
  assert.equal(allDayPayload.end.date, '2026-12-21');
  assert.equal(allDayPayload.colorId, '11');
  assert.equal(allDayPayload.extendedProperties.private.plhCompleted, 'true');
});

test('mapGoogleEventToCalendarTask maps Google Calendar events back cleanly', () => {
  const timedEvent: GoogleCalendarEvent = {
    id: 'evt_abc123',
    status: 'confirmed',
    htmlLink: 'https://www.google.com/calendar/event?eid=abc',
    summary: '✓ Review tuần',
    description: 'Kiểm tra KPI',
    location: 'Online',
    colorId: '5',
    updated: '2026-12-18T08:00:00.000Z',
    start: { dateTime: '2026-12-20T09:00:00Z' },
    end: { dateTime: '2026-12-20T10:15:00Z' },
  };

  const mapped = mapGoogleEventToCalendarTask(timedEvent, { useUtc: true });
  assert.ok(mapped);
  assert.equal(mapped.title, 'Review tuần');
  assert.equal(mapped.completed, true);
  assert.equal(mapped.date, '2026-12-20');
  assert.equal(mapped.startTime, '09:00');
  assert.equal(mapped.endTime, '10:15');
  assert.equal(mapped.allDay, false);
  assert.equal(mapped.color, 'amber');
  assert.equal(mapped.note, 'Online · Kiểm tra KPI');
  assert.equal(mapped.googleEventId, 'evt_abc123');
  assert.equal(mapped.source, 'google_calendar');

  const cancelledEvent: GoogleCalendarEvent = { id: 'evt_del', status: 'cancelled' };
  assert.equal(mapGoogleEventToCalendarTask(cancelledEvent), null);

  assert.equal(googleColorIdToTaskColor(taskColorToGoogleColorId('violet')), 'violet');
});

test('mergeTasksWithGoogleEvents and computeCalendarSyncPlan compute accurate 2-way diffs', () => {
  const sheetTasks: CalendarTask[] = [
    {
      id: 'cv_unpushed',
      rowIndex: 2,
      title: 'Gửi hóa đơn',
      date: '2026-12-21',
      startTime: '08:00',
      endTime: '09:00',
      allDay: false,
      color: 'blue',
      completed: false,
      priority: 'medium',
      note: '',
      updatedAt: '2026-12-18T01:00:00.000Z',
    },
    {
      id: 'cv_linked_gcal_newer',
      rowIndex: 3,
      title: 'Tên cũ trên Sheet',
      date: '2026-12-22',
      startTime: '10:00',
      endTime: '11:00',
      allDay: false,
      color: 'emerald',
      completed: false,
      priority: 'medium',
      note: '',
      updatedAt: '2026-12-18T01:00:00.000Z',
      googleEventId: 'evt_linked_1',
    },
    {
      id: 'cv_linked_sheet_newer',
      rowIndex: 4,
      title: 'Tên mới trên Sheet',
      date: '2026-12-23',
      startTime: '14:00',
      endTime: '15:00',
      allDay: false,
      color: 'violet',
      completed: false,
      priority: 'high',
      note: '',
      updatedAt: '2026-12-18T12:00:00.000Z',
      googleEventId: 'evt_linked_2',
    },
  ];

  const googleEvents: GoogleCalendarEvent[] = [
    {
      id: 'evt_linked_1',
      status: 'confirmed',
      summary: 'Tên mới từ Google Calendar',
      updated: '2026-12-18T05:00:00.000Z',
      start: { dateTime: '2026-12-22T10:00:00Z' },
      end: { dateTime: '2026-12-22T11:00:00Z' },
    },
    {
      id: 'evt_linked_2',
      status: 'confirmed',
      summary: 'Tên cũ trên Google Calendar',
      updated: '2026-12-18T05:00:00.000Z',
      start: { dateTime: '2026-12-23T14:00:00Z' },
      end: { dateTime: '2026-12-23T15:00:00Z' },
    },
    {
      id: 'evt_native_only',
      status: 'confirmed',
      summary: 'Sự kiện tạo trên điện thoại',
      updated: '2026-12-18T06:00:00.000Z',
      start: { date: '2026-12-24' },
      end: { date: '2026-12-25' },
    },
  ];

  const merged = mergeTasksWithGoogleEvents(sheetTasks, googleEvents, { useUtc: true });
  assert.equal(merged.length, 4);
  assert.equal(
    merged.find((t) => t.id === 'cv_linked_gcal_newer')?.title,
    'Tên mới từ Google Calendar'
  );
  assert.equal(
    merged.find((t) => t.id === 'cv_linked_sheet_newer')?.title,
    'Tên mới trên Sheet'
  );
  assert.equal(merged.find((t) => t.googleEventId === 'evt_native_only')?.allDay, true);

  const plan = computeCalendarSyncPlan(sheetTasks, googleEvents, { useUtc: true });
  assert.equal(plan.toPushToGoogle.length, 1);
  assert.equal(plan.toPushToGoogle[0].id, 'cv_unpushed');
  assert.equal(plan.toPullToSheet.length, 1);
  assert.equal(plan.toPullToSheet[0].googleEventId, 'evt_native_only');
  assert.equal(plan.toUpdateInSheet.length, 1);
  assert.equal(plan.toUpdateInSheet[0].sheetTask.id, 'cv_linked_gcal_newer');
  assert.equal(plan.toUpdateInGoogle.length, 1);
  assert.equal(plan.toUpdateInGoogle[0].sheetTask.id, 'cv_linked_sheet_newer');
  assert.equal(plan.totalOperations, 4);
});
