# Learning Hub (courses): backend plan, Day 1 to Day 5

Owner: Patrick (backend) · Source: *Intyoza Learning Hub Plan* (Nov 11, 2026)
Scope: backend only (Express + Prisma + Neon Postgres + Cloudinary). This file is a plan; no code was changed to write it.

---

## 1. What we are building

Today the Learning Hub is a flat list: `Category` → `Article`, with one language per article and `ArticleProgress` per learner. The plan turns it into **courses**:

```text
Category  →  Course  →  Lessons (article · audio · video · myth_fact · quiz)
```

- A learner must be signed in, picks a category, opens a course page, presses **Start**, and moves through ordered lessons. Progress, time spent and quiz answers are saved to their account.
- Staff write content in RW / EN / FR. Nothing reaches learners until a **health reviewer** approves it. Every published version is kept.
- Reports show reach, completion, drop-off, knowledge gain (before vs after quiz), action taken (7-day follow-up) and certificates, as **totals only**, with an Excel export.

### Where we start from (current code)

| Area | Today | Gap |
|---|---|---|
| Roles | `Role { USER, MODERATOR, ADMIN }` + `requireRole()` middleware | Need `HEALTH_REVIEWER`, `TRANSLATOR` (`USER` stays as the learner role) |
| Languages | `Language { EN, RW }` | Add `FR` (optional per lesson) |
| Profile | `ageBand`, `gender`, `district`, `language` via `PATCH /auth/profile` | Already there; drives "For you" |
| Categories | `Category { slug, nameEn, nameRw }` | Need icon, order, visible, description, FR → translation table |
| Content | `Article` (single language, `published` bool, Cloudinary media) | Replace with `Course` + `Lesson` + translations + status workflow |
| Progress | `ArticleProgress` | Replace with `Enrollment` + `LessonProgress` |
| Media | `src/lib/cloudinary.js`, `src/middleware/upload.js` (image/video only) | Add audio, return file size, move to `POST /admin/media` |
| Migrations | Only 2 migration folders, schema ahead of them | Create a proper baseline before adding new tables |

---

## 2. Data model (Prisma)

Naming follows the existing schema (PascalCase models, camelCase fields, UUID ids). Table names from the plan in brackets.

**New enums**
- `Role`: add `HEALTH_REVIEWER`, `TRANSLATOR`
- `Language`: add `FR`
- `LessonType { ARTICLE, AUDIO, VIDEO, MYTH_FACT, QUIZ }`
- `ContentStatus { DRAFT, IN_REVIEW, CHANGES_REQUESTED, APPROVED, PUBLISHED }`
- `QuizUse { BEFORE, AFTER, BOTH }`, `AttemptKind { BEFORE, AFTER }`
- `ReviewDecision { APPROVED, CHANGES_REQUESTED }`, `FollowUpAnswer { YES, NO, SKIP }`

**Content tables**

| Model | Main fields | Notes |
|---|---|---|
| `Category` [categories] | id, slug, icon, order, visible | Migrate existing rows; move `nameEn/nameRw` into translations |
| `CategoryTranslation` | categoryId, language, name, description | `@@unique([categoryId, language])` |
| `Course` [courses] | id, categoryId, slug, coverUrl, coverPublicId, ageGroups `AgeBand[]`, order, givesCertificate, status, publishedAt | `onDelete: Restrict` from Category (a category with courses cannot be deleted) |
| `CourseTranslation` | courseId, language, title, description, whatYouLearn `String[]` | 3 to 5 points |
| `Lesson` [lessons] | id, courseId, order, type, minutes, mediaUrl, mediaPublicId, mediaSize, status, publishedVersion | `@@unique([courseId, order])` deferred, or reorder in a transaction |
| `LessonTranslation` | lessonId, language, title, body (JSON screens), transcript, subtitlesUrl | Publish blocked unless RW **and** EN exist |
| `QuizQuestion` [quiz_questions] | id, lessonId, order, language, question, options `String[]` (2–4), correctIndex, explanation, use | Also used for Myth-or-fact cards (2 options: Myth / Fact) |
| `Review` [reviews] | lessonId, reviewerId, decision, comment, createdAt | |
| `ContentVersion` [content_versions] | lessonId, version, snapshot `Json`, editedById, createdAt | Snapshot of lesson + translations + questions at publish |

**Learner tables**

| Model | Main fields | Notes |
|---|---|---|
| `Enrollment` [enrollments] | userId, courseId, startedAt, completedAt, lastLessonId | `@@unique([userId, courseId])`; `lastLessonId` powers "Continue" |
| `LessonProgress` [lesson_progress] | userId, lessonId, doneAt, secondsSpent | `@@unique([userId, lessonId])` |
| `QuizAttempt` [quiz_attempts] | userId, lessonId, kind, score, answers `Json`, createdAt | Keep first BEFORE and latest AFTER for knowledge gain |
| `FollowUp` [follow_ups] | userId, courseId, dueAt, askedAt, answer | Created on course completion with `dueAt = completedAt + 7 days` |
| `Certificate` [certificates] | userId, courseId, code (unique, random), issuedAt | |

Indexes to add from day one: `Course(categoryId, status, order)`, `Lesson(courseId, order)`, `LessonProgress(lessonId)`, `Enrollment(courseId)`, `QuizAttempt(lessonId, kind)`, `FollowUp(dueAt, askedAt)`.

**Privacy by design:** none of the learner tables reference `AIChatSession` / `AIChatMessage`. Learning progress and chat are never joined.

---

## 3. Endpoints

All under `/api/v1`. Learner routes use `authRequired`; staff routes use `authRequired + requireRole(...)`. Validation with the same pattern as the current routes; every route documented in `src/swagger.js`.

**Learner (signed in)**

| Method & path | Returns |
|---|---|
| `GET /learn/categories` | Visible categories in the learner's language + number of published courses |
| `GET /learn/courses?category=&age_group=&type=&q=` | Published courses with lessons count, total minutes, learner progress (`2/5`, completed) |
| `GET /learn/for-you` | Courses whose `ageGroups` contains the learner's `ageBand`; starter course if nothing started |
| `GET /learn/courses/:slug` | Course page: translation, what-you-learn, lessons in order (type, minutes, done ✓), Start/Continue state |
| `GET /learn/lessons/:id` | One published lesson in the learner's language (fallback EN), no correct answers in quiz payload |
| `POST /learn/courses/:slug/start` | Creates/returns enrollment (idempotent) |
| `POST /learn/lessons/:id/done` | Body `{ secondsSpent }`; marks done, moves `lastLessonId`, completes course + issues certificate + schedules follow-up when last lesson is done |
| `POST /learn/lessons/:id/quiz` | Body `{ kind, answers }`; returns score + explanations per question |
| `GET /learn/continue` | Last course and next lesson to resume |
| `GET /learn/follow-ups/pending` | Follow-up due now (helper for the app to ask once) |
| `POST /learn/follow-ups/:id` | Body `{ answer: YES \| NO \| SKIP }` |
| `GET /learn/certificates` | Learner's certificates |

**Staff**

| Role | Endpoints |
|---|---|
| Admin | CRUD + reorder + hide for `/admin/categories`, `/admin/courses`, `/admin/courses/:id/lessons`, `/admin/lessons/:id/questions`; `POST /admin/lessons/:id/submit`; `POST /admin/lessons/:id/publish`; `GET /admin/lessons/:id/versions`, `POST /admin/lessons/:id/versions/:v/restore`; `POST /admin/media`; `PATCH /admin/users/:id/role`; `GET /admin/reports`, `GET /admin/reports/export` |
| Health reviewer | `GET /admin/reviews` (lessons `IN_REVIEW`), `GET /admin/lessons/:id`, `POST /admin/lessons/:id/review` `{ decision, comment }` |
| Translator | `GET /admin/translations/pending`, `PUT /admin/lessons/:id/translations/:language` (RW/FR only, cannot publish) |
| Admin + reviewer + translator | `GET /admin/lessons/:id/preview?language=` ("See as a learner") |

---

## 4. Rules the backend must enforce

1. **Status workflow** (lesson): `DRAFT → IN_REVIEW → APPROVED → PUBLISHED`; reviewer can send `IN_REVIEW → CHANGES_REQUESTED → (edit) → IN_REVIEW`. Only legal transitions accepted; anything else → `409 INVALID_STATUS`.
2. **Editing a published lesson** creates a working draft; learners keep seeing the last published `ContentVersion` until the new one is reviewed and published.
3. **Publish check:** RW and EN translations present, quiz questions have 2–4 options and a valid `correctIndex`, media uploaded for audio/video lessons. Otherwise `422 NOT_READY` with the missing items.
4. A **course** is visible to learners only when it has at least one published lesson and is itself published.
5. **Category delete** only when it has no courses (`409 CATEGORY_NOT_EMPTY`).
6. **Learners never receive** `correctIndex` before submitting, draft content, reviewer comments, or other learners' data.
7. **Reports are aggregates only**; groups with fewer than 5 learners are shown as "<5" so nobody can be singled out. Reviewers and translators get `403` on any learner data.
8. **Discreet text:** certificate payload says "Intyoza Health Learning"; no course names in any notification/email template.
9. **Media:** image ≤ 10 MB, video ≤ 100 MB, audio ≤ 25 MB; size saved in `mediaSize` and returned so the app can show it before loading. Cloudinary must be configured on Render (`CLOUDINARY_URL`), otherwise uploads return `503 UPLOADS_UNAVAILABLE`.

---

## 5. Roadmap: Day 1 to Day 5

Phase 1 (course management and learning) runs Day 1 to Day 4; Phase 2 (quizzes and impact) is Day 5. Each day ends with a working, deployable state.

### Day 1: Foundations (schema, roles, migration)

**Goal:** the new database shape exists and roles work.

- [x] **Test database guard:** `npm test` now runs `scripts/run-tests.js`, which refuses to start unless `TEST_DATABASE_URL` is set and differs from `DATABASE_URL`. Test branch set up, schema pushed and seeded; suite runs there (33/36 pass; the 3 failures are in `intyoza-provider.test.js`, which expects no `profile` field, and predate Day 1).
- [ ] Migration **baseline**: *not done.* The team syncs with `prisma db push` and `prisma/migrations` only holds 2 old migrations, so a baseline needs team agreement and DB access. For now the reviewed SQL is in `prisma/sql/20261120_learning_hub_courses.sql` (additive only, nothing dropped).
- [x] Enums: `Role` + `HEALTH_REVIEWER`/`TRANSLATOR`, `Language` + `FR`, `LessonType`, `ContentStatus`, `QuizUse`, `AttemptKind`, `ReviewDecision`, `FollowUpAnswer`.
- [x] All content + learner models from section 2 (the reviews table is named `LessonReview` so it is not confused with community `Report`). `Category` keeps its legacy `nameEn`/`nameRw` until the frontend switches.
- [x] Data migration script: `npm run db:backfill:learning` (preview) / `-- --apply` (write). Category names → `CategoryTranslation`; articles → one DRAFT course `<slug>-imported` per category.
- [x] `PATCH /admin/users/:id/role` (admin only, cannot change own role), in Swagger.
- [x] Seed: `npm run db:seed` adds the 7 categories with EN / RW / FR names (RW and FR names to be checked by the translator).

**Done when:** migration applies cleanly on a Neon branch, seed runs, `requireRole('HEALTH_REVIEWER')` protects a test route.

### Day 2: Admin content builder + media

**Goal:** an admin can build a full course with lessons in three languages.

- [x] Category manager: `GET/POST /admin/categories`, `PATCH /admin/categories/:id` (names, icon, hide), `PATCH /admin/categories/order`, `DELETE` only when it has no courses and no old articles.
- [x] Course editor: `GET/POST /admin/courses`, `GET/PATCH/DELETE /admin/courses/:id` (delete refused once a learner started it), `PUT/DELETE /admin/courses/:id/cover`, `PATCH /admin/categories/:id/courses/order`.
- [x] Lessons: `POST /admin/courses/:id/lessons`, `GET/PATCH/DELETE /admin/lessons/:id` (delete refused once published), `PATCH /admin/courses/:id/lessons/order`.
- [x] Lesson languages: `PUT/DELETE /admin/lessons/:id/translations/:language` (RW / EN / FR); article body = screens `[{ text, imageUrl? }]`; transcript field.
- [x] Media: `upload.js` is now a factory and accepts audio (25 MB); size is saved in `mediaSize`. **Changed from the plan:** instead of one `POST /admin/media`, uploads are attached directly (`PUT /admin/lessons/:id/media`, `PUT /admin/courses/:id/cover`, `POST /admin/lessons/:id/images` for screen pictures), so links are always set by the server and files are never left orphaned. Subtitle file upload moved to later.
- [x] Editing an APPROVED/PUBLISHED lesson sends it back to DRAFT; a lesson IN_REVIEW is locked (409). Ready for Day 3.
- [x] Validation + Swagger ("Learning Hub admin" tag) + `tests/hub-admin.test.js` (7 tests, run on the test DB).

**Done when:** in Swagger an admin creates a category → course → 5 lessons (article, audio, video) with EN + RW text and media; reordering works.

### Day 3: Review workflow, translator, versions, preview

**Goal:** nothing reaches learners without health review; history is kept.

- [x] `POST /admin/lessons/:id/submit` (admin): `DRAFT/CHANGES_REQUESTED → IN_REVIEW`, only when complete (else `422 NOT_READY` with `error.details`). Plus `POST /admin/lessons/:id/withdraw` to take it back.
- [x] `GET /admin/reviews` (queue, oldest first) + `POST /admin/lessons/:id/review` (health reviewer only; comment required to request changes), saved in `LessonReview`; `GET /admin/lessons/:id/reviews` history.
- [x] `POST /admin/lessons/:id/publish` (admin, APPROVED only): checks again, saves a numbered `ContentVersion` (with who approved and who published), course goes live with its first lesson once it has EN + RW titles and 3–5 points each.
- [x] Edit-after-publish: lesson goes back to DRAFT, `publishedVersion` stays, so learners keep the live version. Old media files are kept while a saved version still uses them.
- [x] `GET /admin/lessons/:id/versions` + `POST .../versions/:version/restore` (restored content is a DRAFT and needs review again).
- [x] Translator: `GET /admin/translations/pending` (missing **or outdated** RW/FR), can write RW/FR only; cannot write EN, submit, publish, or see learner data.
- [x] `GET /admin/lessons/:id/preview?language=&version=current|published|<n>`: the learner view (quiz answers hidden, falls back to EN). Built in `src/services/hub/content.js`, reused by Day 4.
- [x] `tests/hub-workflow.test.js` (7 tests). Fixed a Day 2 bug found here: updating only part of an existing lesson language failed with a 500.

**Done when:** a lesson goes draft → review → changes requested → review → approved → published, each step only by the right role, and the version list shows it.

### Day 4: Learner endpoints (hub, course page, player, progress)

**Goal:** the three learner screens can be built entirely from the API.

- [x] `GET /learn/categories` (visible, with course counts), `GET /learn/courses` (filters: `category`, `age_group`, `type`, `q`). Lesson counts, minutes and types come from the **live versions** in one SQL query; learner progress in one more (no N+1).
- [x] `GET /learn/for-you` from the profile `ageBand` (no age group → every course).
- [x] `GET /learn/courses/:slug`: what you'll learn, live lessons in order with done marks, `action` START / CONTINUE / REVIEW and `nextLessonId`.
- [x] `GET /learn/lessons/:id`: the published snapshot only, in `?language=` or the profile language (EN fallback), with sidebar (progress %, lessons, current), previous/next. Opening a lesson starts the course and saves it for "Continue".
- [x] `POST /learn/courses/:slug/start`, `POST /learn/lessons/:id/done` (safe to repeat, adds `secondsSpent`), `GET /learn/continue` (CONTINUE / STARTER / NONE).
- [x] Completion, once only even on double taps: `completedAt`, certificate `IHL-XXXXXXXX` (if the course gives one), `FollowUp` due in 7 days. `GET /learn/certificates` (titled "Intyoza Health Learning").
- [x] Old `/learning/*` routes untouched. All `/learn` routes need sign-in. `tests/hub-learn.test.js` (7 tests).
- [ ] Deploy to Render (set `CLOUDINARY_URL` there, `prisma db push` on the shared DB first); share the Swagger link with the frontend. *Needs your go-ahead.*

**Done when:** a test learner signs in, sees "For you", starts a course, finishes all lessons, gets a certificate, and `GET /learn/continue` points at the right lesson at every step.

### Day 5: Quizzes, follow-up and impact reports (Phase 2)

**Goal:** the impact numbers can be produced for the Ministry and donors.

- [x] Quiz builder: `GET/POST /admin/lessons/:id/questions`, `PATCH/DELETE /admin/questions/:questionId`, `PATCH /admin/lessons/:id/questions/order`. Per language, `use` = BEFORE / AFTER / BOTH; quiz 2–4 options, myth-or-fact exactly 2. Translators write RW/FR questions; any change sends a reviewed lesson back to DRAFT.
- [x] `POST /learn/lessons/:id/quiz` `{ kind, answers, language? }`: scored on the server from the live version, saved as `QuizAttempt`, returns score, correct answers and explanations. Before-quiz once and only before the after-quiz (`409 BEFORE_QUIZ_CLOSED`). Myth-or-fact needs no kind.
- [x] Follow-up: `GET /learn/follow-ups/pending` (in EN / RW / FR) and `POST /learn/follow-ups/:id` (YES / NO / SKIP, once only, own questions only).
- [x] `GET /admin/reports` (filters: categoryId, courseId, from, to, ageGroup, district, gender): reach, completion, drop-off, knowledge gain (first before-score vs latest after-score), action taken (% yes of yes + no), certificates. Learner accounts only; groups under 5 shown as "<5" with rates hidden.
- [x] `GET /admin/reports/export`: `.xlsx`, one sheet per measure (`exceljs`).
- [x] Rate limit: 60 progress writes a minute per learner on `done` and `quiz` (`429`), in memory (fine for one Render instance). Swagger complete. `tests/hub-impact.test.js` (6 tests).
- [ ] README update and PR: *your call* (README is untracked; PR needs `gh` or the GitHub website).

**Done when:** after a few test learners take before/after quizzes, the report shows knowledge gain and completion, and the Excel export opens correctly.

---

## 6. Risks and open points

- **5 days is tight** for both phases. If time runs short, Day 5 report export and version restore move to the next sprint; the review workflow does not (it is a safety rule).
- **Children's data:** Rwanda's data protection law needs parental consent below a set age. Confirm the rule with a lawyer/the Ministry before launch; the backend can add a `PARENTAL` `ConsentType` and block learning routes until it is granted.
- **Migration from the old Article model** must be agreed with the frontend so the current Learning Hub does not break during the switch.
- **Content work** (writing courses, health review, Kinyarwanda translation) runs in parallel and is not done by the backend.
- **Translations:** the existing NLLB on-demand translation can pre-fill RW drafts for the translator, but a human must review before publish.
