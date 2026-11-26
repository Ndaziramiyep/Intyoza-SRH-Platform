import { prisma } from '../lib/db.js';
import { normalizeRwandaPhone } from '../lib/phone.js';
import { isUuid } from '../lib/httpError.js';

const REFERRAL_STATUSES = ['PENDING', 'CONTACTED', 'RESOLVED', 'CANCELLED'];
const NOTES_MAX = 5000;
const REFERRAL_USER = { select: { id: true, alias: true, ageBand: true, district: true, fullName: true, phone: true } };

// fullName and phone are shared only for referrals where the user asked for a call back.
function hidePrivateUnlessCallback(r) {
  if (r.callbackRequested || !r.user) return r;
  const user = { ...r.user };
  delete user.fullName;
  delete user.phone;
  return { ...r, user };
}

function httpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

// user actions

/**
 * Creates a referral. With `callback: true` the user asks a professional to call them back:
 * the number is `phone` from the body, or else the phone saved on their profile. Only then
 * may professionals see the user's fullName and phone.
 */
export async function createReferral({ userId, contactMethod, topic, callback, phone }) {
  if (callback === true) {
    let number = null;
    if (phone !== undefined && phone !== null && phone !== '') {
      number = normalizeRwandaPhone(phone);
      if (!number) throw httpError(400, 'INVALID_PHONE', 'phone must be 07XXXXXXXX or +2507XXXXXXXX');
    } else {
      const user = await prisma.user.findUnique({ where: { id: userId }, select: { phone: true } });
      number = user?.phone || null;
    }
    if (!number) {
      throw httpError(400, 'PHONE_REQUIRED', 'A phone number is required for a call back: send phone or add one to your profile');
    }
    return prisma.proReferral.create({
      data: { userId, contactMethod: number, topic, callbackRequested: true },
    });
  }

  if (!contactMethod) {
    throw httpError(400, 'INVALID_INPUT', 'Contact method (phone or email) is required');
  }

  return prisma.proReferral.create({
    data: { userId, contactMethod, topic },
  });
}

export async function getUserReferrals(userId) {
  return prisma.proReferral.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });
}

// admin actions

export async function getAllReferrals({ status } = {}) {
  const where = {};
  if (status) {
    if (!REFERRAL_STATUSES.includes(status)) throw httpError(400, 'INVALID_INPUT', `status must be one of ${REFERRAL_STATUSES.join(', ')}`);
    where.status = status;
  }

  const referrals = await prisma.proReferral.findMany({
    where,
    include: { user: REFERRAL_USER },
    orderBy: { createdAt: 'desc' },
  });
  return referrals.map(hidePrivateUnlessCallback);
}

export async function getReferral(id) {
  const referral = isUuid(id) ? await prisma.proReferral.findUnique({ where: { id }, include: { user: REFERRAL_USER } }) : null;
  if (!referral) throw httpError(404, 'NOT_FOUND', 'Referral not found');
  return hidePrivateUnlessCallback(referral);
}

/** Body: { status?, notes? }. Only the fields sent are changed. */
export async function updateReferralStatus(id, { status, notes } = {}) {
  await getReferral(id);
  const data = {};
  if (status !== undefined) {
    if (!REFERRAL_STATUSES.includes(status)) throw httpError(400, 'INVALID_INPUT', `status must be one of ${REFERRAL_STATUSES.join(', ')}`);
    data.status = status;
  }
  if (notes !== undefined) {
    if (notes !== null && (typeof notes !== 'string' || notes.length > NOTES_MAX)) {
      throw httpError(400, 'INVALID_INPUT', `notes must be text of at most ${NOTES_MAX} characters`);
    }
    data.notes = notes;
  }
  if (!Object.keys(data).length) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');
  return prisma.proReferral.update({ where: { id }, data });
}
