# MyTracker backend

Sync server for MyTracker (Cycle 6, `.claude/dev-cycles/cycle-06-backend-ipad.md`). Express + MongoDB (Mongoose);
every data request must carry a valid Clerk session token (`Authorization: Bearer …`). The user id comes from
the token, never from the URL or body.

| Route | Auth | What |
|---|---|---|
| `GET /api/health` | public | `{ "status": "ok" }`, used by the keep-awake ping |
| `POST /api/sync` | Clerk | Upload `{ steps, vitals, sleepEpisodes, sleepStages }` (upserts, max 5000 records) |
| `GET /api/records?since=<ms>` | Clerk | Records changed after `since`, plus `next` (use as the next `since`) and `more` |

```bash
cp .env.example .env   # fill in the values (never commit .env)
npm install
npm test               # Vitest + Supertest against an in-memory MongoDB
npm start              # http://localhost:5001
```
