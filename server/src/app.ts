import express from 'express';
import mongoose from 'mongoose';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import { corsOptions } from './config/cors';
import { generalLimiter } from './middleware/rateLimiter';
import { errorHandler } from './middleware/errorHandler';
import { connectDatabase } from './config/database';

// Import all route files
import authRoutes from './routes/auth';
import alignerSetRoutes from './routes/alignerSets';
import wearSessionRoutes from './routes/wearSessions';
import appointmentRoutes from './routes/appointments';
import journalRoutes from './routes/journal';
import questionRoutes from './routes/questions';
import notificationRoutes from './routes/notifications';
import calendarRoutes from './routes/calendar';
import reportRoutes from './routes/reports';
import settingsRoutes from './routes/settings';
import cronRoutes from './routes/cron';

const app = express();

// Render and Vercel sit behind a proxy; without this every visitor shares one rate limit
app.set('trust proxy', 1);

// Security middleware
app.use(helmet());
app.use(cors(corsOptions));
app.use(generalLimiter);

// Health check & root status
app.get('/', (req, res) => {
  res.json({ success: true, message: 'AlignTrack Backend API is live and running!' });
});
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Ensure MongoDB is connected before handling ANY request
app.use(async (req, res, next) => {
  try {
    await connectDatabase();
  } catch (err) {
    console.error('Database connection error in middleware:', err);
    // Never continue without a database: writes would be accepted and then lost
    res.status(503).json({ success: false, message: 'Database is unavailable, please try again shortly' });
    return;
  }
  next();
});

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Logging
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Database status
app.get('/api/db-status', (req, res) => {
  res.json({ isConnected: mongoose.connection.readyState === 1 });
});

// Responses are personal: browsers and proxies must not keep copies of them
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});

// Routes (supports both /api/xxx and /xxx)
app.use('/api/auth', authRoutes);
app.use('/auth', authRoutes);

app.use('/api/aligner-sets', alignerSetRoutes);
app.use('/aligner-sets', alignerSetRoutes);

app.use('/api/wear-sessions', wearSessionRoutes);
app.use('/wear-sessions', wearSessionRoutes);

app.use('/api/appointments', appointmentRoutes);
app.use('/appointments', appointmentRoutes);

app.use('/api/journal', journalRoutes);
app.use('/journal', journalRoutes);

app.use('/api/questions', questionRoutes);
app.use('/questions', questionRoutes);

app.use('/api/notifications', notificationRoutes);
app.use('/notifications', notificationRoutes);

app.use('/api/calendar', calendarRoutes);
app.use('/calendar', calendarRoutes);

app.use('/api/reports', reportRoutes);
app.use('/reports', reportRoutes);

app.use('/api/settings', settingsRoutes);
app.use('/settings', settingsRoutes);

app.use('/api/cron', cronRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

// Error handler
app.use(errorHandler);

export default app;
