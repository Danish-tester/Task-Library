import type { WorkSchedule } from '../types/assistant';

export const WORK_SCHEDULE_PRESETS: Array<{
  id: 'school' | 'college' | 'office';
  label: string;
  startTime: string;
  endTime: string;
  commuteBufferMinutes: number;
  windDownTime: string;
  activeWeekdays: number[];
}> = [
  {
    id: 'school',
    label: 'School',
    startTime: '08:00',
    endTime: '14:30',
    commuteBufferMinutes: 30,
    windDownTime: '22:00',
    activeWeekdays: [1, 2, 3, 4, 5, 6],
  },
  {
    id: 'college',
    label: 'College',
    startTime: '09:00',
    endTime: '16:00',
    commuteBufferMinutes: 30,
    windDownTime: '23:00',
    activeWeekdays: [1, 2, 3, 4, 5],
  },
  {
    id: 'office',
    label: 'Office',
    startTime: '09:30',
    endTime: '18:00',
    commuteBufferMinutes: 30,
    windDownTime: '22:30',
    activeWeekdays: [1, 2, 3, 4, 5],
  },
];

export const DEFAULT_WORK_SCHEDULE: WorkSchedule = {
  enabled: false,
  label: 'College',
  startTime: '09:00',
  endTime: '16:00',
  commuteBufferMinutes: 30,
  windDownTime: '22:30',
  activeWeekdays: [1, 2, 3, 4, 5],
};

export const WEEKDAY_BUTTONS: Array<{ dow: number; short: string; full: string }> = [
  { dow: 1, short: 'M', full: 'Mon' },
  { dow: 2, short: 'T', full: 'Tue' },
  { dow: 3, short: 'W', full: 'Wed' },
  { dow: 4, short: 'T', full: 'Thu' },
  { dow: 5, short: 'F', full: 'Fri' },
  { dow: 6, short: 'S', full: 'Sat' },
  { dow: 0, short: 'S', full: 'Sun' },
];

export const COMMUTE_BUFFER_OPTIONS = [0, 15, 30, 45, 60] as const;

function isTime24(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.test(value);
}

function toMinutes(time24: string): number {
  if (!isTime24(time24)) return 0;
  const [h, m] = time24.split(':').map(Number);
  return h * 60 + m;
}

function toTime24(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function format12hLocal(time24: string): string {
  if (!isTime24(time24)) return time24;
  const [hStr, mStr] = time24.split(':');
  const h24 = Number(hStr);
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${period}`;
}

function formatDurationLocal(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe}m`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function sanitizeWorkSchedule(raw: unknown): WorkSchedule | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const label =
    typeof rec.label === 'string' && rec.label.trim()
      ? rec.label.trim().slice(0, 28)
      : DEFAULT_WORK_SCHEDULE.label;
  const startTime = isTime24(rec.startTime) ? rec.startTime : DEFAULT_WORK_SCHEDULE.startTime;
  const endTime = isTime24(rec.endTime) ? rec.endTime : DEFAULT_WORK_SCHEDULE.endTime;
  const windDownTime = isTime24(rec.windDownTime)
    ? rec.windDownTime
    : DEFAULT_WORK_SCHEDULE.windDownTime;
  const commuteBufferMinutes =
    typeof rec.commuteBufferMinutes === 'number' && Number.isFinite(rec.commuteBufferMinutes)
      ? Math.max(0, Math.min(120, Math.round(rec.commuteBufferMinutes)))
      : DEFAULT_WORK_SCHEDULE.commuteBufferMinutes;
  const activeWeekdays = Array.isArray(rec.activeWeekdays)
    ? Array.from(
        new Set(
          rec.activeWeekdays.filter(
            (d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6,
          ),
        ),
      ).sort()
    : [...DEFAULT_WORK_SCHEDULE.activeWeekdays];

  // Ensure endTime > startTime (fallback +4h if user somehow saved inverted times)
  const startMin = toMinutes(startTime);
  const endMin = toMinutes(endTime);
  const safeEndTime =
    endMin > startMin + 15 ? endTime : toTime24(Math.min(23 * 60 + 45, startMin + 240));

  return {
    enabled: Boolean(rec.enabled),
    label,
    startTime,
    endTime: safeEndTime,
    commuteBufferMinutes,
    windDownTime,
    activeWeekdays: activeWeekdays.length > 0 ? activeWeekdays : [1, 2, 3, 4, 5],
  };
}

export function isWorkScheduleActiveOnDate(
  schedule: WorkSchedule | null | undefined,
  date: Date,
): boolean {
  if (!schedule || !schedule.enabled) return false;
  const dow = date.getDay();
  return Array.isArray(schedule.activeWeekdays) && schedule.activeWeekdays.includes(dow);
}

export interface BusyIntervalMinutes {
  label: string;
  coreStartMinutes: number;
  coreEndMinutes: number;
  startMinutes: number; // includes commute buffer before
  endMinutes: number; // includes commute buffer after
  startTime24: string;
  endTime24: string;
  coreStart24: string;
  coreEnd24: string;
  commuteBufferMinutes: number;
  windDownMinutes: number;
  windDown24: string;
  durationMinutes: number;
}

export function getEffectiveBusyIntervalMinutes(
  schedule: WorkSchedule | null | undefined,
  date: Date,
): BusyIntervalMinutes | null {
  if (!schedule || !isWorkScheduleActiveOnDate(schedule, date)) return null;
  const coreStart = toMinutes(schedule.startTime);
  const coreEnd = toMinutes(schedule.endTime);
  if (coreEnd <= coreStart) return null;

  const buffer = Math.max(0, Math.min(120, Math.round(schedule.commuteBufferMinutes || 0)));
  const startMinutes = Math.max(0, coreStart - buffer);
  const endMinutes = Math.min(23 * 60 + 55, coreEnd + buffer);
  const windDownMinutes = isTime24(schedule.windDownTime)
    ? Math.max(12 * 60, Math.min(23 * 60 + 55, toMinutes(schedule.windDownTime)))
    : 22 * 60 + 30;

  return {
    label: schedule.label.trim() || 'Working Day',
    coreStartMinutes: coreStart,
    coreEndMinutes: coreEnd,
    startMinutes,
    endMinutes,
    startTime24: toTime24(startMinutes),
    endTime24: toTime24(endMinutes),
    coreStart24: schedule.startTime,
    coreEnd24: schedule.endTime,
    commuteBufferMinutes: buffer,
    windDownMinutes,
    windDown24: toTime24(windDownMinutes),
    durationMinutes: endMinutes - startMinutes,
  };
}

export interface DailyFreeSummary {
  enabled: boolean;
  activeToday: boolean;
  label: string;
  coreRangeLabel: string;
  blockedRangeLabel: string;
  busyMinutes: number;
  freeBeforeMinutes: number;
  freeAfterMinutes: number;
  totalFreeMinutes: number;
  windDownLabel: string;
  formattedSummary: string;
  compactSummary: string;
}

export function computeDailyFreeSummary(
  schedule: WorkSchedule | null | undefined,
  date: Date,
  dayStartMinutes: number = 7 * 60,
): DailyFreeSummary {
  const safe = sanitizeWorkSchedule(schedule);
  if (!safe || !safe.enabled) {
    const endMin = 23 * 60;
    const total = Math.max(0, endMin - dayStartMinutes);
    return {
      enabled: false,
      activeToday: false,
      label: safe?.label ?? 'Working Day',
      coreRangeLabel: '',
      blockedRangeLabel: '',
      busyMinutes: 0,
      freeBeforeMinutes: 0,
      freeAfterMinutes: total,
      totalFreeMinutes: total,
      windDownLabel: format12hLocal('23:00'),
      formattedSummary: 'No working day blocks configured',
      compactSummary: 'Full day open',
    };
  }

  const windDownMin = isTime24(safe.windDownTime)
    ? Math.max(dayStartMinutes + 60, Math.min(23 * 60 + 55, toMinutes(safe.windDownTime)))
    : 22 * 60 + 30;
  const interval = getEffectiveBusyIntervalMinutes(safe, date);
  if (!interval) {
    const total = Math.max(0, windDownMin - dayStartMinutes);
    return {
      enabled: true,
      activeToday: false,
      label: safe.label,
      coreRangeLabel: `${format12hLocal(safe.startTime)} – ${format12hLocal(safe.endTime)}`,
      blockedRangeLabel: 'Day off today',
      busyMinutes: 0,
      freeBeforeMinutes: 0,
      freeAfterMinutes: total,
      totalFreeMinutes: total,
      windDownLabel: format12hLocal(safe.windDownTime),
      formattedSummary: `Day off from ${safe.label} · ${formatDurationLocal(total)} free until ${format12hLocal(safe.windDownTime)}`,
      compactSummary: `${safe.label} off · ${formatDurationLocal(total)} free`,
    };
  }

  const freeBeforeMinutes = Math.max(0, Math.min(interval.startMinutes, windDownMin) - dayStartMinutes);
  const freeAfterMinutes = Math.max(0, windDownMin - Math.max(interval.endMinutes, dayStartMinutes));
  const totalFreeMinutes = freeBeforeMinutes + freeAfterMinutes;

  const coreRangeLabel = `${format12hLocal(interval.coreStart24)} – ${format12hLocal(interval.coreEnd24)}`;
  const blockedRangeLabel = `${format12hLocal(interval.startTime24)} – ${format12hLocal(interval.endTime24)}`;
  const parts: string[] = [];
  if (freeBeforeMinutes >= 30) parts.push(`${formatDurationLocal(freeBeforeMinutes)} before`);
  if (freeAfterMinutes >= 30) parts.push(`${formatDurationLocal(freeAfterMinutes)} after`);
  const windowDesc =
    parts.length > 0 ? parts.join(' & ') : `${formatDurationLocal(totalFreeMinutes)} total`;

  return {
    enabled: true,
    activeToday: true,
    label: interval.label,
    coreRangeLabel,
    blockedRangeLabel,
    busyMinutes: interval.durationMinutes,
    freeBeforeMinutes,
    freeAfterMinutes,
    totalFreeMinutes,
    windDownLabel: format12hLocal(interval.windDown24),
    formattedSummary: `${formatDurationLocal(totalFreeMinutes)} open (${windowDesc} ${interval.label})`,
    compactSummary: `${interval.label} · ${formatDurationLocal(totalFreeMinutes)} free`,
  };
}

export function doesTimeOverlapBusyWindow(
  time24: string,
  durationMinutes: number,
  busyInterval: BusyIntervalMinutes | null,
): boolean {
  if (!busyInterval || !isTime24(time24)) return false;
  const start = toMinutes(time24);
  const end = Math.min(23 * 60 + 59, start + Math.max(5, durationMinutes));
  return start < busyInterval.endMinutes && end > busyInterval.startMinutes;
}

export function formatWeekdaySummary(activeWeekdays: number[]): string {
  const sorted = Array.from(new Set(activeWeekdays)).sort();
  if (sorted.length === 7) return 'Every day';
  if (
    sorted.length === 5 &&
    sorted.every((d, i) => d === [1, 2, 3, 4, 5][i])
  ) {
    return 'Mon – Fri';
  }
  if (
    sorted.length === 6 &&
    sorted.every((d, i) => d === [1, 2, 3, 4, 5, 6][i])
  ) {
    return 'Mon – Sat';
  }
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return sorted.map((d) => names[d]).join(', ');
}
