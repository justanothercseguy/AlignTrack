import { formatInTimeZone } from 'date-fns-tz';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const formatForUser = (date: Date, timezone: string | undefined, pattern: string): string => {
  try {
    return formatInTimeZone(date, timezone || DEFAULT_TIMEZONE, pattern);
  } catch {
    // Unknown timezone name saved on the profile
    return formatInTimeZone(date, DEFAULT_TIMEZONE, pattern);
  }
};

/**
 * Calendar date (YYYY-MM-DD) in the user's timezone.
 * Hosted servers run in UTC, so the server's own date can be a day behind or ahead of the user's.
 */
export const dateInTimezone = (date: Date, timezone?: string): string =>
  formatForUser(date, timezone, 'yyyy-MM-dd');

export const todayInTimezone = (timezone?: string): string => dateInTimezone(new Date(), timezone);

/** Time of day (HH:mm) in the user's timezone. */
export const timeInTimezone = (date: Date, timezone?: string): string => formatForUser(date, timezone, 'HH:mm');
