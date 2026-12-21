import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppError } from './errors.js';

export const SESSION_COOKIE = 'api_sentinel_session';
export const CSRF_COOKIE = 'api_sentinel_csrf';
const SESSION_SECONDS = 60 * 60 * 12;

export function jwtSecret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32 || value === 'replace-with-a-long-random-secret') {
    throw new AppError(503, 'Authentication is not configured. Set a random JWT_SECRET of at least 32 characters.', 'AUTH_NOT_CONFIGURED');
  }
  return value;
}

function cookieOptions(httpOnly) {
  const sameSite = process.env.COOKIE_SAME_SITE || 'lax';
  if (!['lax', 'strict', 'none'].includes(sameSite)) throw new Error('COOKIE_SAME_SITE must be lax, strict, or none.');
  const secure = process.env.COOKIE_SECURE === 'true';
  if (sameSite === 'none' && !secure) throw new Error('COOKIE_SECURE=true is required with COOKIE_SAME_SITE=none.');
  return { httpOnly, secure, sameSite, path: '/', maxAge: SESSION_SECONDS * 1000 };
}

export function createSessionToken(userId) {
  const csrf = randomBytes(32).toString('hex');
  const token = jwt.sign({ sub: String(userId), csrf }, jwtSecret(), { algorithm: 'HS256', expiresIn: SESSION_SECONDS });
  return { token, csrf };
}

export function setSessionCookies(response, userId) {
  const { token, csrf } = createSessionToken(userId);
  response.cookie(SESSION_COOKIE, token, cookieOptions(true));
  response.cookie(CSRF_COOKIE, csrf, cookieOptions(false));
  return csrf;
}

export function clearSessionCookies(response) {
  const options = cookieOptions(true);
  response.clearCookie(SESSION_COOKIE, options);
  response.clearCookie(CSRF_COOKIE, { ...options, httpOnly: false });
}

export function verifySessionToken(token) {
  return jwt.verify(token, jwtSecret(), { algorithms: ['HS256'] });
}
