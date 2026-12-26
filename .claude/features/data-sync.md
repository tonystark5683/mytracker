# Feature: Data storage and sync

Status: Planned
Requirements: R-40, R-41, R-42, R-43
Screens: [today](../screens/today.md)

## What it does

Keeps all data on the phone first, syncs it to our backend and MongoDB, and lets the iPad show the same history.

## How it works (plan)

- expo-sqlite on the phone; each record has an id and a synced flag.
- Backend: Node + Express + Mongoose, new MongoDB cluster. Upsert by record id, so syncing twice is safe.
- Auth: Clerk (new application). The app sends the Clerk session token; the backend verifies it.

Protocol details: [research/02](../research/02-fit3-ble-protocol.md).

## Files

None yet. List every file here when it's created.

| File | Role |
|---|---|

## Tests

Unit tests:
- Sync is idempotent: same batch twice = no duplicates
- Offline then online: everything arrives once

Device checks (iPhone XR with the band):
- Airplane mode for a day, then sync
- iPad shows the same totals as the iPhone

## Regression checklist

Filled in when built.

## Limits and known issues

Hosted on Render like Labour-app; free tier sleeps without the keep-awake cron.

## History

| Date | Change | Cycle |
|---|---|---|
| 2026-12-26 | Planned | 0 |
