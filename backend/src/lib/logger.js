import pino from 'pino';
import { config } from '../config.js';

export const logger = pino({
  level: config.logLevel,
  redact: {
    paths: [
      // Only redact credentials and user-authored text.
      'req.headers.authorization',
      'req.headers["x-api-key"]',
      'req.body.password',
      'req.body.currentPassword',
      'req.body.newPassword',
      'req.body.temporaryPassword',
      'req.body.token',
      'req.body.message',
      'res.body.message',
      'req.body.contactMethod',
      'req.body.email',
      'req.body.fullName',
      'req.body.name',
      'req.body.phone',
      // Unanswered AI questions sent by the AI service: never logged
      'req.body.items',
    ],
    censor: '[REDACTED]',
  },
});