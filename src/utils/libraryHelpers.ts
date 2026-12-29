import type { TaskItem } from '../types/assistant';
import { getLocalDateIso, getTaskTargetTimestamp, parseDateIsoLocal } from './schedule';

export type TaskFilterMode = 'all' | 'open' | 'done';
export type BookStatus = 'upcoming' | 'overdue' | 'completed';

export interface WeekStripDay {
  dateIso: string;
  dayShort: string;
  dayNumber: number;
  isToday: boolean;
}

const WEEK_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatHeaderDateShort(dateIso: string): string {
  const date = parseDateIsoLocal(dateIso);
  return `${WEEK_DAYS[date.getDay()]}, ${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}`;
}

export function formatShortClock12h(date: Date): string {
  const hours24 = date.getHours();
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const period = hours24 >= 12 ? 'PM' : 'AM';
  return `${hours12}:${minutes} ${period}`;
}

export function getWeekStripDays(activeDateIso: string): WeekStripDay[] {
  const activeDate = parseDateIsoLocal(activeDateIso);
  const dayOfWeek = activeDate.getDay(); // 0 = Sun, 1 = Mon...
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const days: WeekStripDay[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(
      activeDate.getFullYear(),
      activeDate.getMonth(),
      activeDate.getDate() + mondayOffset + i,
      12,
      0,
      0,
      0,
    );
    const iso = getLocalDateIso(d);
    days.push({
      dateIso: iso,
      dayShort: WEEK_DAYS[d.getDay()],
      dayNumber: d.getDate(),
      isToday: iso === activeDateIso,
    });
  }
  return days;
}

export function getBookStatus(
  task: TaskItem,
  activeDateIso: string,
  nowMs: number,
): { status: BookStatus; label: string; deltaText: string } {
  if (task.completed) {
    return { status: 'completed', label: 'Completed', deltaText: 'done' };
  }

  const targetMs = getTaskTargetTimestamp(task.time, activeDateIso);
  const diffMs = targetMs - nowMs;

  if (diffMs < -60_000) {
    const lateMins = Math.max(1, Math.floor(Math.abs(diffMs) / 60_000));
    const lateText =
      lateMins >= 60
        ? `${Math.floor(lateMins / 60)}h ${lateMins % 60}m late`
        : `${lateMins}m late`;
    return { status: 'overdue', label: 'Overdue', deltaText: lateText };
  }

  if (diffMs <= 60_000) {
    return { status: 'upcoming', label: 'Upcoming', deltaText: 'due now' };
  }

  const minsAhead = Math.ceil(diffMs / 60_000);
  const aheadText =
    minsAhead >= 60
      ? `in ${Math.floor(minsAhead / 60)}h ${minsAhead % 60}m`
      : `in ${minsAhead}m`;
  return { status: 'upcoming', label: 'Upcoming', deltaText: aheadText };
}

export function filterTasksBySearchAndStatus(
  tasks: TaskItem[],
  query: string,
  mode: TaskFilterMode,
): TaskItem[] {
  const normalized = query.trim().toLowerCase();
  return tasks.filter((task) => {
    if (mode === 'open' && task.completed) return false;
    if (mode === 'done' && !task.completed) return false;
    if (normalized.length > 0 && !task.title.toLowerCase().includes(normalized)) {
      return false;
    }
    return true;
  });
}

export function getNextFilterMode(current: TaskFilterMode): TaskFilterMode {
  if (current === 'all') return 'open';
  if (current === 'open') return 'done';
  return 'all';
}

export function getFilterLabel(mode: TaskFilterMode): string {
  if (mode === 'open') return 'Open';
  if (mode === 'done') return 'Done';
  return 'All';
}
