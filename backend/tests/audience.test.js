// Pure rules: no database is touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canSeeAudience, audienceWhere, validateAudience, validateAgeGroups } from '../src/lib/audience.js';

const learner = (ageBand, gender) => ({ ageBand, gender, unrestricted: false });
const guest = { ageBand: 'UNKNOWN', gender: null, unrestricted: false };
const staff = { ageBand: 'UNKNOWN', gender: null, unrestricted: true };

test('visibility table from the plan (section 3.2)', () => {
  const rows = [
    [learner('AGE_15_19', 'FEMALE'), { genders: ['FEMALE'], ageGroups: [] }, true],
    [learner('AGE_15_19', 'MALE'), { genders: ['FEMALE'], ageGroups: [] }, false],
    [learner('AGE_20_24', 'MALE'), { genders: ['MALE'], ageGroups: ['AGE_20_24', 'AGE_25_PLUS'] }, true],
    [learner('AGE_15_19', 'MALE'), { genders: ['MALE'], ageGroups: ['AGE_20_24', 'AGE_25_PLUS'] }, false],
    [learner('AGE_20_24', 'PREFER_NOT_TO_SAY'), { genders: ['FEMALE'], ageGroups: [] }, false],
    [learner('AGE_20_24', 'OTHER'), { genders: ['OTHER'], ageGroups: [] }, true],
    [guest, { genders: [], ageGroups: [] }, true],
    [guest, { genders: ['MALE'], ageGroups: [] }, false],
    [guest, { genders: [], ageGroups: ['UNKNOWN'] }, true],
    [staff, { genders: ['FEMALE'], ageGroups: ['AGE_10_14'] }, true],
  ];
  for (const [access, item, expected] of rows) {
    assert.equal(canSeeAudience(access, item), expected, JSON.stringify({ access, item }));
  }
});

test('items without tags (old rows) are visible to everyone', () => {
  assert.equal(canSeeAudience(learner('AGE_10_14', 'MALE'), {}), true);
  assert.equal(canSeeAudience(guest, { ageGroups: null, genders: undefined }), true);
});

test('audienceWhere: no filter for staff, age + gender filter for learners, only untagged genders for guests', () => {
  assert.deepEqual(audienceWhere(staff), {});
  assert.deepEqual(audienceWhere(learner('AGE_15_19', 'FEMALE')), {
    AND: [
      { OR: [{ ageGroups: { isEmpty: true } }, { ageGroups: { has: 'AGE_15_19' } }] },
      { OR: [{ genders: { isEmpty: true } }, { genders: { has: 'FEMALE' } }] },
    ],
  });
  assert.deepEqual(audienceWhere(guest).AND[1], { OR: [{ genders: { isEmpty: true } }] });
});

test('validateAudience accepts arrays, JSON text and comma text, and only returns sent fields', () => {
  assert.deepEqual(validateAudience({}), {});
  assert.deepEqual(validateAudience({ genders: ['FEMALE', 'FEMALE'] }), { genders: ['FEMALE'] });
  assert.deepEqual(validateAudience({ genders: '["MALE"]', ageGroups: 'AGE_20_24, AGE_25_PLUS' }), {
    genders: ['MALE'],
    ageGroups: ['AGE_20_24', 'AGE_25_PLUS'],
  });
  assert.deepEqual(validateAudience({ genders: '', ageGroups: null }), { genders: [], ageGroups: [] });
});

test('validateAudience rejects unknown values with 400 INVALID_INPUT', () => {
  for (const body of [{ genders: ['WOMAN'] }, { ageGroups: ['AGE_30'] }, { genders: 'MALE,X' }, { genders: 5 }, { ageGroups: '[bad' }]) {
    assert.throws(() => validateAudience(body), (err) => err.status === 400 && err.code === 'INVALID_INPUT');
  }
  assert.throws(() => validateAgeGroups(['NOPE']), (err) => err.status === 400);
});
