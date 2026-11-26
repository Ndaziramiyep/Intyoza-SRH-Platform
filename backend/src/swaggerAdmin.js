// Swagger docs for the admin tools, passwords and audience targeting (merged into swagger.js).

const AGE_BANDS = ['UNKNOWN', 'AGE_10_14', 'AGE_15_19', 'AGE_20_24', 'AGE_25_PLUS'];
const GENDERS = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'];
const LANGS3 = ['EN', 'RW', 'FR'];

const audienceProps = {
  ageGroups: { type: 'array', items: { type: 'string', enum: AGE_BANDS }, description: 'Age levels that can see it. [] = everyone', example: ['AGE_15_19', 'AGE_20_24'] },
  genders: { type: 'array', items: { type: 'string', enum: GENDERS }, description: 'Genders that can see it. [] = everyone', example: ['FEMALE'] },
};

const id = (name = 'id') => ({ name, in: 'path', required: true, schema: { type: 'string', format: 'uuid' } });
const q = (name, schema = { type: 'string' }, description) => ({ name, in: 'query', schema, ...(description ? { description } : {}) });
const pageParams = [q('page', { type: 'integer', minimum: 1 }), q('limit', { type: 'integer', minimum: 1, maximum: 100 })];
const json = (properties, required) => ({
  required: true,
  content: { 'application/json': { schema: { type: 'object', ...(required ? { required } : {}), properties } } },
});
const r = (map) => Object.fromEntries(Object.entries(map).map(([code, description]) => [code, { description }]));

const op = (tag, summary, extra = {}) => ({ tags: [tag], summary, ...extra });
const A = (summary, extra) => op('Admin', summary, extra);
const U = (summary, extra) => op('Admin: users', summary, extra);
const P = (summary, extra) => op('Passwords', summary, extra);
const L = (summary, extra) => op('Admin: Learning Hub', summary, extra);

const profileProps = {
  email: { type: 'string', format: 'email' },
  alias: { type: 'string', example: 'BraveLion482' },
  fullName: { type: 'string', nullable: true },
  phone: { type: 'string', nullable: true, example: '0788123456' },
  ageBand: { type: 'string', enum: AGE_BANDS },
  gender: { type: 'string', enum: GENDERS },
  district: { type: 'string', nullable: true },
  language: { type: 'string', enum: ['EN', 'RW'] },
};

export const adminTags = [
  { name: 'Passwords', description: 'Forgot password, reset link, change or remove your password' },
  { name: 'Admin: users', description: "The admin's own account, and managing every user (including their passwords)" },
  { name: 'Admin: Learning Hub', description: 'Categories, articles, courses and lessons, with age and gender targeting' },
];

export const adminPaths = {
  // --- Passwords (anyone) ---
  '/api/v1/auth/forgot-password': {
    post: P('Forgot password: email a reset link (valid 30 minutes)', {
      security: [],
      description: 'Always answers 200 with the same message, whether the email has an account or not. Max 10 requests per hour per IP, 3 links per hour per account.',
      requestBody: json({ email: { type: 'string', format: 'email' } }, ['email']),
      responses: r({ 200: 'Same message in every case', 429: 'Too many requests' }),
    }),
  },
  '/api/v1/auth/reset-password/check': {
    post: P('Check that a reset link is still valid (for the reset page)', {
      security: [],
      requestBody: json({ token: { type: 'string', description: 'The token from the link in the email' } }, ['token']),
      responses: r({ 200: '{ valid: true, expiresAt }', 400: 'INVALID_RESET_LINK' }),
    }),
  },
  '/api/v1/auth/reset-password': {
    post: P('Set a new password from a reset link', {
      security: [],
      description: 'The link works once. Every session of the account is logged out; the user logs in with the new password.',
      requestBody: json({ token: { type: 'string' }, newPassword: { type: 'string', minLength: 8, maxLength: 72 } }, ['token', 'newPassword']),
      responses: r({ 200: 'Password changed', 400: 'INVALID_RESET_LINK or INVALID_PASSWORD' }),
    }),
  },
  '/api/v1/auth/password': {
    patch: P('Change my password', {
      description: 'currentPassword is not needed for a Google-only account setting its first password. Other sessions are logged out; use the returned token.',
      requestBody: json({ currentPassword: { type: 'string' }, newPassword: { type: 'string', minLength: 8, maxLength: 72 } }, ['newPassword']),
      responses: r({ 200: '{ message, token }', 400: 'INVALID_PASSWORD', 401: 'currentPassword is wrong' }),
    }),
    delete: P('Remove my password (log in with Google only)', {
      requestBody: json({ currentPassword: { type: 'string' } }, ['currentPassword']),
      responses: r({ 200: '{ message, token }', 401: 'currentPassword is wrong', 409: 'NO_PASSWORD or NO_OTHER_LOGIN (no Google login linked)' }),
    }),
  },

  // --- Admin: own account ---
  '/api/v1/admin/me': {
    get: U("The admin's own profile (with private fullName and phone, hasPassword, hasGoogleLogin)", { responses: r({ 200: '{ user }' }) }),
    patch: U('Edit my profile', {
      description: 'currentPassword is required to change the email when the account has a password. role cannot be changed here.',
      requestBody: json({ ...profileProps, currentPassword: { type: 'string' } }),
      responses: r({ 200: '{ user }', 400: 'Invalid field', 401: 'currentPassword wrong', 409: 'EMAIL_IN_USE or ALIAS_IN_USE' }),
    }),
    delete: U('Delete my account', {
      requestBody: json({ password: { type: 'string' }, confirm: { type: 'string', example: 'DELETE', description: 'Only for an account without a password' } }),
      responses: r({ 200: 'Account deleted', 401: 'password is wrong', 409: 'LAST_ADMIN: make another user ADMIN first' }),
    }),
  },
  '/api/v1/admin/me/password': {
    patch: U('Change my password', {
      requestBody: json({ currentPassword: { type: 'string' }, newPassword: { type: 'string', minLength: 8 } }, ['newPassword']),
      responses: r({ 200: '{ message, token }', 401: 'currentPassword is wrong' }),
    }),
    delete: U('Remove my password (Google login only)', {
      requestBody: json({ currentPassword: { type: 'string' } }, ['currentPassword']),
      responses: r({ 200: '{ message, token }', 409: 'NO_OTHER_LOGIN' }),
    }),
  },

  // --- Admin: users ---
  '/api/v1/admin/users': {
    get: U('Search and filter users', {
      description: 'Without page and limit every matching user is returned.',
      parameters: [
        q('q', { type: 'string' }, 'Part of the email or alias'),
        q('role', { type: 'string', enum: ['USER', 'MODERATOR', 'ADMIN', 'HEALTH_REVIEWER', 'TRANSLATOR'] }),
        q('ageBand', { type: 'string', enum: AGE_BANDS }),
        q('gender', { type: 'string', enum: GENDERS }),
        q('district'),
        q('status', { type: 'string', enum: ['active', 'suspended'] }),
        ...pageParams,
      ],
      responses: r({ 200: '{ users, total, page, limit }', 400: 'Invalid filter' }),
    }),
    post: U('Create an account (e.g. a moderator)', {
      requestBody: json(
        { ...profileProps, password: { type: 'string', minLength: 8 }, role: { type: 'string', enum: ['USER', 'MODERATOR', 'ADMIN', 'HEALTH_REVIEWER', 'TRANSLATOR'] } },
        ['email', 'password'],
      ),
      responses: r({ 201: '{ user }', 400: 'Invalid field', 409: 'EMAIL_IN_USE or ALIAS_IN_USE' }),
    }),
  },
  '/api/v1/admin/users/{id}': {
    get: U('One user: profile (with private fullName and phone), consents and activity counts', {
      description: 'Each view is written to the audit log.',
      parameters: [id()],
      responses: r({ 200: '{ user }', 404: 'User not found' }),
    }),
    patch: U("Edit a user's profile", {
      description: 'Only the fields sent are changed. Role, password and status have their own endpoints.',
      parameters: [id()],
      requestBody: json(profileProps),
      responses: r({ 200: '{ user }', 400: 'Invalid field', 404: 'User not found', 409: 'EMAIL_IN_USE or ALIAS_IN_USE' }),
    }),
    delete: U('Delete a user and all their data', {
      parameters: [id()],
      responses: r({ 200: 'User deleted', 404: 'User not found', 409: 'USE_ADMIN_ME (your own account)' }),
    }),
  },
  '/api/v1/admin/users/{id}/status': {
    patch: U('Suspend or unsuspend a user', {
      description: 'A suspended user gets 403 ACCOUNT_SUSPENDED on every request and cannot log in.',
      parameters: [id()],
      requestBody: json({ suspended: { type: 'boolean' } }, ['suspended']),
      responses: r({ 200: '{ user }', 404: 'User not found', 409: 'USE_ADMIN_ME' }),
    }),
  },
  '/api/v1/admin/users/{id}/password-reset': {
    post: U('Email the user a password reset link', {
      parameters: [id()],
      responses: r({ 200: 'Link sent', 409: 'USE_ADMIN_ME or ACCOUNT_SUSPENDED', 429: 'At most 3 links per hour', 502: 'EMAIL_FAILED' }),
    }),
  },
  '/api/v1/admin/users/{id}/password': {
    put: U('Set a temporary password (the user must change it at next login)', {
      parameters: [id()],
      requestBody: json({ temporaryPassword: { type: 'string', minLength: 8 } }, ['temporaryPassword']),
      responses: r({ 200: 'Temporary password set; the user was logged out', 400: 'INVALID_PASSWORD', 409: 'USE_ADMIN_ME' }),
    }),
    delete: U("Remove a user's password and log them out", {
      parameters: [id()],
      responses: r({ 200: 'Password removed', 409: 'USE_ADMIN_ME' }),
    }),
  },

  // --- Audience ---
  '/api/v1/admin/audience/options': {
    get: A('Age levels, genders and sections to choose from, with the visibility rules', { responses: r({ 200: 'Options' }) }),
  },
  '/api/v1/admin/audience/preview': {
    get: A('See as: what a learner with this age level and gender sees', {
      parameters: [q('ageBand', { type: 'string', enum: AGE_BANDS }), q('gender', { type: 'string', enum: GENDERS }, 'Leave out to see what guests see')],
      responses: r({ 200: 'Sections, counts and lists of categories, articles, courses, myths and community spaces', 400: 'Invalid ageBand or gender' }),
    }),
  },

  // --- Learning Hub: categories and articles ---
  '/api/v1/admin/learning/categories': {
    get: L('All categories (hidden ones too) with translations and article/course counts', { responses: r({ 200: '{ categories }' }) }),
    post: L('Create a category', {
      requestBody: json(
        {
          slug: { type: 'string', example: 'contraception' },
          nameEn: { type: 'string', example: 'Contraception' },
          nameRw: { type: 'string', example: 'Kuboneza urubyaro' },
          icon: { type: 'string' },
          order: { type: 'integer' },
          visible: { type: 'boolean' },
          ...audienceProps,
        },
        ['slug', 'nameEn', 'nameRw'],
      ),
      responses: r({ 201: '{ category }', 400: 'Invalid field', 409: 'SLUG_IN_USE' }),
    }),
  },
  '/api/v1/admin/learning/categories/{id}': {
    get: L('One category', { parameters: [id()], responses: r({ 200: '{ category }', 404: 'Not found' }) }),
    patch: L('Edit a category (names, descriptions, icon, order, hide, audience)', {
      parameters: [id()],
      requestBody: json({
        slug: { type: 'string' },
        nameEn: { type: 'string' },
        nameRw: { type: 'string' },
        descriptionEn: { type: 'string', nullable: true },
        descriptionRw: { type: 'string', nullable: true },
        icon: { type: 'string', nullable: true },
        order: { type: 'integer' },
        visible: { type: 'boolean', description: 'false hides the topic and its articles from learners' },
        ...audienceProps,
      }),
      responses: r({ 200: '{ category }', 400: 'Invalid field', 404: 'Not found', 409: 'SLUG_IN_USE' }),
    }),
    delete: L('Delete a category', {
      parameters: [id(), q('force', { type: 'boolean' }, 'true also deletes its articles')],
      responses: r({ 200: 'Deleted', 404: 'Not found', 409: 'CATEGORY_NOT_EMPTY (has courses, or articles without force)' }),
    }),
  },
  '/api/v1/admin/learning/articles/{id}': {
    get: L('One article (published or not) with its learner count', { parameters: [id()], responses: r({ 200: '{ article }', 404: 'Not found' }) }),
  },

  // --- Courses and lessons ---
  '/api/v1/admin/courses': {
    get: L('All courses', {
      parameters: [q('categoryId'), q('status', { type: 'string', enum: ['DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED'] })],
      responses: r({ 200: '{ courses }' }),
    }),
    post: L('Create a course (starts as DRAFT)', {
      requestBody: json(
        { categoryId: { type: 'string', format: 'uuid' }, slug: { type: 'string', example: 'my-body-my-choices' }, order: { type: 'integer' }, givesCertificate: { type: 'boolean' }, ...audienceProps },
        ['categoryId', 'slug'],
      ),
      responses: r({ 201: '{ course }', 400: 'Invalid field', 409: 'SLUG_IN_USE' }),
    }),
  },
  '/api/v1/admin/courses/{id}': {
    get: L('One course with translations and lessons', { parameters: [id()], responses: r({ 200: '{ course }', 404: 'Not found' }) }),
    patch: L('Edit a course (category, slug, order, certificate, audience)', {
      parameters: [id()],
      requestBody: json({ categoryId: { type: 'string', format: 'uuid' }, slug: { type: 'string' }, order: { type: 'integer' }, givesCertificate: { type: 'boolean' }, ...audienceProps }),
      responses: r({ 200: '{ course }', 400: 'Invalid field', 404: 'Not found' }),
    }),
    delete: L('Delete a course', {
      parameters: [id(), q('confirm', { type: 'boolean' }, 'true deletes it even when learners started it')],
      responses: r({ 200: 'Deleted', 404: 'Not found', 409: 'HAS_LEARNERS' }),
    }),
  },
  '/api/v1/admin/courses/{id}/status': {
    patch: L('Publish or unpublish a course', {
      parameters: [id()],
      requestBody: json({ status: { type: 'string', enum: ['DRAFT', 'PUBLISHED'] } }, ['status']),
      responses: r({ 200: '{ course }', 422: 'NOT_READY, with error.details listing what is missing' }),
    }),
  },
  '/api/v1/admin/courses/{id}/translations/{language}': {
    put: L('Set the course text in one language', {
      parameters: [id(), { name: 'language', in: 'path', required: true, schema: { type: 'string', enum: LANGS3 } }],
      requestBody: json(
        { title: { type: 'string' }, description: { type: 'string' }, whatYouLearn: { type: 'array', items: { type: 'string' }, maxItems: 5, description: '3 to 5 needed to publish' } },
        ['title'],
      ),
      responses: r({ 200: '{ course }', 400: 'Invalid field' }),
    }),
    delete: L('Remove the course text in one language', {
      parameters: [id(), { name: 'language', in: 'path', required: true, schema: { type: 'string', enum: LANGS3 } }],
      responses: r({ 200: '{ course }', 409: 'English text of a published course' }),
    }),
  },
  '/api/v1/admin/courses/{id}/lessons': {
    post: L('Add a lesson to a course', {
      parameters: [id()],
      requestBody: json({ type: { type: 'string', enum: ['ARTICLE', 'AUDIO', 'VIDEO', 'MYTH_FACT', 'QUIZ'] }, order: { type: 'integer' }, minutes: { type: 'integer' } }, ['type']),
      responses: r({ 201: '{ lesson }', 400: 'Invalid field', 404: 'Course not found' }),
    }),
  },
  '/api/v1/admin/lessons/{id}': {
    get: L('One lesson with its translations', { parameters: [id()], responses: r({ 200: '{ lesson }', 404: 'Not found' }) }),
    patch: L('Edit a lesson', {
      parameters: [id()],
      requestBody: json({ type: { type: 'string' }, order: { type: 'integer' }, minutes: { type: 'integer' }, status: { type: 'string', enum: ['DRAFT', 'PUBLISHED'] } }),
      responses: r({ 200: '{ lesson }', 400: 'Invalid field', 404: 'Not found' }),
    }),
    delete: L('Delete a lesson', { parameters: [id()], responses: r({ 200: 'Deleted', 404: 'Not found' }) }),
  },
  '/api/v1/admin/lessons/{id}/translations/{language}': {
    put: L('Set the lesson text in one language', {
      parameters: [id(), { name: 'language', in: 'path', required: true, schema: { type: 'string', enum: LANGS3 } }],
      requestBody: json(
        {
          title: { type: 'string' },
          body: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, imageUrl: { type: 'string', description: 'https link' } } } },
          transcript: { type: 'string' },
          subtitlesUrl: { type: 'string' },
        },
        ['title'],
      ),
      responses: r({ 200: '{ lesson }', 400: 'Invalid field' }),
    }),
    delete: L('Remove the lesson text in one language', {
      parameters: [id(), { name: 'language', in: 'path', required: true, schema: { type: 'string', enum: LANGS3 } }],
      responses: r({ 200: '{ lesson }' }),
    }),
  },

  // --- Myths ---
  '/api/v1/admin/myths': {
    get: A('All myths with their audience', {
      parameters: [q('language', { type: 'string', enum: ['EN', 'RW'] }), q('q'), q('ageGroup', { type: 'string', enum: AGE_BANDS }), q('gender', { type: 'string', enum: GENDERS }), ...pageParams],
      responses: r({ 200: '{ myths, total, page, limit }' }),
    }),
    post: A('Create a myth', {
      requestBody: json(
        { language: { type: 'string', enum: ['EN', 'RW'] }, mythText: { type: 'string' }, factText: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } }, ...audienceProps },
        ['language', 'mythText', 'factText'],
      ),
      responses: r({ 201: '{ myth }', 400: 'Invalid field' }),
    }),
  },
  '/api/v1/admin/myths/{id}': {
    get: A('One myth', { parameters: [id()], responses: r({ 200: '{ myth }', 404: 'Not found' }) }),
    patch: A('Edit a myth', {
      parameters: [id()],
      requestBody: json({ language: { type: 'string', enum: ['EN', 'RW'] }, mythText: { type: 'string' }, factText: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } }, ...audienceProps }),
      responses: r({ 200: '{ myth }', 400: 'Invalid field', 404: 'Not found' }),
    }),
    delete: A('Delete a myth', { parameters: [id()], responses: r({ 200: 'Deleted', 404: 'Not found' }) }),
  },
  '/api/v1/admin/myths/submissions/{id}': {
    delete: A('Delete a myth sent in by a user', { parameters: [id()], responses: r({ 200: 'Deleted', 404: 'Not found' }) }),
  },
  '/api/v1/admin/myths/submissions/{id}/publish': {
    post: A('Make an answered submission a public myth', {
      parameters: [id()],
      requestBody: json({ mythText: { type: 'string' }, factText: { type: 'string', description: "Default: the admin's answer" }, language: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } }, ...audienceProps }),
      responses: r({ 201: '{ myth }', 404: 'Not found', 409: 'NOT_ANSWERED' }),
    }),
  },

  // --- Community ---
  '/api/v1/admin/community/spaces': {
    get: A('All community spaces, whoever they are for', { responses: r({ 200: '{ spaces }' }) }),
    post: A('Create a community space', {
      requestBody: json(
        { name: { type: 'string' }, description: { type: 'string' }, imageUrl: { type: 'string' }, isModerated: { type: 'boolean' }, moderatorId: { type: 'string', format: 'uuid' }, ...audienceProps },
        ['name', 'description'],
      ),
      responses: r({ 201: '{ space }', 400: 'Invalid field' }),
    }),
  },
  '/api/v1/admin/community/spaces/{spaceId}/posts': {
    get: A('All posts of a space, hidden ones included', {
      parameters: [id('spaceId'), q('hidden', { type: 'boolean' }), ...pageParams],
      responses: r({ 200: '{ posts, total, page, limit }', 404: 'Space not found' }),
    }),
  },
  '/api/v1/admin/community/comments/{commentId}/hide': {
    patch: A('Hide or show again a comment', {
      parameters: [id('commentId')],
      requestBody: json({ hidden: { type: 'boolean', default: true } }),
      responses: r({ 200: '{ comment }', 404: 'Not found' }),
    }),
  },

  // --- Facilities ---
  '/api/v1/admin/facilities/{id}': {
    get: A('One facility with its services', { parameters: [id()], responses: r({ 200: '{ facility }', 404: 'Not found' }) }),
    delete: A('Delete a facility (and its services)', { parameters: [id()], responses: r({ 200: 'Deleted', 404: 'Not found' }) }),
  },
  '/api/v1/admin/facilities/{id}/services': {
    post: A('Add a service to a facility', {
      parameters: [id()],
      requestBody: json({ serviceName: { type: 'string' }, status: { type: 'string', enum: ['YES', 'LIKELY', 'NO', 'UNKNOWN'] }, costType: { type: 'string', enum: ['FREE', 'SUBSIDIZED', 'PAID', 'UNKNOWN'] } }, ['serviceName']),
      responses: r({ 201: '{ service }', 404: 'Facility not found' }),
    }),
  },
  '/api/v1/admin/facility-services/{id}': {
    patch: A('Edit a facility service', {
      parameters: [id()],
      requestBody: json({ serviceName: { type: 'string' }, status: { type: 'string', enum: ['YES', 'LIKELY', 'NO', 'UNKNOWN'] }, costType: { type: 'string', enum: ['FREE', 'SUBSIDIZED', 'PAID', 'UNKNOWN'] } }),
      responses: r({ 200: '{ service }', 404: 'Not found' }),
    }),
    delete: A('Delete a facility service', { parameters: [id()], responses: r({ 200: 'Deleted', 404: 'Not found' }) }),
  },

  // --- Referrals, dashboard, audit ---
  '/api/v1/admin/stats': {
    get: A('Dashboard totals: users by role, age and gender; content counts; items waiting', { responses: r({ 200: 'Totals' }) }),
  },
  '/api/v1/admin/audit-log': {
    get: A('Who changed what and when', {
      parameters: [q('adminId'), q('action', { type: 'string' }, 'Prefix, e.g. "user."'), q('targetType'), q('targetId'), q('from', { type: 'string', format: 'date' }), q('to', { type: 'string', format: 'date' }), ...pageParams],
      responses: r({ 200: '{ entries, total, page, limit }', 400: 'Invalid filter' }),
    }),
  },
};

const spaceProps = {
  name: { type: 'string', example: 'Young Mothers' },
  description: { type: 'string', example: 'A safe space for young mothers.' },
  imageUrl: { type: 'string', description: 'https link' },
  isModerated: { type: 'boolean' },
  moderatorId: { type: 'string', format: 'uuid', description: 'A MODERATOR or ADMIN' },
  ...audienceProps,
};

// Changes to routes that were already documented in swagger.js (merged per method)
export const adminPathUpdates = {
  '/api/v1/community/spaces': {
    post: op('Community', 'Create a community space (ADMIN or MODERATOR only)', {
      requestBody: json(spaceProps, ['name', 'description']),
      responses: r({ 201: 'Space created', 400: 'Invalid field', 403: 'Not staff' }),
    }),
  },
  '/api/v1/admin/community/spaces/{spaceId}': {
    patch: A('Edit a community space (only the fields sent)', {
      parameters: [id('spaceId')],
      requestBody: json(spaceProps),
      responses: r({ 200: 'Space updated', 400: 'Invalid field', 404: 'Space not found' }),
    }),
  },
  '/api/v1/admin/community/reports': {
    get: A('Community reports', {
      parameters: [q('status', { type: 'string', enum: ['PENDING', 'RESOLVED', 'DISMISSED', 'ALL'], default: 'PENDING' })],
      responses: r({ 200: '{ reports }' }),
    }),
  },
  '/api/v1/admin/community/posts/{postId}/hide': {
    patch: A('Hide or show again a community post', {
      parameters: [id('postId')],
      requestBody: { required: false, content: { 'application/json': { schema: { type: 'object', properties: { hidden: { type: 'boolean', default: true } } } } } },
      responses: r({ 200: '{ post }', 404: 'Not found' }),
    }),
  },
  '/api/v1/admin/referrals/{id}': {
    get: A('One referral (fullName and phone only when a call back was asked)', { parameters: [id()], responses: r({ 200: '{ referral }', 404: 'Not found' }) }),
  },
  '/api/v1/admin/facilities': {
    post: A('Create a facility', {
      requestBody: json(
        {
          name: { type: 'string' },
          district: { type: 'string' },
          latitude: { type: 'number' },
          longitude: { type: 'number' },
          facilityType: { type: 'string' },
          ownership: { type: 'string', enum: ['PUBLIC', 'FAITH_BASED', 'PRIVATE', 'UNKNOWN'] },
          province: { type: 'string' },
          sector: { type: 'string' },
          cell: { type: 'string' },
          address: { type: 'string' },
          phone: { type: 'string' },
          openingHours: { type: 'string' },
          isYouthFriendly: { type: 'string', enum: ['YES', 'LIKELY', 'NO', 'UNKNOWN'] },
          isIsange: { type: 'string', enum: ['YES', 'LIKELY', 'NO', 'UNKNOWN'] },
          showInApp: { type: 'boolean' },
          services: { type: 'array', items: { type: 'object', properties: { serviceName: { type: 'string' }, status: { type: 'string' }, costType: { type: 'string' } } } },
        },
        ['name', 'district', 'latitude', 'longitude'],
      ),
      responses: r({ 201: '{ facility }', 400: 'Invalid field' }),
    }),
  },
};
