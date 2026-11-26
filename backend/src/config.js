import 'dotenv/config';

const required = ['NODE_ENV', 'PORT', 'JWT_SECRET'];
for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

if (process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters');
}

export const config = Object.freeze({
  env: process.env.NODE_ENV,
  isProd: process.env.NODE_ENV === 'production',
  isDev: process.env.NODE_ENV !== 'production',
  port: Number(process.env.PORT),
  logLevel: process.env.LOG_LEVEL || 'info',
  databaseUrl: process.env.DATABASE_URL || null,
  aiProvider: process.env.AI_PROVIDER || 'mock',
  aiServiceUrl: (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, ''),
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS) || 15_000,
  aiServiceKey: process.env.AI_SERVICE_KEY || null,
  // AI data management (patrick01.md section 4)
  aiUnansweredRetentionDays: Number(process.env.AI_UNANSWERED_RETENTION_DAYS) || 90,
  aiDocumentMaxMb: Number(process.env.AI_DOCUMENT_MAX_MB) || 25,
  // Minutes between checks that the AI service has the latest published data (0 = off)
  aiSyncIntervalMin: process.env.AI_SYNC_INTERVAL_MIN === undefined ? 10 : Number(process.env.AI_SYNC_INTERVAL_MIN) || 0,
  // Check on save that a YouTube video exists (oEmbed). Off in tests and with YOUTUBE_VERIFY=false.
  youtubeVerify: process.env.YOUTUBE_VERIFY !== 'false' && process.env.NODE_ENV !== 'test',
  corsOrigin: process.env.CORS_ORIGIN || null,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  // Google OAuth
  googleClientId: process.env.GOOGLE_CLIENT_ID || null,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || null,
  googleCallbackUrl: process.env.GOOGLE_CALLBACK_URL || 'http://localhost:4000/api/v1/auth/google/callback',
  // Email (password reset). Without RESEND_API_KEY emails are not sent: the server logs them instead (mock mode).
  resendApiKey: process.env.RESEND_API_KEY || null,
  mailFrom: process.env.MAIL_FROM || 'Intyoza <no-reply@intyoza.rw>',
  // Web app address used in email links (e.g. https://intyoza.vercel.app/reset-password?token=...)
  appUrl: (process.env.APP_URL || process.env.CORS_ORIGIN || 'http://localhost:5173').replace(/\/$/, ''),
  version: '0.1.0',
});