import { config } from '../config.js';
import { logger } from './logger.js';
import { httpError } from './httpError.js';

const TIMEOUT_MS = 10_000;

/**
 * Sends one email through Resend (https://resend.com) when RESEND_API_KEY is set.
 * Without a key it only logs the email (mock mode); the text (which holds reset links) is logged outside production only.
 * Throws a 502 EMAIL_FAILED error when the provider refuses or does not answer.
 */
export async function sendMail({ to, subject, text }) {
  if (!config.resendApiKey) {
    logger.warn({ to, subject, ...(config.isProd ? {} : { text }) }, 'Email not sent (mock mode: RESEND_API_KEY is not set)');
    return { mocked: true };
  }

  let res;
  try {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.mailFrom, to: [to], subject, text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    logger.error({ err, subject }, 'Email provider did not answer');
    throw httpError(502, 'EMAIL_FAILED', 'The email could not be sent. Please try again later');
  }
  if (!res.ok) {
    logger.error({ status: res.status, body: await res.text().catch(() => ''), subject }, 'Email provider refused the email');
    throw httpError(502, 'EMAIL_FAILED', 'The email could not be sent. Please try again later');
  }
  return { mocked: false };
}

// --- Templates (EN, RW). The RW text should be checked by a Kinyarwanda speaker. ---

const TEMPLATES = {
  reset: {
    EN: (link, minutes) => ({
      subject: 'Reset your Intyoza password',
      text:
        `Hello,\n\nWe received a request to reset the password of your Intyoza account.\n` +
        `Open this link within ${minutes} minutes to choose a new password:\n\n${link}\n\n` +
        `If you did not ask for this, you can ignore this email. Your password stays the same.\n\nIntyoza`,
    }),
    RW: (link, minutes) => ({
      subject: "Hindura ijambo ry'ibanga rya Intyoza",
      text:
        `Muraho,\n\nTwakiriye icyifuzo cyo guhindura ijambo ry'ibanga rya konti yawe ya Intyoza.\n` +
        `Fungura iyi link mu minota ${minutes} kugira ngo uhitemo ijambo ry'ibanga rishya:\n\n${link}\n\n` +
        `Niba atari wowe wabisabye, wirengagize ubu butumwa. Ijambo ry'ibanga ryawe ntirihinduka.\n\nIntyoza`,
    }),
  },
  changed: {
    EN: () => ({
      subject: 'Your Intyoza password was changed',
      text:
        `Hello,\n\nThe password of your Intyoza account was just changed, reset or removed.\n` +
        `If this was not you, use "Forgot password" in the app right away or contact the Intyoza team.\n\nIntyoza`,
    }),
    RW: () => ({
      subject: "Ijambo ry'ibanga rya Intyoza ryahinduwe",
      text:
        `Muraho,\n\nIjambo ry'ibanga rya konti yawe ya Intyoza rimaze guhindurwa, cyangwa gukurwaho.\n` +
        `Niba atari wowe, hita ukoresha "Wibagiwe ijambo ry'ibanga" muri porogaramu cyangwa uvugane n'ikipe ya Intyoza.\n\nIntyoza`,
    }),
  },
};

export function passwordResetEmail(language, link, minutes) {
  return (TEMPLATES.reset[language] || TEMPLATES.reset.EN)(link, minutes);
}

export function passwordChangedEmail(language) {
  return (TEMPLATES.changed[language] || TEMPLATES.changed.EN)();
}
