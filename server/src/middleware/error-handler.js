import { AppError } from '../utils/errors.js';

function safeErrorMessage(error) {
  return String(error?.message || 'Unknown error')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/gi, '[redacted MongoDB URI]')
    .replace(/(["']?\b(password|passphrase|token|secret|authorization|api[_-]?key)\b["']?\s*[:=]\s*["'])[^"']*(["'])/gi, '$1[redacted]$3')
    .replace(/\b(password|passphrase|token|secret|authorization|api[_-]?key)\b\s*[:=]\s*[^\s,;}"']+/gi, '$1=[redacted]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted token]');
}

export function errorHandler(error, _request, response, _next) {
  if (response.headersSent) return;
  let status = Number.isInteger(error.statusCode) ? error.statusCode : Number.isInteger(error.status) ? error.status : 500;
  let message = error instanceof AppError || status < 500 ? error.message : 'An unexpected server error occurred.';
  let code = error.code || 'REQUEST_FAILED';

  if (error?.name === 'ValidationError' || error?.name === 'CastError') {
    status = 400;
    message = error.name === 'ValidationError' ? 'Request data failed validation.' : 'A supplied identifier is invalid.';
    code = 'VALIDATION_ERROR';
  } else if (error?.code === 11000) {
    status = 409;
    message = 'A record with the supplied value already exists.';
    code = 'CONFLICT';
  } else if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    status = 400;
    message = 'Request body contains invalid JSON.';
    code = 'INVALID_JSON';
  }

  if (status >= 500) {
    const details = { name: error.name || 'Error', status, code };
    if (process.env.NODE_ENV !== 'production') details.message = safeErrorMessage(error);
    console.error('API error:', details);
  }
  response.status(status).json({ error: { code, message } });
}
