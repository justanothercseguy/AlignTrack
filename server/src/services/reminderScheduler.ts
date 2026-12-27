import cron from 'node-cron';
import { parseISO, differenceInCalendarDays } from 'date-fns';
import User from '../models/User';
import AlignerSet from '../models/AlignerSet';
import Appointment from '../models/Appointment';
import Notification from '../models/Notification';
import { timeInTimezone, todayInTimezone } from '../utils/timezone';
import { sendPushNotification } from './pushNotification';

// Scheduled wake-ups can land anywhere within an hour (8:30-9:29 AM in India for the 9:00 AM default),
// so a reminder may go out slightly early instead of waiting for the next wake-up.
const EARLY_MINUTES = 30;

const isReminderTime = (preferredTime?: string, timezone?: string): boolean => {
  const toMinutes = (time: string): number => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
  };
  return toMinutes(timeInTimezone(new Date(), timezone)) >= toMinutes(preferredTime || '09:00') - EARLY_MINUTES;
};

/**
 * Checks for upcoming appointment and aligner change reminders across all active users.
 */
const runReminderCheck = async (): Promise<void> => {
  try {
    const users = await User.find({});

    for (const user of users) {
      const userId = user._id.toString();
      // Wait for the user's preferred time so phones don't buzz at midnight
      if (!isReminderTime(user.notificationPreferences?.appointmentReminderTime, user.timezone)) continue;

      const todayStr = todayInTimezone(user.timezone);
      const today = parseISO(todayStr);

      // 1. Process Appointment Reminders
      const upcomingAppointments = await Appointment.find({
        userId,
        status: 'upcoming',
        date: { $gte: todayStr },
      });

      for (const appt of upcomingAppointments) {
        const daysUntil = differenceInCalendarDays(parseISO(appt.date), today);

        // 1 day before reminder
        if (daysUntil === 1 && appt.reminderConfig?.oneDayBefore) {
          const dedupKey = `appt_${appt._id}_${appt.date}_1day`;
          const existing = await Notification.findOne({ userId, deduplicationKey: dedupKey });

          if (!existing) {
            const notif = await Notification.create({
              userId,
              type: 'appointment_reminder',
              title: 'Upcoming Appointment Tomorrow',
              message: `You have an appointment: "${appt.title}" scheduled for tomorrow${appt.time ? ` at ${appt.time}` : ''}. Review your questions and journal entries!`,
              relatedModel: 'Appointment',
              relatedId: appt._id,
              deduplicationKey: dedupKey,
              actionUrl: `/appointments`,
            });

            await sendPushNotification(userId, {
              title: notif.title,
              message: notif.message,
              actionUrl: notif.actionUrl,
              notificationId: notif._id.toString(),
            });
          }
        }

        // Day of reminder
        if (daysUntil === 0 && appt.reminderConfig?.dayOf) {
          const dedupKey = `appt_${appt._id}_${appt.date}_dayof`;
          const existing = await Notification.findOne({ userId, deduplicationKey: dedupKey });

          if (!existing) {
            const notif = await Notification.create({
              userId,
              type: 'appointment_reminder',
              title: 'Appointment Today',
              message: `You have an appointment: "${appt.title}" today${appt.time ? ` at ${appt.time}` : ''}. Good luck!`,
              relatedModel: 'Appointment',
              relatedId: appt._id,
              deduplicationKey: dedupKey,
              actionUrl: `/appointments`,
            });

            await sendPushNotification(userId, {
              title: notif.title,
              message: notif.message,
              actionUrl: notif.actionUrl,
              notificationId: notif._id.toString(),
            });
          }
        }
      }

      // 2. Process Aligner Set Reminders
      const currentSet = await AlignerSet.findOne({ userId, status: 'current' });
      if (currentSet && currentSet.plannedChangeDate) {
        const daysUntil = differenceInCalendarDays(parseISO(currentSet.plannedChangeDate), today);
        const userPrefs = user.notificationPreferences;

        // 1, 2 or 3 days before planned change, as chosen in settings
        const wantsAdvanceReminder =
          (daysUntil === 1 && userPrefs?.alignerReminder1DayBefore) ||
          (daysUntil === 2 && userPrefs?.alignerReminder2DaysBefore) ||
          (daysUntil === 3 && userPrefs?.alignerReminder3DaysBefore);
        if (wantsAdvanceReminder) {
          const dedupKey = `aligner_${currentSet._id}_${currentSet.plannedChangeDate}_${daysUntil}day`;
          const when = daysUntil === 1 ? 'tomorrow' : `in ${daysUntil} days`;
          const existing = await Notification.findOne({ userId, deduplicationKey: dedupKey });

          if (!existing) {
            const notif = await Notification.create({
              userId,
              type: 'aligner_change',
              title: `Set ${currentSet.setNumber} Change Reminder`,
              message: `Set ${currentSet.setNumber} is scheduled for review/change ${when}, ${currentSet.plannedChangeDate}. Check your orthodontist's instructions.`,
              relatedModel: 'AlignerSet',
              relatedId: currentSet._id,
              deduplicationKey: dedupKey,
              actionUrl: `/aligners`,
            });

            await sendPushNotification(userId, {
              title: notif.title,
              message: notif.message,
              actionUrl: notif.actionUrl,
              notificationId: notif._id.toString(),
            });
          }
        }

        // On planned change date
        if (daysUntil === 0 && userPrefs?.alignerReminderOnDay) {
          const dedupKey = `aligner_${currentSet._id}_${currentSet.plannedChangeDate}_dayof`;
          const existing = await Notification.findOne({ userId, deduplicationKey: dedupKey });

          if (!existing) {
            const notif = await Notification.create({
              userId,
              type: 'aligner_change',
              title: `Set ${currentSet.setNumber} Planned Change Date`,
              message: `Today is the planned change date for Set ${currentSet.setNumber}. Once ready and confirmed with your orthodontist, log your switch!`,
              relatedModel: 'AlignerSet',
              relatedId: currentSet._id,
              deduplicationKey: dedupKey,
              actionUrl: `/aligners`,
            });

            await sendPushNotification(userId, {
              title: notif.title,
              message: notif.message,
              actionUrl: notif.actionUrl,
              notificationId: notif._id.toString(),
            });
          }
        }

        // Overdue reminder
        if (daysUntil < 0 && userPrefs?.alignerOverdueReminder) {
          const dedupKey = `aligner_${currentSet._id}_overdue_${todayStr}`;
          const existing = await Notification.findOne({ userId, deduplicationKey: dedupKey });

          if (!existing) {
            const notif = await Notification.create({
              userId,
              type: 'aligner_overdue',
              title: `Set ${currentSet.setNumber} Past Planned Change`,
              message: `Your scheduled change date (${currentSet.plannedChangeDate}) has passed. Confirm your next step with your orthodontist if the plan has changed.`,
              relatedModel: 'AlignerSet',
              relatedId: currentSet._id,
              deduplicationKey: dedupKey,
              actionUrl: `/aligners`,
            });

            await sendPushNotification(userId, {
              title: notif.title,
              message: notif.message,
              actionUrl: notif.actionUrl,
              notificationId: notif._id.toString(),
            });
          }
        }
      }
    }
  } catch (error) {
    console.error('Error during reminder scheduler execution:', error);
    throw error;
  }
};

let currentRun: Promise<void> | null = null;

/**
 * Checks reminders once at a time. A wake-up call often lands during the check that runs at
 * startup; joining that run prevents the same reminder from being sent twice.
 */
export const checkAndScheduleReminders = (): Promise<void> => {
  if (!currentRun) {
    currentRun = runReminderCheck().finally(() => {
      currentRun = null;
    });
  }
  return currentRun;
};

/**
 * Initializes the background cron job to check reminders every hour.
 */
export const initReminderScheduler = (): void => {
  // Check reminders immediately upon startup
  checkAndScheduleReminders().catch((err) =>
    console.error('Initial reminder check error:', err)
  );

  // Run every hour at minute 0
  cron.schedule('0 * * * *', async () => {
    await checkAndScheduleReminders().catch(() => undefined); // already logged
  });
};

export const startReminderScheduler = initReminderScheduler;

