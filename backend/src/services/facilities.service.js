import { prisma } from '../lib/db.js';
import { httpError, isUuid } from '../lib/httpError.js';

const OWNERSHIP = ['PUBLIC', 'FAITH_BASED', 'PRIVATE', 'UNKNOWN'];
const AVAILABILITY = ['YES', 'LIKELY', 'NO', 'UNKNOWN'];
const COST = ['FREE', 'SUBSIDIZED', 'PAID', 'UNKNOWN'];
const TEXT_FIELDS = ['facilityType', 'province', 'sector', 'cell', 'address', 'phone', 'openingHours'];
const TEXT_MAX = 300;

const facilityNotFound = () => httpError(404, 'NOT_FOUND', 'Facility not found');
const serviceNotFound = () => httpError(404, 'NOT_FOUND', 'Facility service not found');

function checkEnum(value, field, allowed) {
  if (!allowed.includes(value)) throw httpError(400, 'INVALID_INPUT', `${field} must be one of ${allowed.join(', ')}`);
  return value;
}

/** Checks the facility fields an admin sent. On create, name, district, latitude and longitude are required. */
function facilityData(body = {}, { create = false } = {}) {
  const data = {};
  for (const field of ['name', 'district']) {
    if (body[field] !== undefined || create) {
      const text = typeof body[field] === 'string' ? body[field].trim() : '';
      if (!text || text.length > TEXT_MAX) throw httpError(400, 'INVALID_INPUT', `${field} is required`);
      data[field] = text;
    }
  }
  for (const field of TEXT_FIELDS) {
    if (body[field] === undefined) continue;
    if (body[field] === null || body[field] === '') data[field] = null;
    else if (typeof body[field] !== 'string' || body[field].length > TEXT_MAX) {
      throw httpError(400, 'INVALID_INPUT', `${field} must be text of at most ${TEXT_MAX} characters`);
    } else data[field] = body[field].trim();
  }
  for (const [field, min, max] of [['latitude', -90, 90], ['longitude', -180, 180]]) {
    if (body[field] !== undefined || create) {
      const n = Number(body[field]);
      if (body[field] === null || body[field] === '' || !Number.isFinite(n) || n < min || n > max) {
        throw httpError(400, 'INVALID_INPUT', `${field} must be a number from ${min} to ${max}`);
      }
      data[field] = n;
    }
  }
  if (body.ownership !== undefined) data.ownership = checkEnum(body.ownership, 'ownership', OWNERSHIP);
  if (body.isYouthFriendly !== undefined) data.isYouthFriendly = checkEnum(body.isYouthFriendly, 'isYouthFriendly', AVAILABILITY);
  if (body.isIsange !== undefined) data.isIsange = checkEnum(body.isIsange, 'isIsange', AVAILABILITY);
  if (body.showInApp !== undefined) {
    if (typeof body.showInApp !== 'boolean') throw httpError(400, 'INVALID_INPUT', 'showInApp must be true or false');
    data.showInApp = body.showInApp;
  }
  if (body.verifiedAt !== undefined) {
    if (body.verifiedAt === null) data.verifiedAt = null;
    else {
      const date = new Date(body.verifiedAt);
      if (Number.isNaN(date.getTime())) throw httpError(400, 'INVALID_INPUT', 'verifiedAt must be a date');
      data.verifiedAt = date;
    }
  }
  return data;
}

function serviceData(body = {}, { create = false } = {}) {
  const data = {};
  if (body.serviceName !== undefined || create) {
    const name = typeof body.serviceName === 'string' ? body.serviceName.trim() : '';
    if (!name || name.length > 100) throw httpError(400, 'INVALID_INPUT', 'serviceName is required (at most 100 characters)');
    data.serviceName = name;
  }
  if (body.status !== undefined) data.status = checkEnum(body.status, 'status', AVAILABILITY);
  if (body.costType !== undefined) data.costType = checkEnum(body.costType, 'costType', COST);
  return data;
}

export async function getFacilities({ 
  district, 
  province, 
  sector, 
  cell, 
  serviceName,
  isYouthFriendly,
  isIsange
} = {}) {
  const where = { showInApp: true };

  if (district) where.district = { equals: district, mode: 'insensitive' };
  if (province) where.province = { equals: province, mode: 'insensitive' };
  if (sector) where.sector = { equals: sector, mode: 'insensitive' };
  if (cell) where.cell = { equals: cell, mode: 'insensitive' };
  
  if (isYouthFriendly) where.isYouthFriendly = isYouthFriendly;
  if (isIsange) where.isIsange = isIsange;

  if (serviceName) {
    where.services = {
      some: {
        serviceName: { equals: serviceName, mode: 'insensitive' }
      }
    };
  }

  return prisma.facility.findMany({
    where,
    include: { services: true },
    orderBy: { name: 'asc' },
  });
}

// --- Admin ---

export async function getFacility(id) {
  if (!isUuid(id)) throw facilityNotFound();
  const facility = await prisma.facility.findUnique({ where: { id }, include: { services: true } });
  if (!facility) throw facilityNotFound();
  return facility;
}

/** Body: facility fields, plus optional services: [{ serviceName, status?, costType? }] */
export async function createFacility(body = {}) {
  const data = facilityData(body, { create: true });
  const services = body.services ?? [];
  if (!Array.isArray(services)) throw httpError(400, 'INVALID_INPUT', 'services must be a list');
  return prisma.facility.create({
    data: { ...data, services: { create: services.map((s) => serviceData(s, { create: true })) } },
    include: { services: true },
  });
}

/** Only the facility's own fields; services have their own endpoints. */
export async function updateFacility(id, body = {}) {
  await getFacility(id);
  const data = facilityData(body);
  if (!Object.keys(data).length) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');
  return prisma.facility.update({ where: { id }, data, include: { services: true } });
}

export async function deleteFacility(id) {
  await getFacility(id);
  await prisma.facility.delete({ where: { id } }); // its services are deleted with it
}

export async function addFacilityService(facilityId, body = {}) {
  await getFacility(facilityId);
  return prisma.facilityService.create({ data: { ...serviceData(body, { create: true }), facilityId } });
}

async function findService(id) {
  if (!isUuid(id)) throw serviceNotFound();
  const service = await prisma.facilityService.findUnique({ where: { id } });
  if (!service) throw serviceNotFound();
  return service;
}

export async function updateFacilityService(id, body = {}) {
  await findService(id);
  const data = serviceData(body);
  if (!Object.keys(data).length) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');
  return prisma.facilityService.update({ where: { id }, data });
}

export async function deleteFacilityService(id) {
  await findService(id);
  await prisma.facilityService.delete({ where: { id } });
}

// Admin: Bulk Import the 625 list
export async function importFacilities(facilitiesData) {
  // We use a transaction to ensure all or nothing is saved
  return prisma.$transaction(
    facilitiesData.map((f) => {
      return prisma.facility.create({
        data: {
          name: f.name,
          facilityType: f.facilityType,
          ownership: f.ownership || 'UNKNOWN',
          province: f.province,
          district: f.district,
          sector: f.sector,
          cell: f.cell,
          address: f.address,
          latitude: Number(f.latitude),
          longitude: Number(f.longitude),
          phone: f.phone,
          openingHours: f.openingHours,
          isYouthFriendly: f.isYouthFriendly || 'UNKNOWN',
          isIsange: f.isIsange || 'UNKNOWN',
          showInApp: f.showInApp !== false,
          verifiedAt: f.verifiedAt ? new Date(f.verifiedAt) : null,
          services: {
            create: (f.services || []).map((s) => ({
              serviceName: s.serviceName,
              status: s.status || 'UNKNOWN',
              costType: s.costType || 'UNKNOWN',
            })),
          },
        },
      });
    })
  );
}