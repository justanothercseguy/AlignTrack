import { formatInTimeZone } from 'date-fns-tz';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

/**
 * Calendar date (YYYY-MM-DD) in the user's timezone.
 * Hosted servers run in UTC, so the server's own date can be a day behind or ahead of the user's.
 */
export const dateInTimezone = (date: Date, timezone?: string): string => {
  try {
    return formatInTimeZone(date, timezone || DEFAULT_TIMEZONE, 'yyyy-MM-dd');
  } catch {
    // Unknown timezone name saved on the profile
    return formatInTimeZone(date, DEFAULT_TIMEZONE, 'yyyy-MM-dd');
  }
};

export const todayInTimezone = (timezone?: string): string => dateInTimezone(new Date(), timezone);
