import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import env from '../config/env';
import { checkAndScheduleReminders } from '../services/reminderScheduler';
import { sendSuccess } from '../utils/response';
import { UnauthorizedError } from '../utils/errors';

const router = Router();

const hash = (value: string): Buffer => crypto.createHash('sha256').update(value).digest();

// Called on a schedule by Vercel (client/api/send-reminders.js), not by users
router.post('/reminders', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const provided = req.headers.authorization || '';
    if (
      !env.CRON_SECRET ||
      !crypto.timingSafeEqual(hash(provided), hash(`Bearer ${env.CRON_SECRET}`))
    ) {
      throw new UnauthorizedError('Invalid cron secret');
    }

    await checkAndScheduleReminders();
    sendSuccess(res, null, 'Reminders checked');
  } catch (error) {
    next(error);
  }
});

export default router;
