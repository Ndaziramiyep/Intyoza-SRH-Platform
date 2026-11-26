import { Router } from 'express';
import { listPolicies, setPolicy, setPolicies, SECTIONS } from '../../lib/audience.js';
import { logAdminAction } from '../../lib/audit.js';
import { audienceOptions, previewAudience } from '../../services/audience.service.js';

// Who can see what: sections per age level, and the "see as" preview.
export const accessRouter = Router();

accessRouter.get('/audience/options', (req, res) => {
  res.json(audienceOptions());
});

// ?ageBand=AGE_15_19&gender=FEMALE (leave gender out to see what guests see)
accessRouter.get('/audience/preview', async (req, res, next) => {
  try {
    const preview = await previewAudience({ ageBand: req.query.ageBand, gender: req.query.gender });
    res.json(preview);
  } catch (err) { next(err); }
});

accessRouter.get('/age-policies', async (req, res, next) => {
  try {
    const policies = await listPolicies();
    res.json({ policies, sections: SECTIONS });
  } catch (err) { next(err); }
});

// Same settings for several levels at once.
// Body: { ageBands: AgeBand[], sections: AppSection[], hiddenCategoryIds?: uuid[], notes?: string }
accessRouter.put('/age-policies', async (req, res, next) => {
  try {
    const { ageBands, ...settings } = req.body || {};
    const policies = await setPolicies(ageBands, settings, req.user.id);
    await logAdminAction(req, { action: 'agePolicy.update', targetType: 'AgeBandPolicy', targetId: ageBands.join(','), changes: settings });
    res.json({ policies });
  } catch (err) { next(err); }
});

// Body: { sections: AppSection[], hiddenCategoryIds?: uuid[], notes?: string }. Replaces the level's settings.
accessRouter.put('/age-policies/:ageBand', async (req, res, next) => {
  try {
    const policy = await setPolicy(req.params.ageBand, req.body, req.user.id);
    await logAdminAction(req, { action: 'agePolicy.update', targetType: 'AgeBandPolicy', targetId: req.params.ageBand, changes: req.body });
    res.json({ policy });
  } catch (err) { next(err); }
});
