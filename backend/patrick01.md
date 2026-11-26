# Backend plan: AI data management, Learning Hub API, YouTube videos and user-side gaps

Based only on: the *AI data management: backend spec* (21 Nov 2026) and the current backend code
(`backend/`, branch `feat/admin-content-management` with PR 1–3, or `main` once they are merged).

## Scope rules

- **Backend only.** All work is in `backend/`. Nothing in other folders is used or changed.
- **The AI model is already deployed.** The backend reaches it with the existing `.env` settings `AI_SERVICE_URL` and
  `AI_SERVICE_KEY` (the `X-API-Key` header, as `src/lib/ai/transcribe.js` does today) and `AI_TIMEOUT_MS`.
  The backend never assumes the AI service is up: every call has a timeout and a clear fallback.
- **The AI service's own work is not in this plan.** What the deployed AI service must do (download the export, offer
  `/admin/reload`, send unanswered questions) is written as a contract in section 4.5, taken from the spec.
- **Shapes follow the existing backend style**: data wrapped in a named field (`{ courses: [...] }`), errors as
  `{ error: { code, message, requestId } }`, database enums as they are in `schema.prisma` (`DRAFT`, `VIDEO`, `AGE_15_19`…).

---

## 0. Already done (PR 1–3, not repeated here)

The spec's "Smaller gaps in other admin sections" are already built:

| Spec item | Status |
| --- | --- |
| `PATCH /admin/learning/categories/:id`, `DELETE /admin/learning/categories/:id` | Done (PR 3) |
| `PATCH /admin/myths/:id` | Done (PR 1) |
| `DELETE /admin/facilities/:id` | Done (PR 3) |
| `POST /admin/community/spaces` | Done (PR 3) |
| Security: `POST /community/spaces` only for ADMIN / MODERATOR | Done (PR 3) |

PR 3 also added course and lesson routes with `PATCH` (`/admin/courses`, `/admin/lessons`). The spec uses `PUT` and more
routes; section 5 adds them and keeps the PATCH routes as aliases.

---

## 1. What we build

1. **AI data in the backend database** (spec): approved questions and their phrasings, trusted documents, unanswered
   questions and a data version. Admins manage them under `/admin/ai/...`; the deployed AI service reads and writes them
   under `/api/v1/ai-data/...` with the shared key.
2. **Learning Hub admin API** (spec): categories, courses, lessons, translations, media upload, health review,
   publishing, versions, translation queue, reports and export.
3. **Learning Hub learner API** (spec, "Still needed on the user side"): published courses, enrol, mark lessons done, certificates.
4. **YouTube videos (new, optional)**: an admin can paste a YouTube link on a **course** (intro video), a **video lesson**
   and a **learning article**. The link is checked, stored, and returned ready to play, so the user sees it as a video.
5. **User-side gaps** (spec): join / leave community groups, "my groups", and the user's saved AI chats.

---

## 2. Conventions

- **Roles per route** (spec: "the server should check the same roles on each route"). Today every `/admin` route requires
  ADMIN (`adminRouter.use(authRequired, requireRole('ADMIN'))`). HEALTH_REVIEWER and TRANSLATOR need some routes, so add a
  `staffRouter` mounted on `/admin` **before** the ADMIN-only router. Each staff route declares its roles with `requireRole(...)`,
  and anything it does not match falls through to the ADMIN-only router, so nothing existing loosens.
- **Translations** are returned the way the backend stores them: a `translations` list with one entry per language
  (`EN`, `RW`, `FR`), as `CategoryTranslation`, `CourseTranslation` and `LessonTranslation` already do.
- **Gender and age targeting** from PR 1 applies to every learner endpoint (a course follows its own tags and its category's).
- **Audit log** (PR 1) records every admin change. Question text sent to `/ai-data/unanswered` is never logged.

---

## 3. Data model (one additive SQL file, Day 1)

File: `prisma/sql/<date>_ai_data_learning_youtube.sql`, made offline with `prisma migrate diff` and reviewed.
Applied to the test database first, then to the shared database only with approval, with a preview first (as last time).

### 3.1 AI data (as in the spec)

| Model | Fields |
| --- | --- |
| `AiQuestion` | `id`, `code` (unique, e.g. `FP012`), `topic`, `questionEn`, `questionRw?`, `answerEn` (Text), `answerRw?` (Text), `sources String[]`, `status AiContentStatus`, `updatedById?`, `createdAt`, `updatedAt` |
| `AiPhrasing` | `id`, `questionId` (→ AiQuestion, deleted with it), `text`, `language` (EN / RW), `split AiSplit`, `createdAt` |
| `AiDocument` | `id`, `title`, `source`, `sourceUrl?`, `language`, `fileUrl`, `status AiDocumentStatus`, `uploadedById?`, `createdAt`, `updatedAt` |
| `AiUnanswered` | `id`, `key` (unique), `text`, `language`, `timesAsked` (default 1), `firstAsked`, `lastAsked`, `status AiReviewStatus`, `linkedQuestionId?` (→ AiQuestion, set null), `reviewerNotes?`, `reviewedById?` |
| `AiDataVersion` | one row: `version Int` |

Enums: `AiContentStatus` (DRAFT, PUBLISHED), `AiSplit` (TRAIN, TEST), `AiDocumentStatus` (UPLOADED, INDEXED, FAILED),
`AiReviewStatus` (NEW, ADDED_AS_QUESTION, ADDED_AS_PHRASING, ALREADY_ANSWERED, IGNORED).

Small backend additions (needed to implement the spec cleanly):

| Addition | Why |
| --- | --- |
| `AiDocument.filePublicId`, `AiDocument.sizeBytes` | To delete the stored file with the document, and show its size |
| `AiDataVersion`: `id Int @id @default(1)`, `publishedAt`, `publishedById?` | One fixed row; who published last and when |
| `AiQuestion.publishedSnapshot Json?` | Only if the team picks the "draft with snapshot" edit rule (4.3, decision 1) |

`AiUnanswered` has **no** user id, chat id, session id or time of day (spec privacy rule).

### 3.2 Learning Hub

The tables already exist (`Course`, `Lesson`, `LessonTranslation`, `QuizQuestion`, `LessonReview`, `ContentVersion`,
`Enrollment`, `LessonProgress`, `Certificate`). One addition:

| Addition | Why |
| --- | --- |
| `MediaAsset` (`id`, `url`, `publicId`, `kind` image / audio / video, `sizeBytes`, `uploadedById?`, `createdAt`) | `POST /admin/media` uploads a file before it is used in a lesson; this keeps track of it so unused files can be deleted from Cloudinary |

### 3.3 YouTube videos (new)

The same two optional fields on `Course`, `Lesson` and `Article`:

```prisma
youtubeUrl String? // the link, cleaned to https://www.youtube.com/watch?v=<id>
youtubeId  String? // the 11-character video id, used to build the player link
```

### 3.4 Community groups (spec: "needs a membership table")

```prisma
model CommunityMembership {
  id       String   @id @default(uuid()) @db.Uuid
  userId   String   @db.Uuid   // → User, deleted with the user
  spaceId  String   @db.Uuid   // → CommunitySpace, deleted with the space
  joinedAt DateTime @default(now())
  @@unique([userId, spaceId])
  @@index([spaceId])
}
```

---

## 4. AI data management

### 4.1 Admin routes (`/api/v1/admin/ai/...`)

ADMIN can do everything; HEALTH_REVIEWER can edit questions and review unanswered ones, but not delete or publish (spec).

| Method | Path | What it does | Roles |
| --- | --- | --- | --- |
| GET | `/ai/status` | The AI service's `/health` (chat, voice, documents, loaded data version) plus the backend's data version | ADMIN, HEALTH_REVIEWER |
| GET | `/ai/questions?q=&topic=&status=` | List and search questions, with phrasings count (plus optional `page`, `limit`) | ADMIN, HEALTH_REVIEWER |
| POST | `/ai/questions` | Add a question (status DRAFT) | ADMIN, HEALTH_REVIEWER |
| PATCH | `/ai/questions/:id` | Edit question, answer or topic | ADMIN, HEALTH_REVIEWER |
| DELETE | `/ai/questions/:id` | Delete a question and its phrasings | ADMIN |
| POST | `/ai/questions/:id/phrasings` | Add a way of asking `{ text, language, split }` | ADMIN, HEALTH_REVIEWER |
| DELETE | `/ai/phrasings/:id` | Remove a way of asking | ADMIN, HEALTH_REVIEWER |
| GET | `/ai/documents` | List documents with status | ADMIN, HEALTH_REVIEWER |
| POST | `/ai/documents` | Upload a PDF or TXT (multipart: `file`, `title`, `source`, `sourceUrl`, `language`), max 25 MB | ADMIN |
| DELETE | `/ai/documents/:id` | Remove a document (and its stored file) | ADMIN |
| GET | `/ai/unanswered?status=NEW` | Unanswered questions, most asked first | ADMIN, HEALTH_REVIEWER |
| PATCH | `/ai/unanswered/:id` | Review: `{ status, linkedQuestionId, reviewerNotes }` | ADMIN, HEALTH_REVIEWER |
| POST | `/ai/publish` | DRAFT → PUBLISHED, data version + 1, then call the AI service's `/admin/reload` | ADMIN |
| POST | `/ai/reload` | *Added:* Reload now: ask the AI service to download the published data again (no new version) | ADMIN |

### 4.2 Routes for the AI service (`/api/v1/ai-data/...`)

New middleware `requireServiceKey`: `X-API-Key` must equal `AI_SERVICE_KEY` (compared with `crypto.timingSafeEqual`).
Never a user login. If `AI_SERVICE_KEY` is not set, these routes answer `503` and do nothing.

| Method | Path | Body / answer |
| --- | --- | --- |
| GET | `/ai-data/export` | `{ version, questions: [{ code, topic, questionEn, questionRw, answerEn, answerRw, sources, phrasings: [{ text, language, split }] }], documents: [{ id, title, source, language, fileUrl, updatedAt }] }`, PUBLISHED only |
| POST | `/ai-data/unanswered` | `{ items: [{ key, text, language, date }] }` (batches every 2 minutes). New key → new row; known key → `timesAsked + 1`, `lastAsked = date`. Answers `{ received, created, updated }`. At most 500 items per call |
| PATCH | `/ai-data/documents/:id` | `{ status }` (INDEXED or FAILED) after indexing |

Calls from the backend to the deployed AI service go through a new helper `src/lib/ai/aiService.js`, built like `transcribe.js`:

| Call | Used by | If the AI service does not answer |
| --- | --- | --- |
| `GET {AI_SERVICE_URL}/health` | `GET /admin/ai/status` | `{ ai: { reachable: false } }` plus the backend version, no error |
| `POST {AI_SERVICE_URL}/admin/reload` | `POST /admin/ai/publish` | The publish is still saved; the answer says `reload: { ok: false, reason }`. The AI service gets the new data when it next starts (it downloads the export on start, per the spec) |

### 4.3 Rules

- **Publish**: in one transaction, every DRAFT question becomes PUBLISHED and the data version goes up by 1; then reload is called.
- **Editing a published question** (decision 1): either (a) it goes back to DRAFT and the export keeps its last published
  text (`publishedSnapshot`) until the next Publish, so the AI never loses an answer and a reviewer's edit never reaches users
  before an admin publishes (recommended for health content); or (b) it stays PUBLISHED and the edit goes live at the next reload.
- **Unanswered**: `key` trimmed and cut to 500 characters; `date` must be a day (`YYYY-MM-DD`), stored at midnight UTC, so no time
  of day is kept. The text is never logged.
- **Review**: `ADDED_AS_QUESTION` and `ADDED_AS_PHRASING` need a `linkedQuestionId`; the reviewer is saved in `reviewedById`.
- **Documents**: only PDF (`application/pdf`) and TXT (`text/plain`), at most 25 MB, stored on Cloudinary (already configured
  with `CLOUDINARY_URL`) as public `raw` files the AI service can download. New documents start as UPLOADED; the AI service
  sets INDEXED or FAILED. Public sources only (Ministry of Health, RBC, WHO, UNFPA…): `source` is required.
- **Cleanup**: unanswered rows not asked again for 90 days are deleted by a daily job. It runs when the server starts and then
  every 24 hours (`AI_UNANSWERED_RETENTION_DAYS`, default 90).

### 4.4 Privacy (from the spec, enforced by the backend)

- No user link: `AiUnanswered` has no user, chat or session id and no time of day; nothing joins it to `AIChatSession`.
- No logging of question text: the request logger does not log bodies today; also add `req.body.items` to the logger's
  redact list as a safety net.
- Old rows go after 90 days (daily job).
- Admins see questions and totals only, never a person or a conversation.
- (Cleaning personal details and never storing crisis messages is done by the AI service before sending; see 4.5.)

### 4.5 What the deployed AI service must provide (contract from the spec, not our work)

1. Download `GET /api/v1/ai-data/export` when it starts and when reload is called (it keeps its own fallback if the backend cannot be reached).
2. Offer `POST /admin/reload` (with `X-API-Key`), and report the loaded data version in `/health`.
3. Send unanswered questions to `POST /api/v1/ai-data/unanswered` every 2 minutes, already cleaned of personal details and
   without crisis messages, and set document status with `PATCH /api/v1/ai-data/documents/:id`.

Until these exist on the deployed service, the backend side works but no data flows; `/admin/ai/status` shows it.

**When the AI service is down (added).** Chat answers `503 AI_UNAVAILABLE`, `/admin/ai/status` shows `reachable: false`,
and Publish is still saved. Every `AI_SYNC_INTERVAL_MIN` minutes (default 10) the backend reads the AI service's `/health`;
once it is back and reports an older `dataVersion`, the backend calls `/admin/reload`. Admins can also press Reload now
(`POST /admin/ai/reload`). Tested with a stub that answers like the stopped host (HTML 404) and then with an old version.

---

## 5. Learning Hub admin API (from the spec)

### 5.1 Categories

| Method | Endpoint | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/admin/categories` | ADMIN | `{ categories }` with translations and course counts |
| POST | `/admin/categories` | ADMIN | `{ slug?, names: { EN, RW, FR? }, descriptions?, icon?, visible?, ageGroups?, genders? }`; slug made from the English name when not sent |
| PUT | `/admin/categories/:id` | ADMIN | Saves the same fields |
| DELETE | `/admin/categories/:id` | ADMIN | Refused while it has courses or articles (same rule as PR 3) |
| PUT | `/admin/categories/order` | ADMIN | `{ ids }`: order = position in the list; every id must exist |

Same `Category` table as `/admin/learning/categories` (PR 3); both keep working.

### 5.2 Courses

| Method | Endpoint | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/admin/courses?category=` | ADMIN, HEALTH_REVIEWER, TRANSLATOR | Courses at every stage, with lesson count, minutes and filled languages |
| POST | `/admin/courses` | ADMIN | `{ categoryId, slug?, translations: { EN: { title, description, whatYouLearn }, RW…, FR… }, coverUrl?, youtubeUrl?, ageGroups, genders?, givesCertificate, order? }` |
| GET | `/admin/courses/:id` | ADMIN, HEALTH_REVIEWER, TRANSLATOR | One course with its lessons |
| PUT | `/admin/courses/:id` | ADMIN | Saves the same fields |
| POST | `/admin/courses/:id/lessons` | ADMIN | `{ type }` adds a lesson at the end |
| PUT | `/admin/courses/:id/lessons/order` | ADMIN | `{ ids }` |

Course status rule (from the backend's `Course.status`): a course becomes PUBLISHED when at least one of its lessons is
published and it has EN and RW titles with 3–5 "what you'll learn" points. PR 3's `PATCH` routes stay as aliases.

### 5.3 Lessons, translations, media

| Method | Endpoint | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/admin/lessons/:id` | ADMIN, HEALTH_REVIEWER, TRANSLATOR | Lesson with translations, quiz questions, last review |
| PUT | `/admin/lessons/:id` | ADMIN | Saves type, minutes, media or YouTube link, English text and quiz questions. **Any change to a lesson that is in review, approved or published sends it back to DRAFT**; learners keep the published version (`publishedVersion`) |
| DELETE | `/admin/lessons/:id` | ADMIN | Refused with `409 HAS_LEARNERS` when learners have progress on it, unless `?confirm=true` |
| PUT | `/admin/lessons/:id/translations/:lang` | ADMIN, TRANSLATOR | Kinyarwanda or French version: `{ title, body, transcript, subtitlesUrl, questions }` (a translator cannot write English) |
| POST | `/admin/media` | ADMIN | Multipart `file`: image (10 MB), audio (25 MB) or video (100 MB) → `{ media: { id, url, kind, sizeBytes } }`, saved in `MediaAsset` |

### 5.4 Review, publishing, translations, versions

| Method | Endpoint | Roles | Notes |
| --- | --- | --- | --- |
| POST | `/admin/lessons/:id/submit` | ADMIN | DRAFT / CHANGES_REQUESTED → IN_REVIEW, only when complete (EN and RW title and content for its type, a quiz has ≥ 1 question); else `422 NOT_READY` with the list in `error.details` |
| GET | `/admin/reviews` | HEALTH_REVIEWER, ADMIN | Lessons IN_REVIEW, oldest first, marked when it is an edit of a published lesson |
| POST | `/admin/lessons/:id/review` | HEALTH_REVIEWER | `{ decision: APPROVED \| CHANGES_REQUESTED, comment }`; comment required to send back; saved in `LessonReview` |
| POST | `/admin/lessons/:id/publish` | ADMIN | Only APPROVED: saves a numbered `ContentVersion` snapshot and sets `publishedVersion` |
| GET | `/admin/translations` | TRANSLATOR, ADMIN | Lessons whose RW or FR text is missing or older than the English text |
| GET | `/admin/lessons/:id/versions` | ADMIN | Version history (who, when) |
| POST | `/admin/lessons/:id/versions/:version/restore` | ADMIN | Copies a snapshot back as a new DRAFT (needs review again) |

### 5.5 Reports

| Method | Endpoint | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/admin/reports?…filters` | ADMIN | Reach (learners who started), completions, certificates, and where learners stop (lesson position) |
| GET | `/admin/reports/export?…filters` | ADMIN | Same report as an `.xlsx` file (new dependency `exceljs`) |

**Answer to the spec's open question (filters)**, using only data the backend has: `category`, `course`, `from` / `to`
(dates of `Enrollment.startedAt`), `ageGroup` and `gender` and `district` (from `User`). Learner accounts only (no staff).
Groups of fewer than 5 learners show "<5" with their rates hidden, so no one can be singled out.

---

## 6. YouTube videos (new, optional)

### Where

| Place | Field | Shown to the user as |
| --- | --- | --- |
| Course | `youtubeUrl` (intro video) | A video on the course page |
| Lesson of type `VIDEO` | `youtubeUrl`, **instead of** an uploaded file | The lesson's video |
| Learning article (`Article`) | `youtubeUrl` | A video inside the article |

Set through the admin routes that already save these items: `POST/PUT /admin/courses`, `PUT /admin/lessons/:id`,
`POST/PATCH /admin/learning/articles` (PR 3).

### Accepted links

`https://www.youtube.com/watch?v=ID`, `https://youtu.be/ID`, `https://www.youtube.com/shorts/ID`,
`https://www.youtube.com/embed/ID`, `https://m.youtube.com/watch?v=ID` (with or without `www`; extra parameters ignored).
Anything else, such as another site, a playlist without a video, or an id that is not 11 characters (`[A-Za-z0-9_-]{11}`), is
refused with `400 INVALID_YOUTUBE_URL`. `null` or `""` removes the video.

### Stored

`youtubeId` and the cleaned `youtubeUrl`. One helper, `src/lib/youtube.js`, parses and cleans links, so every place behaves the same.

**Optional check that the video exists**: on save, call YouTube's public oEmbed address
(`https://www.youtube.com/oembed?url=<url>&format=json`, no API key, 5-second timeout). A private or deleted video is
refused (`400 YOUTUBE_VIDEO_UNAVAILABLE`). If YouTube cannot be reached, the link is saved anyway. Off with `YOUTUBE_VERIFY=false`.

### Returned to users (same object everywhere: course, lesson, article)

```json
"video": {
  "provider": "youtube",
  "videoId": "<11-character id>",
  "watchUrl": "https://www.youtube.com/watch?v=<id>",
  "embedUrl": "https://www.youtube-nocookie.com/embed/<id>?rel=0",
  "thumbnailUrl": "https://i.ytimg.com/vi/<id>/hqdefault.jpg"
}
```

`video` is left out when there is no link. `embedUrl` is what the app puts in its video player (an iframe); the
`youtube-nocookie.com` address sets no tracking cookies before the user presses play.

### Rules

- A `VIDEO` lesson has **either** an uploaded file **or** a YouTube link, not both (`400` if both are sent). The transcript is
  still required before review (for low data and accessibility).
- An article with a YouTube link is not low-data (`isLowData` is set to `false`).
- Recommendation for whoever builds the screens: show the thumbnail first, load the player only when tapped, never autoplay.

---

## 7. Learner API (from the spec)

| Method | Endpoint | Answer |
| --- | --- | --- |
| GET | `/learn/courses` | `{ courses }`: published courses the user may see (gender and age), with their progress |
| GET | `/learn/courses/:slug` | `{ course }` with its published lessons and `video`; `404` when hidden from the user or not published |
| POST | `/learn/courses/:slug/start` | Enrol (`Enrollment`, safe to repeat) |
| POST | `/learn/lessons/:id/done` | Mark a lesson finished (`LessonProgress`); when every lesson is done the course is completed and, if it gives one, a `Certificate` is issued |
| GET | `/learn/certificates` | `{ certificates }` of the user |
| GET | `/learn/lessons/:id` | **Also needed** (not listed in the spec): opening a lesson. Served from its published `ContentVersion` snapshot, never from a draft |

Later, when needed (the tables already exist): quiz attempts (`QuizAttempt`) and the 7-day follow-up (`FollowUp`).

---

## 8. User-side gaps (from the spec)

| Area | Method | Endpoint | Notes |
| --- | --- | --- | --- |
| Groups | POST | `/community/spaces/:id/join` | Join (safe to repeat); `403 AGE_RESTRICTED` if the group is not for the user |
| Groups | DELETE | `/community/spaces/:id/join` | Leave |
| Groups | GET | `/community/spaces/mine` | Groups the user joined |
| Groups | GET | `/community/spaces` | Adds an `isMember` flag to each group |
| Chats | GET | `/ai/sessions` | The user's saved chats (`AIChatSession`): id, language, dates, short title from the first message |
| Chats | GET | `/ai/sessions/:id/messages` | Messages of one chat (`AIChatMessage`); `404` when it is not the user's |
| Chats | DELETE | `/ai/sessions/:id` | *Optional, recommended*: let a user delete a chat |

---

## 9. Environment variables (`.env`, never committed)

| Variable | Status | Used for |
| --- | --- | --- |
| `AI_SERVICE_URL` | exists | Deployed AI service: `/health`, `/admin/reload` |
| `AI_SERVICE_KEY` | exists | `X-API-Key` both ways (backend → AI service, and AI service → `/api/v1/ai-data`) |
| `AI_TIMEOUT_MS` | exists | Timeout of every call to the AI service |
| `CLOUDINARY_URL` | exists | AI documents, lesson media, course covers |
| `AI_UNANSWERED_RETENTION_DAYS` | new, optional | Default 90 |
| `AI_DOCUMENT_MAX_MB` | new, optional | Default 25 |
| `YOUTUBE_VERIFY` | new, optional | Default `true` |
| `AI_SYNC_INTERVAL_MIN` | new, optional | Default `10`. Minutes between checks that the AI service has the latest data (0 = off) |

Add the new ones to `.env.example` and the README; set them on Render when deploying.

---

## 10. Roadmap: Day 1 to Day 7

Every day: Swagger entries for the new routes, tests run only with `npm test` (the test database), lint with no new
errors, and the app starts at every commit. Calls to the AI service are tested against a small local stub server, never
the deployed service.

### Day 1: Database and shared helpers

- [x] Decide the open points of section 11 (at least 1 and 2). *Done: 1 = draft with snapshot (the recommended rule);
      2 = 25 MB default from the spec, changeable with `AI_DOCUMENT_MAX_MB` (set it to 10 on Cloudinary's free plan).*
- [x] Schema: the AI models and enums (3.1), `MediaAsset`, YouTube fields, `CommunityMembership`. SQL file made offline and reviewed.
      *(`prisma/sql/20261124_ai_data_learning_youtube.sql`: additive only.)*
- [x] Apply to the test database. *(Applied; `prisma migrate diff` against the test database is empty.)*
- [x] After approval, apply to the shared database (preview first, no data loss). *Done 24 Nov 2026: the preview showed only new tables and columns (no drops), the shared database now matches the schema, and row counts are unchanged.*
- [x] Helpers: `src/lib/youtube.js`, `src/middleware/serviceKey.js` (`requireServiceKey`), the `staffRouter` with per-route roles,
      `src/lib/ai/aiService.js` (`getHealth`, `reload`, with timeout and fallback). *(Plus `src/lib/route.js`: `handle`, `allow`.)*
- [x] Unit tests (no database): every accepted and refused YouTube link; the service-key check. *(`tests/youtube-servicekey.test.js`, 6/6 pass.)*

**Done when:** the schema is on the test database and the unit tests pass.

### Day 2: AI data, admin side

- [x] `src/services/aiData.service.js`: questions (list, search, create, edit, delete), phrasings, unanswered review. *(Done.)*
- [x] Routes `src/routes/admin/aiData.js` with the roles of 4.1; `GET /admin/ai/status`. *(Mounted in the staff router.)*
- [x] Tests: CRUD, roles (a health reviewer gets `403` on delete and publish), review rules. *(`tests/ai-data.test.js`.)*

**Done when:** an admin and a health reviewer can manage questions and review unanswered ones in Swagger.

### Day 3: AI data, documents, publish and the AI service routes

- [x] `GET/POST/DELETE /admin/ai/documents` (PDF/TXT, size limit, Cloudinary raw, file deleted with the row). *(Upload: `singleFile` in `src/middleware/upload.js`.)*
- [x] `POST /admin/ai/publish` (transaction, version + 1, reload; publish saved even when reload fails).
- [x] `/api/v1/ai-data/export`, `POST /ai-data/unanswered` (batch upsert), `PATCH /ai-data/documents/:id`, behind `requireServiceKey`. *(`src/routes/aiData.js`; this route accepts bodies up to 2 MB.)*
- [x] Daily cleanup job; `req.body.items` in the logger redact list. *(`src/lib/jobs.js`, started in `server.js`.)*
- [x] *Added:* AI service down / back: automatic sync check every 10 minutes and `POST /admin/ai/reload`. *(`syncAiService` in `aiData.service.js`; 2 more tests, `tests/ai-data.test.js` 9/9 pass.)*
- [x] Tests: wrong or missing key → `401`; repeated key adds to `timesAsked`; export has PUBLISHED only; the reload stub is called. *(7/7 pass on the test database.)*

**Done when:** with a stub AI service, Publish raises the version and calls reload, and the export and unanswered routes work with the key only.

### Day 4: Learning Hub admin, content

- [x] `/admin/categories` (GET, POST, PUT, DELETE, PUT order). *(`src/services/categories.service.js`.)*
- [x] `/admin/courses` (GET, POST, GET one, PUT, add lesson, lesson order); PR 3 PATCH routes kept as aliases. *(GET routes are open to staff roles in `src/routes/admin/learningStaff.js`.)*
- [x] `/admin/lessons/:id` (GET, PUT, DELETE), `PUT /admin/lessons/:id/translations/:lang`, `POST /admin/media`. *(PATCH `/admin/lessons/:id` does the same as PUT; `status` can no longer be set by hand.)*
- [x] YouTube on courses, video lessons and learning articles (save, check, `video` in answers).
- [x] Tests: roles (translator cannot write English), YouTube accepted and refused links, lesson ordering. *(`tests/learning-hub-admin.test.js`, 6/6 pass.)*

**Done when:** in Swagger an admin builds a category → course (with a YouTube intro) → article, video (YouTube) and quiz lessons in EN and RW.

### Day 5: Learning Hub admin, review, publishing and reports

- [x] Submit (completeness checks), review queue and review, publish (snapshot), versions and restore, translation queue. *(`src/services/lessonReview.service.js`.)*
- [x] An edit after publishing goes back to DRAFT while learners keep the published version.
- [x] Reports and `.xlsx` export with the filters of 5.5 and the "<5" rule (`exceljs`). *(`src/services/learningReports.service.js`, `exceljs` 4.4.0.)*
- [x] Tests: DRAFT → IN_REVIEW → APPROVED → PUBLISHED, a send-back with comment, restore, report totals on a small fixture. *(`tests/learning-hub-review.test.js`, 4/4 pass.)*

**Done when:** a lesson goes through review and publishing in Swagger, and the report and export show correct totals.

### Day 6: Learner API

- [x] `/learn/courses`, `/learn/courses/:slug`, start, `/learn/lessons/:id`, done, `/learn/certificates`, with gender and age targeting. *(`src/services/learn.service.js`, `src/routes/learn.js`.)*
- [x] Course completion and certificate (unique code) when every lesson is done. *(Code format `INT-XXXXXXXX-XXXX`.)*
- [x] Tests: a hidden course is `404` for the wrong gender or age; start → done → certificate. *(`tests/learn.test.js`, 3/3 pass.)*

**Done when:** a learner can enrol, finish every lesson and get a certificate through the API.

### Day 7: User-side gaps, docs, hand-over

- [x] Group membership (join, leave, mine, `isMember`) and chats (`/ai/sessions`, messages, optional delete). *(`tests/user-side.test.js`, 2/2 pass.)*
- [x] Swagger for every new route; README sections (AI data, Learning Hub, YouTube, environment variables). *(`src/swaggerAiHub.js`; every new route has an entry. README and `.env.example` updated.)*
- [x] Full `npm test` on the test database; lint; every commit starts. *(70/76 pass; the only 6 failures are the old AI tests `intyoza-context` and `intyoza-provider`, which already fail on `main`. Lint: no new errors. The app starts at every commit.)*
- [x] Hand-over note for the AI service owner (sections 4.2 and 4.5 with an export example). *(`docs/ai-data-handover.md`.)*
- [x] Commits in my name, branches, pull requests. *(Two stacked branches, 10 commits each, in my name, pushed: `feat/ai-data-management` (PR 4, base `feat/admin-content-management`) and `feat/learning-hub-api` (PR 5, base `feat/ai-data-management`). They replace the earlier single branch `feat/ai-data-learning-hub`.)*

**Done when:** every route in this plan works in Swagger, all tests pass on the test database, and the PRs are open.

---

## 11. Risks and open questions

1. **Editing a published AI answer**: draft with snapshot (recommended) or edit in place (4.3). Decide before Day 2.
2. **Document size vs storage plan**: the spec allows 25 MB, but Cloudinary's free plan limits raw files to about 10 MB.
   Check the plan; otherwise set `AI_DOCUMENT_MAX_MB=10` or choose other storage.
3. **The deployed AI service must add the parts in 4.5.** Until then the backend works but no data flows.
4. **Two category routes on one table** (`/admin/categories` and `/admin/learning/categories`). Fine; deleting is refused
   while courses or articles use the category.
5. **YouTube and low data**: videos stream from YouTube and use data, and some networks block YouTube. The transcript stays
   required and uploading a file stays possible.
6. **Daily job on Render's free plan**: the instance sleeps, so cleanup runs on start and every 24 hours while awake.
