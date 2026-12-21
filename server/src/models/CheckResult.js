import mongoose from 'mongoose';

const checkResultSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  monitor: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true, index: true },
  checkedAt: { type: Date, required: true, default: Date.now, index: true },
  outcome: { type: String, enum: ['up', 'down'], required: true },
  responseTimeMs: { type: Number, min: 0, default: null },
  statusCode: { type: Number, min: 100, max: 599, default: null },
  errorCode: { type: String, maxlength: 80, default: null },
  errorMessage: { type: String, maxlength: 500, default: null },
}, { timestamps: false, versionKey: false });

checkResultSchema.index({ monitor: 1, checkedAt: -1 });
checkResultSchema.index({ owner: 1, checkedAt: -1 });

export const CheckResult = mongoose.models.CheckResult || mongoose.model('CheckResult', checkResultSchema);
