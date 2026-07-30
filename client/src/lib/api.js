/**
 * Thin fetch wrapper. Attaches the bearer token, unwraps JSON, and
 * turns non-2xx responses into thrown Errors carrying the server's
 * own message — so UI code can render `err.message` directly instead
 * of inventing its own copy for every failure.
 */

const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');

const TOKEN_KEY = 'workspace.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(message, status, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const token = tokenStore.get();

  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      signal,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    // A network-level failure is the one case the server can't describe.
    throw new ApiError("Can't reach the server. Is the backend running?", 0);
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : {};

  if (!res.ok) {
    throw new ApiError(data.error || 'Something went wrong.', res.status, data.field);
  }
  return data;
}

export const api = {
  // auth
  checkUsername: (username, signal) =>
    request(`/auth/check-username?username=${encodeURIComponent(username)}`, { signal }),
  signup: (body) => request('/auth/signup', { method: 'POST', body }),
  login: (body) => request('/auth/login', { method: 'POST', body }),
  me: () => request('/auth/me'),

  // projects
  listProjects: () => request('/projects'),
  createProject: (name) => request('/projects', { method: 'POST', body: { name } }),
  getProject: (id) => request(`/projects/${id}`),
  renameProject: (id, name) => request(`/projects/${id}`, { method: 'PATCH', body: { name } }),
  deleteProject: (id) => request(`/projects/${id}`, { method: 'DELETE' }),

  // members
  lookupUser: (projectId, username, signal) =>
    request(`/projects/${projectId}/lookup?username=${encodeURIComponent(username)}`, { signal }),
  invite: (projectId, username, role) =>
    request(`/projects/${projectId}/members`, { method: 'POST', body: { username, role } }),
  removeMember: (projectId, userId) =>
    request(`/projects/${projectId}/members/${userId}`, { method: 'DELETE' }),

  // pages
  getPage: (id) => request(`/pages/${id}`),
  createPage: (projectId, title) => request('/pages', { method: 'POST', body: { projectId, title } }),
  updatePage: (id, body) => request(`/pages/${id}`, { method: 'PATCH', body }),
  deletePage: (id) => request(`/pages/${id}`, { method: 'DELETE' }),
};

export { BASE as API_BASE };
