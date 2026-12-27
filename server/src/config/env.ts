import dotenv from 'dotenv';
import path from 'path';

// Load .env file from the server root
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export interface EnvConfig {
  PORT: number;
  NODE_ENV: string;
  MONGODB_URI: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  CORS_ORIGIN: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_EMAIL: string;
  CRON_SECRET: string;
  UPLOAD_DIR: string;
}

const isProduction = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;
const placeholderSecrets = ['your-super-secret-jwt-key-change-in-production', 'your_jwt_secret_key_here'];

// The fallback secret is public in this repository, so anyone could forge logins with it
if (isProduction && (!process.env.JWT_SECRET || placeholderSecrets.includes(process.env.JWT_SECRET))) {
  throw new Error('JWT_SECRET must be set to a long random value in production');
}

export const env: EnvConfig = {
  PORT: parseInt(process.env.PORT || '5000', 10),
  NODE_ENV: process.env.NODE_ENV || 'development',
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://localhost:27017/aligntrack',
  JWT_SECRET: process.env.JWT_SECRET || 'default-dev-secret-change-me',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:3000',
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || '',
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || '',
  VAPID_EMAIL: process.env.VAPID_EMAIL || 'mailto:admin@aligntrack.com',
  CRON_SECRET: process.env.CRON_SECRET || '',
  UPLOAD_DIR: process.env.UPLOAD_DIR || 'uploads',
};

export default env;
