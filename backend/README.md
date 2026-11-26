# Intyoza SRH Platform — Backend

REST API for the Intyoza sexual and reproductive health (SRH) platform. It serves the AI chat, the Learning Hub, Myth Buster, Health Connect (clinics), the community spaces, professional referrals, and the admin CMS.

**Stack:** Node.js 20+, Express, Prisma (PostgreSQL on Neon), JWT auth with Google OAuth, Cloudinary for media, and Swagger for docs.

## Getting started

```bash
cd backend
npm install
cp .env.example .env     # then fill in the values (see below)
npx prisma generate      # build the Prisma client
npm run dev              # starts on http://localhost:$PORT with auto-reload
```

- **API docs (Swagger):** `http://localhost:$PORT/api-docs`
- **Health check:** `GET /health`

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `NODE_ENV` | yes | `development` or `production` |
| `PORT` | yes | Port the API listens on |
| `JWT_SECRET` | yes | At least 32 characters |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `JWT_EXPIRES_IN` | no | Token lifetime (default `7d`) |
| `LOG_LEVEL` | no | Pino log level (default `info`) |
| `AI_PROVIDER` | no | `intyoza` (trained model) or `mock` |
| `AI_SERVICE_URL` / `AI_SERVICE_KEY` / `AI_TIMEOUT_MS` | no | Connection to the AI service, see [docs/ai-integration-contract.md](docs/ai-integration-contract.md) |
| `CORS_ORIGIN` | no | Web app origin allowed to call the API. Also used as the redirect after Google sign-in |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_CALLBACK_URL` | no | Google sign-in. The routes are disabled when these are missing |
| `CLOUDINARY_URL` | for uploads | `cloudinary://API_KEY:API_SECRET@CLOUD_NAME`, used for article images and videos |
| `RESEND_API_KEY` | for emails | [Resend](https://resend.com) key for password reset emails. Without it emails are only logged (mock mode) |
| `MAIL_FROM` | no | Sender of emails (default `Intyoza <no-reply@intyoza.rw>`; the domain must be verified in Resend) |
| `APP_URL` | no | Web app address used in email links (default `CORS_ORIGIN`). Reset links go to `APP_URL/reset-password?token=…` |
| `AI_UNANSWERED_RETENTION_DAYS` | no | Unanswered AI questions not asked again for this many days are deleted by the daily job (default `90`) |
| `AI_DOCUMENT_MAX_MB` | no | Largest AI document upload (default `25`; use `10` on Cloudinary's free plan) |
| `AI_SYNC_INTERVAL_MIN` | no | Minutes between checks that the AI service has the latest published data; if it reports an older `dataVersion`, the backend asks it to reload (default `10`, `0` = off) |
| `YOUTUBE_VERIFY` | no | `false` turns off the check that a YouTube video exists when it is saved (default on; always off in tests) |

Never commit `.env`.

## Database

The schema lives in [prisma/schema.prisma](prisma/schema.prisma). To apply schema changes to your database:

```bash
npx prisma db push       # sync the database with the schema
npx prisma generate      # rebuild the client (stop the dev server first on Windows)
npm run db:studio        # browse the data
```

> ⚠️ **`npm test` deletes data.** `scripts/run-tests.js` runs the tests against `TEST_DATABASE_URL` (and refuses when it is missing or equals `DATABASE_URL`), and several suites clear tables (users, articles, myths, facilities…). Point it at a throwaway database only, never the shared one. The test database needs the current schema: `DATABASE_URL=<test url> npx prisma db push`.

Hand-written SQL for each schema change is kept in [prisma/sql/](prisma/sql/) for review. `20261123_audience_and_admin_tools.sql` also has a one-line data fix (`Course.ageGroups` NULL → `[]`) that `db push` does not run: run that line by hand once.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Start with auto-reload |
| `npm start` | Start for production |
| `npm run build` | Generate the Prisma client |
| `npm run lint` / `npm run format` | ESLint / Prettier |
| `npm test` | Node test runner (see the warning above) |

## API overview

Everything is under `/api/v1`. Protected routes need `Authorization: Bearer <token>`, and `/admin/*` routes need the `ADMIN` role. Swagger has the full details.

| Area | Main routes |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PATCH /auth/profile`, `GET /auth/google` |
| Passwords | `POST /auth/forgot-password`, `POST /auth/reset-password/check`, `POST /auth/reset-password`, `PATCH /auth/password`, `DELETE /auth/password` |
| AI chat | `POST /ai/chat` (guests allowed) |
| Learning Hub | `GET /learning/categories`, `GET /learning/articles`, `GET /learning/articles/:id` |
| Learning progress | `POST /learning/articles/:id/start`, `POST /learning/articles/:id/complete`, `GET /learning/my-progress` |
| Myth Buster | `GET /myths`, `POST /myths/submissions`, `GET /myths/submissions/mine` |
| Health Connect | `GET /facilities` |
| Community | `/community/spaces…`, `POST /community/report` |
| Professionals | `POST /professionals/referrals`, `GET /professionals/referrals` |
| Admin | see [Admin](#admin) below |

### Profile name

`PATCH /auth/profile` accepts an optional `name` (at most 100 characters). Send `null` or `""` to clear it. The name is never shown in community spaces, which use the `alias`.

### Articles with images or videos

Admins create and update articles with **multipart/form-data**. The optional `media` field takes **one** file from the device:

- an image (JPEG, PNG, WebP or GIF, up to 10 MB), or
- a video (MP4, WebM or MOV, up to 100 MB).

The file is uploaded to Cloudinary (folder `intyoza/articles`). The article stores the link in `mediaUrl` and `IMAGE` or `VIDEO` in `mediaType`. Links can't be typed in by hand.

| Route | What it does |
|---|---|
| `POST /admin/learning/categories` | Create a category (`slug`, `nameEn`, `nameRw`). Every article needs one |
| `POST /admin/learning/articles` | Create an article, optionally with `media` |
| `PATCH /admin/learning/articles/:id` | Update the fields sent. A new `media` file replaces the old one; `removeMedia=true` removes it. The old file is deleted from Cloudinary |
| `DELETE /admin/learning/articles/:id` | Delete the article, its learner records and its Cloudinary file |
| `GET /admin/learning/articles` | All articles, including unpublished ones, with `learnerCount` |
| `GET /admin/learning/articles/:id/learners` | Who is learning an article: totals and each learner's status |

### Myth submissions

1. **A user sends a myth:** `POST /myths/submissions` with `{ "mythText": "...", "language": "EN" }`. It starts as `PENDING`.
2. **An admin lists them:** `GET /admin/myths/submissions?status=PENDING`.
3. **The admin answers:** `PATCH /admin/myths/submissions/:id` with `{ "verdict": "TRUE" | "FALSE" | "PARTLY_TRUE", "response": "..." }`. The myth becomes `ANSWERED`, and the answer can be changed later.
4. **The user sees the answer:** `GET /myths/submissions/mine` returns the verdict and the explanation, but not which admin answered.

## Admin

Every `/admin/*` route needs the `ADMIN` role, except the staff routes below, and every change is written to the audit log (`GET /admin/audit-log`). Routes live in [src/routes/admin/](src/routes/admin/).

Staff routes ([src/routes/admin/staff.js](src/routes/admin/staff.js)) are mounted before the ADMIN-only router and declare their own roles; `HEALTH_REVIEWER` and `TRANSLATOR` can use only those.

| Area | Routes |
|---|---|
| Own account | `GET/PATCH/DELETE /admin/me`, `PATCH/DELETE /admin/me/password` |
| Users | `GET/POST /admin/users`, `GET/PATCH/DELETE /admin/users/:id`, `PATCH /admin/users/:id/role`, `PATCH /admin/users/:id/status` (suspend) |
| Users' passwords | `POST /admin/users/:id/password-reset` (email a link), `PUT /admin/users/:id/password` (temporary password), `DELETE /admin/users/:id/password` |
| Who sees what | `GET/PUT /admin/age-policies`, `PUT /admin/age-policies/:ageBand`, `GET /admin/audience/options`, `GET /admin/audience/preview?ageBand=&gender=` |
| Categories, articles | `GET/POST /admin/learning/categories`, `GET/PATCH/DELETE /admin/learning/categories/:id`, `GET/POST /admin/learning/articles`, `GET/PATCH/DELETE /admin/learning/articles/:id` |
| Categories (by language) | `GET/POST /admin/categories`, `PUT/DELETE /admin/categories/:id`, `PUT /admin/categories/order` |
| Courses, lessons | `GET/POST /admin/courses`, `GET/PUT/PATCH/DELETE /admin/courses/:id`, `PATCH /admin/courses/:id/status`, `PUT/DELETE /admin/courses/:id/translations/:language`, `POST /admin/courses/:id/lessons`, `PUT /admin/courses/:id/lessons/order`, `GET/PUT/PATCH/DELETE /admin/lessons/:id`, `PUT/DELETE /admin/lessons/:id/translations/:language`, `POST /admin/media` |
| Review and publishing | `POST /admin/lessons/:id/submit`, `GET /admin/reviews`, `POST /admin/lessons/:id/review`, `POST /admin/lessons/:id/publish`, `GET /admin/translations`, `GET /admin/lessons/:id/versions`, `POST /admin/lessons/:id/versions/:version/restore` |
| Learning reports | `GET /admin/reports`, `GET /admin/reports/export` (.xlsx) |
| AI data | `GET /admin/ai/status`, `GET/POST /admin/ai/questions`, `GET/PATCH/DELETE /admin/ai/questions/:id`, `POST /admin/ai/questions/:id/phrasings`, `DELETE /admin/ai/phrasings/:id`, `GET/POST /admin/ai/documents`, `DELETE /admin/ai/documents/:id`, `GET /admin/ai/unanswered`, `PATCH /admin/ai/unanswered/:id`, `POST /admin/ai/publish`, `POST /admin/ai/reload` |
| Myths | `GET/POST /admin/myths`, `GET/PATCH/DELETE /admin/myths/:id`, `GET /admin/myths/submissions`, `PATCH/DELETE /admin/myths/submissions/:id`, `POST /admin/myths/submissions/:id/publish` |
| Community | `GET/POST /admin/community/spaces`, `PATCH/DELETE /admin/community/spaces/:spaceId`, `.../posts`, `.../users`, hide/unhide posts and comments, delete posts and comments, `GET /admin/community/reports?status=` |
| Facilities, referrals | `GET/POST /admin/facilities`, `GET/PATCH/DELETE /admin/facilities/:id`, `POST /admin/facilities/:id/services`, `PATCH/DELETE /admin/facility-services/:id`, `POST /admin/facilities/import`, `GET /admin/referrals`, `GET/PATCH /admin/referrals/:id` |
| Dashboard | `GET /admin/stats`, `GET /admin/audit-log` |

### Who sees what (age and gender)

- **Whole sections** (AI chat, Learning, Myths, Community, Health Connect, Professionals) are turned on or off **per age level** in `/admin/age-policies`.
- **Single items** (categories, articles, courses, myths, community spaces) have `ageGroups` and `genders` lists. Empty list = everyone. A learner sees an item only when **both** lists match. Example: `{ "genders": ["MALE"], "ageGroups": ["AGE_20_24", "AGE_25_PLUS"] }` = men aged 20 and over.
- Articles and courses also follow their **category's** lists. Posts and comments follow their space.
- Guests (and users with gender `PREFER_NOT_TO_SAY` or `OTHER`) only see items without a gender tag, or tagged with their own value.
- Staff (any role other than `USER`) see everything. Use `GET /admin/audience/preview` to see the app as a given learner.
- Hidden items are left out of lists; opening one by id gives `403 AGE_RESTRICTED`.

### Staff roles

| Role | Can use |
|---|---|
| `HEALTH_REVIEWER` | AI data: status, questions (add and edit, not delete), phrasings, documents list, unanswered review. Learning Hub: read courses and lessons, `GET /admin/reviews`, `POST /admin/lessons/:id/review` (only this role reviews) |
| `TRANSLATOR` | Read courses and lessons, `PUT /admin/lessons/:id/translations/RW` or `FR` (never `EN`), `GET /admin/translations` |

### AI data management

The approved AI answers live in the backend database; the deployed AI service downloads them.

1. Admins and health reviewers add and edit **questions** (`/admin/ai/questions`) and their **phrasings**, upload trusted **documents** (PDF / TXT) and review **unanswered questions**.
2. New and edited questions are `DRAFT`. Editing a published question keeps its published text in the export until the next Publish.
3. **Publish** (`POST /admin/ai/publish`, ADMIN): drafts become `PUBLISHED`, the data version goes up by 1, then the backend calls the AI service's `POST /admin/reload`. The publish is saved even if the AI service does not answer.
   - **When the AI service is down:** chat answers `503 AI_UNAVAILABLE`, `GET /admin/ai/status` shows `reachable: false`, and everything else keeps working. Every 10 minutes (`AI_SYNC_INTERVAL_MIN`) the backend checks the AI service; once it is back and reports an older `dataVersion`, the backend asks it to reload. Admins can also press **Reload now** (`POST /admin/ai/reload`).
4. The AI service uses `/api/v1/ai-data/*` with the header `X-API-Key: AI_SERVICE_KEY`: `GET /export`, `POST /unanswered` (batches of up to 500, day only), `PATCH /documents/:id`. See [docs/ai-data-handover.md](docs/ai-data-handover.md).
5. Privacy: unanswered questions have no user, chat or session id and no time of day; their text is never logged; rows not asked again for 90 days are deleted daily.

### Learning Hub courses

- **Build** (ADMIN): category, then course (`translations` per language, optional `youtubeUrl` intro), then lessons (`PUT /admin/lessons/:id` with text, quiz questions, `mediaId` from `POST /admin/media` or a `youtubeUrl`). Translators add RW and FR.
- **Review**: `submit` (only when EN and RW are complete), then a health reviewer approves or sends back with a comment, then an admin `publish`es, which saves a numbered snapshot. A course is published once it has EN and RW titles with 3 to 5 points and a published lesson.
- Any change to a lesson in review, approved or published sends it back to `DRAFT`; learners keep the last published snapshot. Old versions can be restored as a new draft.
- **Learners** use `/api/v1/learn`: `GET /courses`, `GET /courses/:slug`, `POST /courses/:slug/start`, `GET /lessons/:id`, `POST /lessons/:id/done`, `GET /certificates`. Gender and age targeting applies; finishing every lesson completes the course and issues the certificate.
- **Reports** count learner accounts only, filtered by category, course, dates, age group, gender and district; counts under 5 show `"<5"`.

### YouTube videos

Courses, `VIDEO` lessons and learning articles accept an optional `youtubeUrl` (`youtube.com/watch?v=…`, `youtu.be/…`, `/shorts/…`, `/embed/…`). Other links give `400 INVALID_YOUTUBE_URL`; `null` or `""` removes the video. Answers include a `video` object: `{ provider, videoId, watchUrl, embedUrl, thumbnailUrl }`. Put `embedUrl` (youtube-nocookie.com) in an iframe, show the thumbnail first and never autoplay. A video lesson has an uploaded file **or** a YouTube link, not both; an article with a video is not low-data.

### Community groups and saved chats

- `POST/DELETE /community/spaces/:spaceId/join`, `GET /community/spaces/mine`; `GET /community/spaces` returns `isMember` and `memberCount`.
- `GET /ai/sessions`, `GET /ai/sessions/:id/messages`, `DELETE /ai/sessions/:id`: only the user's own chats.

### Accounts and passwords

- **Suspended** accounts get `403 ACCOUNT_SUSPENDED` and cannot log in.
- After any password change, reset or removal, older login tokens get `401 SESSION_EXPIRED`.
- After an admin sets a temporary password, the user can only call `GET /auth/me` and `PATCH /auth/password` until they change it (`403 PASSWORD_CHANGE_REQUIRED`).
- Reset links are valid for 30 minutes and work once; only a hash of the token is stored.

## Project structure

```
backend/
├── prisma/schema.prisma   # database models
├── src/
│   ├── app.js             # Express app, CORS, Swagger, routes
│   ├── server.js          # starts the HTTP server
│   ├── config.js          # reads and checks environment variables
│   ├── swagger.js         # API documentation
│   ├── routes/            # one router per area (admin/ holds the admin routes)
│   ├── services/          # business logic and database access
│   ├── middleware/        # auth, roles, file uploads, errors
│   └── lib/               # db, jwt, logger, passport, cloudinary, AI clients
├── tests/                 # node:test suites (they clear the database, see above)
└── docs/                  # integration notes
```
