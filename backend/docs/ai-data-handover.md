# AI data: hand-over for the AI service

The approved questions, answers, phrasings and trusted documents are now managed by admins in the backend database.
This note says what the deployed AI service needs to do to use them. The backend side is built and tested.

## Connection

| Setting | Where | Value |
| --- | --- | --- |
| Backend address | AI service | The backend base URL, e.g. `https://<backend>.onrender.com` |
| Shared key | Both | Backend `AI_SERVICE_KEY` = the AI service's API key. Sent as the header `X-API-Key` in **both** directions |
| AI service address | Backend | `AI_SERVICE_URL` (already set) |

Every backend route below needs `X-API-Key`. A missing or wrong key gets `401 INVALID_SERVICE_KEY`; if the backend has
no key set, the routes answer `503 SERVICE_KEY_NOT_SET`.

## What the AI service must provide

1. **Download the export** (`GET /api/v1/ai-data/export`) when it starts and when reload is called. Keep the last good copy
   as a fallback in case the backend cannot be reached (the backend on Render's free plan can be asleep for about a minute).
2. **`POST /admin/reload`** (with `X-API-Key`): download the export again. The backend sends `{ "version": 12 }` and waits
   `AI_TIMEOUT_MS` (15 s by default). Any 2xx answer counts as success.
3. **`GET /health`**: include the loaded data version as `dataVersion`, e.g. `{ "chat": true, "voice": true, "documents": true, "dataVersion": 12 }`.
   The admin dashboard (`GET /api/v1/admin/ai/status`) compares it with the backend's version (`inSync`).
   **This is also how the AI service catches up after being down:** every 10 minutes the backend reads `/health`, and if
   `dataVersion` is older than the backend's version it calls `POST /admin/reload`. Without `dataVersion` in `/health`,
   the backend cannot tell, and the AI service only gets new data when it restarts or an admin presses Reload now.
4. **Send unanswered questions** every 2 minutes to `POST /api/v1/ai-data/unanswered`, **already cleaned of personal details
   and without crisis messages**.
5. **Set the document status** after indexing with `PATCH /api/v1/ai-data/documents/:id`.

## Backend routes for the AI service

### `GET /api/v1/ai-data/export`

Published questions only. A question being edited is sent with its last published text until an admin publishes again.
Documents with status `UPLOADED` (to index) or `INDEXED`.

```json
{
  "version": 12,
  "publishedAt": "2026-11-24T09:30:00.000Z",
  "questions": [
    {
      "code": "FP012",
      "topic": "Contraception",
      "questionEn": "How long does the implant last?",
      "questionRw": "Agapira ko mu kuboko kamara igihe kingana iki?",
      "answerEn": "The implant protects against pregnancy for 3 to 5 years, depending on the type…",
      "answerRw": "…",
      "sources": ["Ministry of Health, Family Planning Guidelines 2023"],
      "phrasings": [
        { "text": "how many years does the implant work", "language": "EN", "split": "TRAIN" },
        { "text": "implant lasts how long", "language": "EN", "split": "TEST" }
      ]
    }
  ],
  "documents": [
    {
      "id": "6f1c2a8e-…",
      "title": "National FP guidelines",
      "source": "Ministry of Health",
      "sourceUrl": "https://moh.gov.rw/…",
      "language": "EN",
      "fileUrl": "https://res.cloudinary.com/<cloud>/raw/upload/…",
      "status": "UPLOADED",
      "updatedAt": "2026-11-24T08:00:00.000Z"
    }
  ]
}
```

`fileUrl` is a public link; download the PDF or TXT from it.

### `POST /api/v1/ai-data/unanswered`

```json
{
  "items": [
    { "key": "how long does the implant last", "text": "How long does the implant last?", "language": "EN", "date": "2026-11-24" }
  ]
}
```

- At most **500 items** per call (`413 TOO_MANY_ITEMS` above that); bodies up to 2 MB.
- `key`: the normalised question used to group repeats (trimmed, cut to 500 characters). Same key = same row.
- `language`: `EN` or `RW`. `date`: **a day only** (`YYYY-MM-DD`); a time of day is refused, so none is stored.
- Answer: `{ "received": 1, "created": 1, "updated": 0 }`. A known key adds to `timesAsked` and moves `lastAsked`.
- Never send a user id, chat id, session id, name, phone number or crisis message. The backend keeps no link to users,
  never logs the text, and deletes rows not asked again for 90 days.

### `PATCH /api/v1/ai-data/documents/:id`

```json
{ "status": "INDEXED" }
```

`INDEXED` or `FAILED`. Answer: `{ "document": { "id", "status", "updatedAt" } }`.

## What happens on Publish

1. An admin presses Publish (`POST /api/v1/admin/ai/publish`).
2. In one transaction, every draft question becomes published and the version goes up by 1.
3. The backend calls `POST {AI_SERVICE_URL}/admin/reload`. If the AI service does not answer, the publish is still saved,
   the admin sees `reload: { ok: false, reason }`. The AI service gets the new data when it starts again, at the next
   automatic check (every 10 minutes, once its `/health` reports the older `dataVersion`), or when an admin presses
   Reload now (`POST /api/v1/admin/ai/reload`).

## Until this is done

The backend works on its own: admins can manage questions and documents, and the export is ready. No data flows to the AI
until the AI service adds the steps above; `GET /api/v1/admin/ai/status` shows `reachable` and `inSync`.
