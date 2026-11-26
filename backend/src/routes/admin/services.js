import { Router } from 'express';
import { logAdminAction } from '../../lib/audit.js';
import { prisma } from '../../lib/db.js';
import {
  getFacility,
  createFacility,
  updateFacility,
  deleteFacility,
  importFacilities,
  addFacilityService,
  updateFacilityService,
  deleteFacilityService,
} from '../../services/facilities.service.js';
import { getAllReferrals, getReferral, updateReferralStatus } from '../../services/professionals.service.js';

// Youth Health Connect (facilities and their services) and Professionals (referrals)
export const servicesAdminRouter = Router();

const log = (req, action, targetType, targetId, changes) => logAdminAction(req, { action, targetType, targetId, changes });

// --- Facilities ---

servicesAdminRouter.get('/facilities', async (req, res, next) => {
  try {
    const facilities = await prisma.facility.findMany({ include: { services: true }, orderBy: { name: 'asc' } });
    res.json({ facilities });
  } catch (err) { next(err); }
});

// Body: { name, district, latitude, longitude, ...other fields, services?: [{ serviceName, status?, costType? }] }
servicesAdminRouter.post('/facilities', async (req, res, next) => {
  try {
    const facility = await createFacility(req.body || {});
    await log(req, 'facility.create', 'Facility', facility.id, { name: facility.name });
    res.status(201).json({ facility });
  } catch (err) { next(err); }
});

// Body: { facilities: [...] }
servicesAdminRouter.post('/facilities/import', async (req, res, next) => {
  try {
    const { facilities } = req.body || {};
    if (!Array.isArray(facilities)) {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Expected an array of facilities', requestId: req.id } });
    }
    const imported = await importFacilities(facilities);
    await log(req, 'facility.import', 'Facility', null, { count: imported.length });
    res.status(201).json({ count: imported.length, message: 'Facilities imported successfully' });
  } catch (err) { next(err); }
});

servicesAdminRouter.get('/facilities/:id', async (req, res, next) => {
  try {
    res.json({ facility: await getFacility(req.params.id) });
  } catch (err) { next(err); }
});

servicesAdminRouter.patch('/facilities/:id', async (req, res, next) => {
  try {
    const facility = await updateFacility(req.params.id, req.body || {});
    await log(req, 'facility.update', 'Facility', facility.id, req.body);
    res.json({ facility });
  } catch (err) { next(err); }
});

servicesAdminRouter.delete('/facilities/:id', async (req, res, next) => {
  try {
    await deleteFacility(req.params.id);
    await log(req, 'facility.delete', 'Facility', req.params.id);
    res.json({ message: 'Facility deleted' });
  } catch (err) { next(err); }
});

// Body: { serviceName, status?, costType? }
servicesAdminRouter.post('/facilities/:id/services', async (req, res, next) => {
  try {
    const service = await addFacilityService(req.params.id, req.body || {});
    await log(req, 'facilityService.create', 'FacilityService', service.id, req.body);
    res.status(201).json({ service });
  } catch (err) { next(err); }
});

servicesAdminRouter.patch('/facility-services/:id', async (req, res, next) => {
  try {
    const service = await updateFacilityService(req.params.id, req.body || {});
    await log(req, 'facilityService.update', 'FacilityService', service.id, req.body);
    res.json({ service });
  } catch (err) { next(err); }
});

servicesAdminRouter.delete('/facility-services/:id', async (req, res, next) => {
  try {
    await deleteFacilityService(req.params.id);
    await log(req, 'facilityService.delete', 'FacilityService', req.params.id);
    res.json({ message: 'Facility service deleted' });
  } catch (err) { next(err); }
});

// --- Referrals ---

// ?status=PENDING | CONTACTED | RESOLVED | CANCELLED
servicesAdminRouter.get('/referrals', async (req, res, next) => {
  try {
    res.json({ referrals: await getAllReferrals({ status: req.query.status }) });
  } catch (err) { next(err); }
});

servicesAdminRouter.get('/referrals/:id', async (req, res, next) => {
  try {
    res.json({ referral: await getReferral(req.params.id) });
  } catch (err) { next(err); }
});

// Body: { status?, notes? }
servicesAdminRouter.patch('/referrals/:id', async (req, res, next) => {
  try {
    const { status, notes } = req.body || {};
    const referral = await updateReferralStatus(req.params.id, { status, notes });
    await log(req, 'referral.update', 'ProReferral', referral.id, { status });
    res.json({ referral });
  } catch (err) { next(err); }
});
