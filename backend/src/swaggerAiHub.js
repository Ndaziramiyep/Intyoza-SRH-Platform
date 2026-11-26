// Swagger docs for AI data management, the Learning Hub (admin, review, reports, learner API), YouTube videos,
// community groups and saved chats (patrick01.md). Merged into swagger.js.

const AGE_BANDS = ['UNKNOWN', 'AGE_10_14', 'AGE_15_19', 'AGE_20_24', 'AGE_25_PLUS'];
const GENDERS = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'];
const LANGS2 = ['EN', 'RW'];
const LANGS3 = ['EN', 'RW', 'FR'];
const LESSON_TYPES = ['ARTICLE', 'AUDIO', 'VIDEO', 'MYTH_FACT', 'QUIZ'];
const STATUSES = ['DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED'];
const REVIEW_STATUSES = ['NEW', 'ADDED_AS_QUESTION', 'ADDED_AS_PHRASING', 'ALREADY_ANSWERED', 'IGNORED'];

const id = (name = 'id') => ({ name, in: 'path', required: true, schema: { type: 'string', format: 'uuid' } });
const path = (name, schema = { type: 'string' }) => ({ name, in: 'path', required: true, schema });
const q = (name, schema = { type: 'string' }, description) => ({ name, in: 'query', schema, ...(description ? { description } : {}) });
const pageParams = [q('page', { type: 'integer', minimum: 1 }), q('limit', { type: 'integer', minimum: 1, maximum: 100 })];
const json = (properties, required) => ({
  required: true,
  content: { 'application/json': { schema: { type: 'object', ...(required ? { required } : {}), properties } } },
});
const multipart = (properties, required) => ({
  required: true,
  content: { 'multipart/form-data': { schema: { type: 'object', required, properties } } },
});
const r = (map) => Object.fromEntries(Object.entries(map).map(([code, description]) => [code, { description }]));
const op = (tag, summary, extra = {}) => ({ tags: [tag], summary, ...extra });

const AI = (s, e) => op('Admin: AI data', s, e);
const SVC = (s, e) => op('AI service (X-API-Key)', s, { security: [{ serviceKey: [] }], ...e });
const HUB = (s, e) => op('Admin: Learning Hub', s, e);
const REV = (s, e) => op('Admin: Learning Hub review', s, e);
const LEARN = (s, e) => op('Learning Hub (learners)', s, e);
const COM = (s, e) => op('Community', s, e);
const CHAT = (s, e) => op('AI Chat', s, e);

const audienceProps = {
  ageGroups: { type: 'array', items: { type: 'string', enum: AGE_BANDS }, description: '[] = everyone' },
  genders: { type: 'array', items: { type: 'string', enum: GENDERS }, description: '[] = everyone' },
};
const youtubeProp = {
  youtubeUrl: {
    type: 'string',
    nullable: true,
    description: 'Optional YouTube video: youtube.com/watch?v=…, youtu.be/…, youtube.com/shorts/… or /embed/…. null or "" removes it. 400 INVALID_YOUTUBE_URL / YOUTUBE_VIDEO_UNAVAILABLE',
    example: 'https://youtu.be/dQw4w9WgXcQ',
  },
};
const perLanguage = (description) => ({ type: 'object', description, properties: Object.fromEntries(LANGS3.map((l) => [l, { type: 'string' }])) });
const courseText = {
  type: 'object',
  properties: { title: { type: 'string' }, description: { type: 'string' }, whatYouLearn: { type: 'array', items: { type: 'string' }, maxItems: 5 } },
};
const questionItem = {
  type: 'object',
  required: ['question', 'options', 'correctIndex'],
  properties: {
    question: { type: 'string' },
    options: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4, description: 'MYTH_FACT: exactly 2' },
    correctIndex: { type: 'integer' },
    explanation: { type: 'string' },
    use: { type: 'string', enum: ['BEFORE', 'AFTER', 'BOTH'] },
  },
};
const screens = { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, imageUrl: { type: 'string', description: 'https link' } } } };
const filters = [
  q('category', { type: 'string' }, 'Category id or slug'),
  q('course', { type: 'string' }, 'Course id or slug'),
  q('from', { type: 'string', format: 'date' }, 'Learners who started on or after this day'),
  q('to', { type: 'string', format: 'date' }),
  q('ageGroup', { type: 'string', enum: AGE_BANDS }),
  q('gender', { type: 'string', enum: GENDERS }),
  q('district', { type: 'string' }),
];

export const aiHubSecuritySchemes = {
  serviceKey: { type: 'apiKey', in: 'header', name: 'X-API-Key', description: 'AI_SERVICE_KEY: only the deployed AI service' },
};

export const aiHubTags = [
  { name: 'Admin: AI data', description: 'Approved AI answers, phrasings, trusted documents, unanswered questions, publish. ADMIN; HEALTH_REVIEWER can edit and review but not delete or publish' },
  { name: 'AI service (X-API-Key)', description: 'Only for the deployed AI service (header X-API-Key = AI_SERVICE_KEY), never a user login' },
  { name: 'Admin: Learning Hub review', description: 'Submit, health review, publish, versions, translation queue, reports' },
  { name: 'Learning Hub (learners)', description: 'Published courses the user may see, progress and certificates' },
];

export const aiHubPaths = {
  // --- AI data (admin) ---
  '/api/v1/admin/ai/status': {
    get: AI("The AI service's /health and the backend's data version", { responses: r({ 200: '{ ai: { reachable, health | reason }, backend: { version, questions, unansweredNew, documents }, loadedVersion, inSync, lastSync }' }) }),
  },
  '/api/v1/admin/ai/questions': {
    get: AI('List and search questions', {
      parameters: [q('q', { type: 'string' }, 'Searches code, question and answer'), q('topic'), q('status', { type: 'string', enum: ['DRAFT', 'PUBLISHED'] }), ...pageParams],
      responses: r({ 200: '{ questions (with phrasingsCount, hasUnpublishedChanges), total }' }),
    }),
    post: AI('Add a question (DRAFT until the next Publish)', {
      requestBody: json(
        {
          code: { type: 'string', example: 'FP012' },
          topic: { type: 'string', example: 'Contraception' },
          questionEn: { type: 'string' },
          questionRw: { type: 'string' },
          answerEn: { type: 'string' },
          answerRw: { type: 'string' },
          sources: { type: 'array', items: { type: 'string' } },
        },
        ['code', 'topic', 'questionEn', 'answerEn'],
      ),
      responses: r({ 201: '{ question }', 400: 'Invalid field', 409: 'CODE_IN_USE' }),
    }),
  },
  '/api/v1/admin/ai/questions/{id}': {
    get: AI('One question with its phrasings', { parameters: [id()], responses: r({ 200: '{ question }', 404: 'Not found' }) }),
    patch: AI('Edit a question. A published one goes back to DRAFT; the AI keeps the published text until the next Publish', {
      parameters: [id()],
      requestBody: json({ code: { type: 'string' }, topic: { type: 'string' }, questionEn: { type: 'string' }, questionRw: { type: 'string' }, answerEn: { type: 'string' }, answerRw: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } } }),
      responses: r({ 200: '{ question }', 400: 'Invalid field', 404: 'Not found' }),
    }),
    delete: AI('Delete a question and its phrasings (ADMIN)', { parameters: [id()], responses: r({ 200: 'Deleted', 403: 'Not ADMIN', 404: 'Not found' }) }),
  },
  '/api/v1/admin/ai/questions/{id}/phrasings': {
    post: AI('Add a way of asking', {
      parameters: [id()],
      requestBody: json({ text: { type: 'string' }, language: { type: 'string', enum: LANGS2 }, split: { type: 'string', enum: ['TRAIN', 'TEST'] } }, ['text', 'language']),
      responses: r({ 201: '{ phrasing }', 404: 'Question not found' }),
    }),
  },
  '/api/v1/admin/ai/phrasings/{id}': {
    delete: AI('Remove a way of asking', { parameters: [id()], responses: r({ 200: 'Deleted', 404: 'Not found' }) }),
  },
  '/api/v1/admin/ai/documents': {
    get: AI('Trusted documents with their status', { parameters: [q('status', { type: 'string', enum: ['UPLOADED', 'INDEXED', 'FAILED'] })], responses: r({ 200: '{ documents }' }) }),
    post: AI('Upload a PDF or TXT (ADMIN). Max AI_DOCUMENT_MAX_MB (default 25 MB)', {
      requestBody: multipart(
        {
          file: { type: 'string', format: 'binary' },
          title: { type: 'string' },
          source: { type: 'string', example: 'Ministry of Health' },
          sourceUrl: { type: 'string' },
          language: { type: 'string', enum: LANGS2 },
        },
        ['file', 'title', 'source', 'language'],
      ),
      responses: r({ 201: '{ document } (status UPLOADED)', 400: 'INVALID_FILE / invalid field', 413: 'FILE_TOO_LARGE' }),
    }),
  },
  '/api/v1/admin/ai/documents/{id}': {
    delete: AI('Remove a document and its stored file (ADMIN)', { parameters: [id()], responses: r({ 200: 'Deleted', 404: 'Not found' }) }),
  },
  '/api/v1/admin/ai/unanswered': {
    get: AI('Questions the AI could not answer, most asked first (no user, chat or time of day)', {
      parameters: [q('status', { type: 'string', enum: [...REVIEW_STATUSES, 'ALL'] }, 'Default NEW'), ...pageParams],
      responses: r({ 200: '{ items, total, page, limit }' }),
    }),
  },
  '/api/v1/admin/ai/unanswered/{id}': {
    patch: AI('Review an unanswered question', {
      parameters: [id()],
      requestBody: json(
        { status: { type: 'string', enum: REVIEW_STATUSES }, linkedQuestionId: { type: 'string', format: 'uuid', description: 'Required for ADDED_AS_QUESTION and ADDED_AS_PHRASING' }, reviewerNotes: { type: 'string' } },
        ['status'],
      ),
      responses: r({ 200: '{ item }', 400: 'Invalid field', 404: 'Not found' }),
    }),
  },
  '/api/v1/admin/ai/publish': {
    post: AI('Publish: drafts become published, data version + 1, then the AI service reloads (ADMIN)', {
      responses: r({ 200: '{ version, publishedAt, published, reload: { ok, reason? } }: the publish is saved even when reload fails' }),
    }),
  },

  '/api/v1/admin/ai/reload': {
    post: AI('Reload now: ask the AI service to download the published data again, no new version (ADMIN)', {
      responses: r({ 200: '{ version, reload: { ok, reason? } }', 403: 'Not ADMIN' }),
    }),
  },

  // --- AI service routes ---
  '/api/v1/ai-data/export': {
    get: SVC('Published questions with phrasings, and the documents to index', {
      responses: r({ 200: '{ version, publishedAt, questions: [{ code, topic, questionEn, questionRw, answerEn, answerRw, sources, phrasings }], documents }', 401: 'INVALID_SERVICE_KEY', 503: 'SERVICE_KEY_NOT_SET' }),
    }),
  },
  '/api/v1/ai-data/unanswered': {
    post: SVC('Send unanswered questions (batches of up to 500)', {
      requestBody: json(
        {
          items: {
            type: 'array',
            maxItems: 500,
            items: {
              type: 'object',
              required: ['key', 'text', 'language', 'date'],
              properties: { key: { type: 'string' }, text: { type: 'string' }, language: { type: 'string', enum: LANGS2 }, date: { type: 'string', format: 'date', example: '2026-11-23' } },
            },
          },
        },
        ['items'],
      ),
      responses: r({ 200: '{ received, created, updated }', 400: 'Invalid item', 401: 'INVALID_SERVICE_KEY', 413: 'TOO_MANY_ITEMS' }),
    }),
  },
  '/api/v1/ai-data/documents/{id}': {
    patch: SVC('Set a document status after indexing', {
      parameters: [id()],
      requestBody: json({ status: { type: 'string', enum: ['INDEXED', 'FAILED'] } }, ['status']),
      responses: r({ 200: '{ document }', 404: 'Not found' }),
    }),
  },

  // --- Learning Hub admin ---
  '/api/v1/admin/categories': {
    get: HUB('All categories with translations and course / article counts', { responses: r({ 200: '{ categories }' }) }),
    post: HUB('Create a category (slug made from the English name when not sent)', {
      requestBody: json(
        { slug: { type: 'string' }, names: perLanguage('EN and RW required'), descriptions: perLanguage('Optional'), icon: { type: 'string' }, visible: { type: 'boolean' }, order: { type: 'integer' }, ...audienceProps },
        ['names'],
      ),
      responses: r({ 201: '{ category }', 400: 'Invalid field', 409: 'SLUG_IN_USE' }),
    }),
  },
  '/api/v1/admin/categories/order': {
    put: HUB('Reorder categories (order = position in the list)', {
      requestBody: json({ ids: { type: 'array', items: { type: 'string', format: 'uuid' } } }, ['ids']),
      responses: r({ 200: '{ categories }', 400: 'Unknown id' }),
    }),
  },
  '/api/v1/admin/categories/{id}': {
    put: HUB('Edit a category (only the fields sent)', {
      parameters: [id()],
      requestBody: json({ slug: { type: 'string' }, names: perLanguage(''), descriptions: perLanguage(''), icon: { type: 'string' }, visible: { type: 'boolean' }, order: { type: 'integer' }, ...audienceProps }),
      responses: r({ 200: '{ category }', 404: 'Not found' }),
    }),
    delete: HUB('Delete a category (refused while it has courses or articles)', { parameters: [id()], responses: r({ 200: 'Deleted', 409: 'CATEGORY_NOT_EMPTY' }) }),
  },
  '/api/v1/admin/courses': {
    get: HUB('Courses at every stage (ADMIN, HEALTH_REVIEWER, TRANSLATOR)', {
      parameters: [q('category', { type: 'string' }, 'Category id or slug'), q('status', { type: 'string', enum: STATUSES })],
      responses: r({ 200: '{ courses } with lesson count, minutes and languages' }),
    }),
    post: HUB('Create a course (DRAFT)', {
      requestBody: json(
        {
          categoryId: { type: 'string', format: 'uuid' },
          slug: { type: 'string', description: 'Made from translations.EN.title when not sent' },
          translations: { type: 'object', properties: { EN: courseText, RW: courseText, FR: courseText } },
          coverUrl: { type: 'string' },
          ...youtubeProp,
          givesCertificate: { type: 'boolean' },
          order: { type: 'integer' },
          ...audienceProps,
        },
        ['categoryId'],
      ),
      responses: r({ 201: '{ course } (with `video` when it has a YouTube link)', 400: 'Invalid field', 409: 'SLUG_IN_USE' }),
    }),
  },
  '/api/v1/admin/courses/{id}': {
    get: HUB('One course with its lessons (ADMIN, HEALTH_REVIEWER, TRANSLATOR)', { parameters: [id()], responses: r({ 200: '{ course }', 404: 'Not found' }) }),
    put: HUB('Edit a course (same fields as create; only the fields sent). PATCH does the same', {
      parameters: [id()],
      requestBody: json({ categoryId: { type: 'string', format: 'uuid' }, slug: { type: 'string' }, translations: { type: 'object' }, coverUrl: { type: 'string' }, ...youtubeProp, givesCertificate: { type: 'boolean' }, order: { type: 'integer' }, ...audienceProps }),
      responses: r({ 200: '{ course }', 404: 'Not found' }),
    }),
    patch: HUB('Same as PUT (kept from PR 3)', { parameters: [id()], responses: r({ 200: '{ course }' }) }),
  },
  '/api/v1/admin/courses/{id}/lessons/order': {
    put: HUB('Reorder the lessons of a course', {
      parameters: [id()],
      requestBody: json({ ids: { type: 'array', items: { type: 'string', format: 'uuid' }, description: 'Every lesson of the course, once' } }, ['ids']),
      responses: r({ 200: '{ course }', 400: 'Not every lesson listed' }),
    }),
  },
  '/api/v1/admin/lessons/{id}': {
    get: HUB('One lesson with translations, quiz questions and last review (ADMIN, HEALTH_REVIEWER, TRANSLATOR)', { parameters: [id()], responses: r({ 200: '{ lesson }', 404: 'Not found' }) }),
    put: HUB('Save a lesson. A change to a lesson in review, approved or published sends it back to DRAFT; learners keep the published version. PATCH does the same', {
      parameters: [id()],
      requestBody: json({
        type: { type: 'string', enum: LESSON_TYPES },
        order: { type: 'integer' },
        minutes: { type: 'integer' },
        mediaId: { type: 'string', format: 'uuid', nullable: true, description: 'From POST /admin/media' },
        ...youtubeProp,
        title: { type: 'string', description: 'English' },
        body: screens,
        transcript: { type: 'string' },
        subtitlesUrl: { type: 'string' },
        questions: { type: 'array', items: questionItem, description: 'English quiz questions (replace the current ones)' },
      }),
      responses: r({ 200: '{ lesson }', 400: 'Invalid field / MEDIA_CONFLICT (file and YouTube link together)', 404: 'Not found' }),
    }),
    patch: HUB('Same as PUT', { parameters: [id()], responses: r({ 200: '{ lesson }' }) }),
    delete: HUB('Delete a lesson', {
      parameters: [id(), q('confirm', { type: 'boolean' }, 'true deletes it even when learners have progress')],
      responses: r({ 200: 'Deleted', 409: 'HAS_LEARNERS' }),
    }),
  },
  '/api/v1/admin/lessons/{id}/translations/{language}': {
    put: HUB('Lesson text in one language (ADMIN, TRANSLATOR; translators cannot write EN)', {
      parameters: [id(), path('language', { type: 'string', enum: LANGS3 })],
      requestBody: json({ title: { type: 'string' }, body: screens, transcript: { type: 'string' }, subtitlesUrl: { type: 'string' }, questions: { type: 'array', items: questionItem } }, ['title']),
      responses: r({ 200: '{ lesson }', 403: 'Translator writing EN' }),
    }),
  },
  '/api/v1/admin/media': {
    post: HUB('Upload a lesson file: image (10 MB), audio (25 MB) or video (100 MB)', {
      requestBody: multipart({ file: { type: 'string', format: 'binary' } }, ['file']),
      responses: r({ 201: '{ media: { id, url, kind, sizeBytes } }: use id as a lesson mediaId', 400: 'INVALID_FILE', 413: 'FILE_TOO_LARGE' }),
    }),
  },

  // --- Review, publishing, translations, versions, reports ---
  '/api/v1/admin/lessons/{id}/submit': {
    post: REV('Send a lesson to review (ADMIN)', { parameters: [id()], responses: r({ 200: '{ lesson } (IN_REVIEW)', 409: 'INVALID_STATUS', 422: 'NOT_READY with error.details' }) }),
  },
  '/api/v1/admin/reviews': {
    get: REV('Lessons waiting for review, oldest first (HEALTH_REVIEWER, ADMIN)', { responses: r({ 200: '{ lessons } (isEdit = change to a published lesson)' }) }),
  },
  '/api/v1/admin/lessons/{id}/review': {
    post: REV('Approve or send back (HEALTH_REVIEWER only)', {
      parameters: [id()],
      requestBody: json({ decision: { type: 'string', enum: ['APPROVED', 'CHANGES_REQUESTED'] }, comment: { type: 'string', description: 'Required to send back' } }, ['decision']),
      responses: r({ 200: '{ lesson }', 400: 'Comment missing', 403: 'Not a health reviewer', 409: 'Not IN_REVIEW' }),
    }),
  },
  '/api/v1/admin/lessons/{id}/publish': {
    post: REV('Publish an APPROVED lesson (ADMIN): numbered snapshot for learners', { parameters: [id()], responses: r({ 200: '{ lesson, version, coursePublished }', 409: 'Not APPROVED' }) }),
  },
  '/api/v1/admin/translations': {
    get: REV('Lessons whose RW or FR text is missing or older than the English text (TRANSLATOR, ADMIN)', { responses: r({ 200: '{ lessons: [{ id, title, needs: { RW: MISSING | OUTDATED, FR } }] }' }) }),
  },
  '/api/v1/admin/lessons/{id}/versions': {
    get: REV('Version history (ADMIN)', { parameters: [id()], responses: r({ 200: '{ versions: [{ version, createdAt, editedBy, live }] }' }) }),
  },
  '/api/v1/admin/lessons/{id}/versions/{version}/restore': {
    post: REV('Copy a version back as a new DRAFT (ADMIN; needs review again)', { parameters: [id(), path('version', { type: 'integer' })], responses: r({ 200: '{ lesson }', 404: 'Version not found' }) }),
  },
  '/api/v1/admin/reports': {
    get: REV('Learning report: reach, completions, certificates, where learners stop (ADMIN). Counts under 5 show "<5", rates hidden', {
      parameters: filters,
      responses: r({ 200: '{ filters, totals, courses: [{ reach, completions, certificates, completionRate, dropOff }] }', 400: 'Invalid filter' }),
    }),
  },
  '/api/v1/admin/reports/export': {
    get: REV('The same report as an .xlsx file (ADMIN)', {
      parameters: filters,
      responses: { 200: { description: 'Excel file', content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } } } } },
    }),
  },

  // --- Learner API ---
  '/api/v1/learn/courses': {
    get: LEARN('Published courses the user may see (gender and age), with progress when logged in', { security: [], responses: r({ 200: '{ courses }' }) }),
  },
  '/api/v1/learn/courses/{slug}': {
    get: LEARN('One course with its published lessons and video', { security: [], parameters: [path('slug')], responses: r({ 200: '{ course }', 404: 'Not found, not published or not for this user' }) }),
  },
  '/api/v1/learn/courses/{slug}/start': {
    post: LEARN('Start a course (safe to repeat)', { parameters: [path('slug')], responses: r({ 200: '{ enrollment }', 401: 'Login required', 404: 'Not found' }) }),
  },
  '/api/v1/learn/lessons/{id}': {
    get: LEARN('Open a lesson (always its published version)', { security: [], parameters: [id()], responses: r({ 200: '{ lesson }', 404: 'Not found' }) }),
  },
  '/api/v1/learn/lessons/{id}/done': {
    post: LEARN('Mark a lesson finished; the last one completes the course and issues the certificate', {
      parameters: [id()],
      responses: r({ 200: '{ progress, course: { lessonsDone, lessonsCount, completedAt }, certificate }', 401: 'Login required', 404: 'Not found' }),
    }),
  },
  '/api/v1/learn/certificates': {
    get: LEARN("The user's certificates", { responses: r({ 200: '{ certificates }', 401: 'Login required' }) }),
  },

  // --- Community groups ---
  '/api/v1/community/spaces/mine': {
    get: COM('Groups I joined', { responses: r({ 200: '{ spaces }' }) }),
  },
  '/api/v1/community/spaces/{spaceId}/join': {
    post: COM('Join a group (safe to repeat)', { parameters: [id('spaceId')], responses: r({ 200: '{ membership }', 403: 'AGE_RESTRICTED: not for this user', 404: 'Not found' }) }),
    delete: COM('Leave a group', { parameters: [id('spaceId')], responses: r({ 200: 'Left', 404: 'Not found' }) }),
  },

  // --- Saved chats ---
  '/api/v1/ai/sessions': {
    get: CHAT('My saved chats, newest first, with a short title from the first message', { parameters: pageParams, responses: r({ 200: '{ sessions, total, page, limit }', 401: 'Login required' }) }),
  },
  '/api/v1/ai/sessions/{id}/messages': {
    get: CHAT('Messages of one of my chats', { parameters: [id()], responses: r({ 200: '{ session, messages }', 404: 'Not found (or not mine)' }) }),
  },
  '/api/v1/ai/sessions/{id}': {
    delete: CHAT('Delete one of my chats', { parameters: [id()], responses: r({ 200: 'Deleted', 404: 'Not found (or not mine)' }) }),
  },
};

/** Updates to routes documented elsewhere (new fields). */
export const aiHubPathUpdates = {
  '/api/v1/community/spaces': {
    get: COM('Spaces the user may see, with isMember and memberCount', { responses: r({ 200: '{ spaces }' }) }),
  },
};
