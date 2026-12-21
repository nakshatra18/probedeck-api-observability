import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { AppError } from '../utils/errors.js';
import { CSRF_COOKIE, SESSION_COOKIE, verifySessionToken } from '../utils/session.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function sessionFromRequest(request) {
  const header = request.get('authorization') || '';
  if (header.startsWith('Bearer ')) return { token: header.slice(7), cookieSession: false };
  const token = request.cookies?.[SESSION_COOKIE];
  return token ? { token, cookieSession: true } : null;
}

export async function authenticateRequest(request, _response, next) {
  try {
    const session = sessionFromRequest(request);
    if (!session) throw new AppError(401, 'Authentication required.', 'AUTH_REQUIRED');
    const claims = verifySessionToken(session.token);
    if (typeof claims.sub !== 'string' || !mongoose.isValidObjectId(claims.sub)) {
      throw new AppError(401, 'Invalid session.', 'INVALID_SESSION');
    }
    const user = await User.findById(claims.sub).select('_id name email createdAt');
    if (!user) throw new AppError(401, 'Invalid session.', 'INVALID_SESSION');
    request.user = user;
    request.auth = { csrf: claims.csrf, cookieSession: session.cookieSession };
    next();
  } catch (error) {
    if (error instanceof AppError) return next(error);
    return next(new AppError(401, 'Invalid or expired session.', 'INVALID_SESSION'));
  }
}

export function requireCsrf(request, _response, next) {
  if (SAFE_METHODS.has(request.method) || !request.auth?.cookieSession) return next();
  const submitted = request.get('x-csrf-token') || '';
  const expected = request.auth.csrf || '';
  if (!submitted || !expected || submitted.length !== expected.length || submitted !== expected || request.cookies?.[CSRF_COOKIE] !== expected) {
    return next(new AppError(403, 'CSRF validation failed.', 'CSRF_FAILED'));
  }
  return next();
}
