/** Pakistan Standard Time has no daylight saving. UTC+5 year-round. */
const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;

export type PktParts = {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
};

export function pktParts(date: Date): PktParts {
  const shifted = new Date(date.getTime() + PKT_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

export function dateAtPkt(
  year: number,
  monthIndex: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  return new Date(Date.UTC(year, monthIndex, day, hour, minute) - PKT_OFFSET_MS);
}

export function startOfPktDay(date: Date): Date {
  const parts = pktParts(date);
  return dateAtPkt(parts.year, parts.month, parts.day, 0, 0);
}

export function addPktDays(
  date: Date,
  days: number,
  hour: number,
  minute: number,
): Date {
  const parts = pktParts(date);
  return dateAtPkt(parts.year, parts.month, parts.day + days, hour, minute);
}

function isWeekend(weekday: number): boolean {
  return weekday === 0 || weekday === 6;
}

/**
 * Due at 17:00 PKT on the business day `days` weekdays after the PKT calendar
 * day of `from`. Saturday and Sunday are not counted. A Friday submission with
 * 1 day is due Monday 17:00 PKT.
 */
export function addBusinessDays(from: Date, days: number): Date {
  const count = Math.max(1, Math.trunc(days));
  const parts = pktParts(from);
  let cursor = new Date(Date.UTC(parts.year, parts.month, parts.day));
  let remaining = count;
  while (remaining > 0) {
    cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000);
    if (!isWeekend(cursor.getUTCDay())) remaining -= 1;
  }
  return dateAtPkt(
    cursor.getUTCFullYear(),
    cursor.getUTCMonth(),
    cursor.getUTCDate(),
    17,
    0,
  );
}

export function isSamePktDay(a: Date, b: Date): boolean {
  const left = pktParts(a);
  const right = pktParts(b);
  return (
    left.year === right.year && left.month === right.month && left.day === right.day
  );
}

/** Interpret a `datetime-local` value as Pakistan time, not the browser zone. */
export function pktLocalInputToDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59
  ) {
    return null;
  }
  return dateAtPkt(year, month - 1, day, hour, minute);
}

export function pktDateInputToDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  return dateAtPkt(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 17, 0);
}
