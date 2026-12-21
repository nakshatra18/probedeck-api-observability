import mongoose from 'mongoose';

export const HTTP_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

const monitorSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
  url: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2048,
    validate: {
      validator(value) {
        try { return ['http:', 'https:'].includes(new URL(value).protocol); }
        catch { return false; }
      },
      message: 'Monitor URL must be a valid HTTP or HTTPS URL.',
    },
  },
  method: { type: String, enum: HTTP_METHODS, default: 'GET', required: true },
  intervalSeconds: { type: Number, min: 30, max: 86400, default: 60, required: true },
  timeoutMs: { type: Number, min: 1000, max: 30000, default: 10000, required: true },
  latencyThresholdMs: { type: Number, min: 1, max: 120000, default: 1000, required: true },
  degradedAfterChecks: { type: Number, min: 1, max: 20, default: 3, required: true },
  consecutiveSlowChecks: { type: Number, min: 0, default: 0, required: true },
  isActive: { type: Boolean, default: true, index: true },
  currentStatus: { type: String, enum: ['unknown', 'up', 'down', 'degraded', 'paused'], default: 'unknown', required: true },
  lastCheckedAt: { type: Date, default: null },
  nextCheckAt: { type: Date, default: Date.now, index: true },
  responseTimeMs: { type: Number, min: 0, default: null },
  statusCode: { type: Number, min: 100, max: 599, default: null },
  failureReason: { type: String, maxlength: 500, default: null },
  leaseToken: { type: String, default: null },
  leaseUntil: { type: Date, default: null, index: true },
}, { timestamps: true, versionKey: false });

monitorSchema.index({ owner: 1, createdAt: -1 });
monitorSchema.index({ owner: 1, currentStatus: 1, updatedAt: -1 });
monitorSchema.index({ isActive: 1, nextCheckAt: 1, leaseUntil: 1 });

export const Monitor = mongoose.models.Monitor || mongoose.model('Monitor', monitorSchema);
