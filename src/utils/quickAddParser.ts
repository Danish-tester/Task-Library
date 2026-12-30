import type { TaskRecurrence } from '../types/assistant';

export interface ParsedQuickAdd {
  title: string;
  time24: string | null;
  durationMinutes: number | null;
  recurrence: TaskRecurrence | null;
  dayHint: 'today' | 'tomorrow' | null;
  matchedTokens: string[];
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Parses natural-language Quick Add input such as:
 *   "Revise maths tomorrow 7pm 45m"
 *   "Morning run 6:30am 30m daily"
 *   "Deep reading 19:15 1h weekdays"
 * Returns extracted fields plus a clean remaining title for live preview.
 */
export function parseQuickAddText(input: string): ParsedQuickAdd {
  let text = input.trim();
  const matchedTokens: string[] = [];
  if (!text) {
    return {
      title: '',
      time24: null,
      durationMinutes: null,
      recurrence: null,
      dayHint: null,
      matchedTokens,
    };
  }

  let dayHint: 'today' | 'tomorrow' | null = null;
  text = text.replace(/\b(tomorrow|tmr|today)\b/gi, (match) => {
    matchedTokens.push(match.toLowerCase());
    dayHint = match.toLowerCase() === 'today' ? 'today' : 'tomorrow';
    return ' ';
  });

  let recurrence: TaskRecurrence | null = null;
  text = text.replace(/\b(daily|every day|everyday|weekdays|weekly)\b/gi, (match) => {
    const lower = match.toLowerCase();
    matchedTokens.push(lower);
    if (lower === 'weekdays') recurrence = 'weekdays';
    else if (lower === 'weekly') recurrence = 'weekly';
    else recurrence = 'daily';
    return ' ';
  });

  let durationMinutes: number | null = null;
  text = text.replace(/\b(\d{1,3})\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes)\b/i, (match, numRaw, unitRaw) => {
    const num = Number(numRaw);
    const unit = String(unitRaw).toLowerCase();
    if (!Number.isFinite(num) || num <= 0) return match;
    const mins = unit.startsWith('h') ? num * 60 : num;
    if (mins < 5 || mins > 360) return match;
    durationMinutes = Math.round(mins);
    matchedTokens.push(match.trim());
    return ' ';
  });

  let time24: string | null = null;
  // 12-hour format: 7pm, 7:30 pm, 12am
  text = text.replace(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i, (match, hRaw, mRaw, merRaw) => {
    let h = Number(hRaw);
    const m = mRaw ? Number(mRaw) : 0;
    const mer = String(merRaw).toLowerCase();
    if (mer === 'pm' && h < 12) h += 12;
    if (mer === 'am' && h === 12) h = 0;
    time24 = `${pad2(h)}:${pad2(m)}`;
    matchedTokens.push(match.trim());
    return ' ';
  });

  // 24-hour fallback: 19:15, 07:00
  if (!time24) {
    text = text.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/, (match, hRaw, mRaw) => {
      time24 = `${pad2(Number(hRaw))}:${mRaw}`;
      matchedTokens.push(match.trim());
      return ' ';
    });
  }

  const cleanedTitle = text
    .replace(/\b(at|for|on)\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    title: cleanedTitle || input.trim(),
    time24,
    durationMinutes,
    recurrence,
    dayHint,
    matchedTokens,
  };
}
