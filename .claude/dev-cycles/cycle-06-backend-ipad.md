# Cycle 06: Backend, MongoDB sync and the iPad

Dates: planned from 2026-12-27
Branch: `feature/backend-ipad`
Status: **Approved 2026-12-27** (D-071 iPad viewer mode, D-072 Render + keep-awake + Clerk auth, D-073 upload after save/on open, D-074 cluster db `mytracker`)

## Goal

The iPhone uploads its health history to our own server and MongoDB, and the iPad shows the same history.

## Starting point

- Phone: all health data in expo-sqlite (steps, vitals, sleep episodes and stages), keyed so resends replace rows.
- Labour-app backend (reused shape): Node + Express + Mongoose, `src/{config,controllers,models,routes,middleware}`, Render hosting, a cron that pings `/api/health` every 14 min so Render's free tier stays awake. **Not reused:** it trusts a `userId` in the URL with no auth; ours checks the Clerk session token on every request.
- MongoDB: the owner's new cluster; its URL is in the root `.env` (moves to `backend/.env`, never committed). Clerk secret key also moves to `backend/.env` and Render's environment.
- Clerk: dev instance, sign-ups restricted (D-061).

## How it works (draft)

- `backend/` in this repo: Express + Mongoose + `@clerk/express` (verifies the session token; the user id comes from the token, never the URL).
- Collections keyed like the phone: steps `(user, startMs)`, vitals `(user, type, startMs)`, sleep episodes `(user, id)`, stages `(user, sleepId, startMs, endMs)`. Upserts, so uploading twice is harmless.
- `POST /api/sync` (batch upload), `GET /api/summary/:day`, `GET /api/range?...` for the iPad views; `/api/health` for the keep-awake ping.
- Phone: an `uploaded` marker per row (store v5); after each saved batch and on app open, upload what's new when online.
- iPad (D-071): same app; on an iPad it downloads records from the server (`GET /api/records?since=`) into its own expo-sqlite, so the screens are unchanged; layout widened for the big screen.

## Plan (approved by owner on 2026-12-27)

| # | Task | Test |
|---|---|---|
| 1 | Backend skeleton: Express, Mongo connection, Clerk auth middleware, health route | Jest + supertest with an in-memory MongoDB |
| 2 | Sync endpoint (idempotent upserts) + read endpoints | same; "same batch twice = no duplicates" |
| 3 | Deploy to Render; env vars; keep-awake cron | `/api/health` live; owner checks Render dashboard |
| 4 | Phone: uploaded markers, upload after save / on open, retry when offline | Jest on real SQL; airplane-mode check |
| 5 | iPad: download records into the local store; wider layout | owner's iPad shows the same totals as the iPhone |
| 6 | Reviews (code + security: auth, data exposure), docs, learning.html, merge | |
