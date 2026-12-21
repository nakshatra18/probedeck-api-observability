import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 254,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    index: true,
  },
  passwordHash: { type: String, required: true, select: false },
  emailNotificationsEnabled: { type: Boolean, default: false },
  notificationEmail: { type: String, trim: true, lowercase: true, default: '', maxlength: 254 },
  notifyOnDown: { type: Boolean, default: true },
  notifyOnRecovery: { type: Boolean, default: true },
  notifyOnPerformance: { type: Boolean, default: true },
}, { timestamps: true, versionKey: false });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
