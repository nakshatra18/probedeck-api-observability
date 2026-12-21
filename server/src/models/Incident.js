import mongoose from 'mongoose';

const incidentSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  monitor: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true, index: true },
  title: { type: String, trim: true, maxlength: 160, default: 'Monitor incident' },
  description: { type: String, trim: true, maxlength: 500, default: '' },
  severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'high', required: true },
  status: { type: String, enum: ['open', 'acknowledged', 'resolved'], default: 'open', required: true },
  startedAt: { type: Date, required: true, default: Date.now },
  acknowledgedAt: { type: Date, default: null },
  resolvedAt: { type: Date, default: null },
  summary: { type: String, trim: true, maxlength: 500, default: 'Monitor became unhealthy.' },
}, { timestamps: true, versionKey: false });

incidentSchema.index({ owner: 1, startedAt: -1 });
incidentSchema.index({ monitor: 1, startedAt: -1 });
incidentSchema.index({ monitor: 1 }, { unique: true, partialFilterExpression: { status: 'open' }, name: 'one_open_incident_per_monitor' });
incidentSchema.index({ monitor: 1 }, { unique: true, partialFilterExpression: { resolvedAt: null }, name: 'one_active_incident_per_monitor' });

export const Incident = mongoose.models.Incident || mongoose.model('Incident', incidentSchema);
