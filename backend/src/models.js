/**
 * MongoDB collections, keyed like the phone's SQLite tables (mobile/src/health/store.ts), plus the
 * Clerk user id. Unique indexes make uploads idempotent: the same record twice = one document.
 * `updatedAt` lets the iPad download only what changed (GET /api/records?since=).
 */
import mongoose from 'mongoose';

const opts = { timestamps: { createdAt: false, updatedAt: true }, versionKey: false };

const stepSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    startMs: { type: Number, required: true },
    steps: Number,
    walk: Number,
    run: Number,
    meters: Number,
    kcal: Number,
    durationMs: Number,
  },
  opts,
);
stepSchema.index({ userId: 1, startMs: 1 }, { unique: true });

const vitalSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    type: { type: Number, required: true },
    startMs: { type: Number, required: true },
    measuredMs: Number,
    endMs: Number,
    value: Number,
    min: Number,
    max: Number,
    uuid: String,
  },
  opts,
);
vitalSchema.index({ userId: 1, type: 1, startMs: 1 }, { unique: true });

const episodeSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    id: { type: String, required: true },
    startMs: Number,
    endMs: Number,
    score: Number,
  },
  opts,
);
episodeSchema.index({ userId: 1, id: 1 }, { unique: true });

const stageSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    sleepId: { type: String, required: true },
    startMs: { type: Number, required: true },
    endMs: { type: Number, required: true },
    kind: Number,
  },
  opts,
);
stageSchema.index({ userId: 1, sleepId: 1, startMs: 1, endMs: 1 }, { unique: true });

for (const s of [stepSchema, vitalSchema, episodeSchema, stageSchema]) s.index({ userId: 1, updatedAt: 1 });

export const Step = mongoose.models.Step ?? mongoose.model('Step', stepSchema);
export const Vital = mongoose.models.Vital ?? mongoose.model('Vital', vitalSchema);
export const SleepEpisode = mongoose.models.SleepEpisode ?? mongoose.model('SleepEpisode', episodeSchema);
export const SleepStage = mongoose.models.SleepStage ?? mongoose.model('SleepStage', stageSchema);
