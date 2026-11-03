/**
 * Parse a datetime returned by the backend.
 *
 * The API serialises `activities.start_time` (a `timestamp without time zone`
 * column that stores UTC) without a trailing `Z`. `new Date("2026-11-03T13:30:00")`
 * would interpret that as local time, shifting every displayed time by the
 * device's UTC offset. Treat values without an explicit offset as UTC.
 */
export function parseServerDate(value: string): Date {
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);

  return new Date(hasTimezone ? value : `${value}Z`);
}
