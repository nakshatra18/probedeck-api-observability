import axios from 'axios';

let csrfToken = '';
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const http = axios.create({
  baseURL: `${API_BASE_URL}/api`,
  withCredentials: true,
  headers: { Accept: 'application/json' },
});

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function setCsrfToken(value) { csrfToken = value || ''; }

export async function apiRequest(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) headers['X-CSRF-Token'] = csrfToken;
  try {
    const response = await http.request({
      ...options,
      url: path,
      method,
      headers,
      data: options.body,
    });
    return response.status === 204 ? null : response.data;
  } catch (reason) {
    if (reason?.response) {
      const payload = reason.response.data;
      throw new ApiError(payload?.error?.message || 'The request could not be completed.', reason.response.status, payload?.error?.code);
    }
    throw new ApiError(reason?.message || 'The API could not be reached.', 0, 'NETWORK_ERROR');
  }
}

export const api = {
  get: (path, options) => apiRequest(path, options),
  post: (path, body) => apiRequest(path, { method: 'POST', body }),
  put: (path, body) => apiRequest(path, { method: 'PUT', body }),
  patch: (path, body) => apiRequest(path, { method: 'PATCH', body }),
  delete: (path) => apiRequest(path, { method: 'DELETE' }),
};
