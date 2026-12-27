import mongoose from 'mongoose';
import env from './env';
import { loadDb } from '../services/localDb';

// Set once local development has fallen back to the JSON file database
let usingLocalDb = false;

export const connectDatabase = async (): Promise<void> => {
  if (mongoose.connection.readyState === 1 || usingLocalDb) {
    return;
  }

  const isProduction = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;

  if (isProduction && (!env.MONGODB_URI || env.MONGODB_URI.includes('localhost'))) {
    throw new Error(
      'CRITICAL: MONGODB_URI environment variable is missing or set to localhost on Vercel! Please add your real MongoDB Atlas connection string to Vercel Environment Variables.'
    );
  }

  try {
    // Attempt connecting with 5s timeout
    await mongoose.connect(env.MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 10000,
    });
    console.log('MongoDB connected successfully');
  } catch (error: any) {
    if (isProduction) {
      console.error('CRITICAL: Failed to connect to MongoDB Atlas in production:', error.message);
      throw new Error(
        `Failed to connect to MongoDB Atlas: ${error.message}. Please verify your MongoDB Atlas password and Network Access (allow 0.0.0.0/0).`
      );
    }

    console.warn(
      'Notice: Local MongoDB service not detected on localhost:27017.\n' +
      'Automatically activating built-in persistent local database (server/data/db.json).\n' +
      'All features, authentication, wear time, and records will persist locally without requiring Docker or MongoDB installation!'
    );
    // Stop retrying in the background so requests don't switch databases mid-session
    await mongoose.disconnect();
    loadDb();
    usingLocalDb = true;
  }
};

export default connectDatabase;
