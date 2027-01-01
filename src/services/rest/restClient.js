/**
 * HTTP client for the future Hostinger Node.js API.
 *
 * Used only when VITE_DATA_BACKEND=rest. It provides:
 *   - apiRequest():  JSON requests with the session bearer token attached
 *   - uploadFile():  multipart uploads with progress reporting
 *   - liveQuery():   a subscription that mirrors Firestore's onSnapshot. It fetches
 *                    immediately, then refetches whenever the server pushes an
 *                    "invalidate" event over Server-Sent Events (GET /events), and
 *                    falls back to polling if the event stream is unavailable.
 *
 * The full endpoint contract is documented in docs/HOSTINGER_MIGRATION.md.
 */

import { API_BASE_URL } from '../firebase.js';

const TOKEN_STORAGE_KEY = 'okatana.api.session';
const POLL_INTERVAL_MS = 8000;
const HIDDEN_POLL_INTERVAL_MS = 30000;

let memoryToken = null;
const subscriptions = new Set();
let eventSource = null;
let eventSourceFailed = false;

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function getSessionToken() {
  if (memoryToken) return memoryToken;
  try {
    memoryToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch (error) {
    memoryToken = null;
  }
  return memoryToken;
}

export function setSessionToken(token) {
  memoryToken = token || null;
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch (error) {
    // Storage can be unavailable in private browsing; the in-memory token still works for this tab.
  }
  restartEventStream();
}

function buildUrl(path) {
  const base = API_BASE_URL.replace(/\/+$/, '');
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${base}${suffix}`;
}

export async function apiRequest(method, path, body) {
  const headers = { Accept: 'application/json' };
  const token = getSessionToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(buildUrl(path), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'include'
    });
  } catch (networkError) {
    throw new ApiError('The school server could not be reached. Check your internet connection.', 0, 'network');
  }

  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch (parseError) {
      payload = { message: text };
    }
  }

  if (!response.ok) {
    if (response.status === 401) {
      setSessionToken(null);
    }
    const message = (payload && (payload.message || payload.error)) || `Request failed with status ${response.status}.`;
    throw new ApiError(message, response.status, payload && payload.code);
  }

  if (method !== 'GET') {
    notifyLocalMutation(path);
  }
  return payload;
}

/** Downloads a file (for example an imported timetable PDF) and returns it as a Blob. */
export async function downloadBlob(path) {
  const headers = {};
  const token = getSessionToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(buildUrl(path), { headers, credentials: 'include' });
  } catch (networkError) {
    throw new ApiError('The school server could not be reached. Check your internet connection.', 0, 'network');
  }
  if (!response.ok) {
    throw new ApiError(`Download failed with status ${response.status}.`, response.status);
  }
  return response.blob();
}

export const api = {
  get: (path) => apiRequest('GET', path),
  post: (path, body) => apiRequest('POST', path, body ?? {}),
  put: (path, body) => apiRequest('PUT', path, body ?? {}),
  patch: (path, body) => apiRequest('PATCH', path, body ?? {}),
  delete: (path) => apiRequest('DELETE', path)
};

export function uploadFile(path, file, fields = {}, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    Object.entries(fields).forEach(([key, value]) => form.append(key, value));
    form.append('file', file, file.name);

    const request = new XMLHttpRequest();
    request.open('POST', buildUrl(path));
    const token = getSessionToken();
    if (token) request.setRequestHeader('Authorization', `Bearer ${token}`);
    request.withCredentials = true;

    request.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      let payload = null;
      try {
        payload = JSON.parse(request.responseText);
      } catch (error) {
        payload = null;
      }
      if (request.status >= 200 && request.status < 300 && payload) {
        resolve(payload);
      } else {
        reject(new ApiError((payload && payload.message) || 'Upload failed.', request.status));
      }
    };
    request.onerror = () => reject(new ApiError('Upload failed: the school server could not be reached.', 0, 'network'));
    request.send(form);
  });
}

// ---------------------------------------------------------------------------
// Live queries
// ---------------------------------------------------------------------------

function pathMatches(subscriptionPath, changedPath) {
  const clean = (value) => value.split('?')[0].replace(/\/+$/, '');
  const subscription = clean(subscriptionPath);
  const changed = clean(changedPath);
  return subscription === changed || subscription.startsWith(`${changed}/`) || changed.startsWith(`${subscription}/`) ||
    subscription.split('/')[1] === changed.split('/')[1];
}

function notifyLocalMutation(changedPath) {
  subscriptions.forEach((subscription) => {
    if (pathMatches(subscription.path, changedPath)) {
      subscription.refresh();
    }
  });
}

function restartEventStream() {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  eventSourceFailed = false;
  if (subscriptions.size > 0) {
    openEventStream();
  }
}

function openEventStream() {
  if (eventSource || eventSourceFailed || typeof window === 'undefined' || !('EventSource' in window) || !API_BASE_URL) {
    return;
  }
  const token = getSessionToken();
  const url = buildUrl(`/events${token ? `?token=${encodeURIComponent(token)}` : ''}`);
  try {
    eventSource = new EventSource(url, { withCredentials: true });
  } catch (error) {
    eventSourceFailed = true;
    return;
  }
  eventSource.addEventListener('invalidate', (event) => {
    let changedPath = '';
    try {
      changedPath = JSON.parse(event.data).path || '';
    } catch (error) {
      changedPath = '';
    }
    subscriptions.forEach((subscription) => {
      if (!changedPath || pathMatches(subscription.path, changedPath)) {
        subscription.refresh();
      }
    });
  });
  eventSource.onerror = () => {
    if (eventSource && eventSource.readyState === EventSource.CLOSED) {
      eventSource = null;
      eventSourceFailed = true;
    }
  };
}

/**
 * Subscribes to a GET endpoint. The callback receives the parsed JSON body
 * (optionally passed through `transform`) every time it changes.
 */
export function liveQuery(path, callback, onError, transform = (value) => value) {
  let active = true;
  let lastSerialized = null;
  let timer = null;
  let inFlight = false;

  const subscription = {
    path,
    refresh: async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        const payload = await api.get(path);
        const value = transform(payload);
        const serialized = JSON.stringify(value);
        if (active && serialized !== lastSerialized) {
          lastSerialized = serialized;
          callback(value);
        }
      } catch (error) {
        if (active && onError) onError(error);
      } finally {
        inFlight = false;
      }
    }
  };

  const schedule = () => {
    if (!active) return;
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    const interval = eventSource && !eventSourceFailed ? POLL_INTERVAL_MS * 4 : hidden ? HIDDEN_POLL_INTERVAL_MS : POLL_INTERVAL_MS;
    timer = window.setTimeout(async () => {
      await subscription.refresh();
      schedule();
    }, interval);
  };

  subscriptions.add(subscription);
  openEventStream();
  subscription.refresh();
  schedule();

  return () => {
    active = false;
    subscriptions.delete(subscription);
    if (timer) window.clearTimeout(timer);
    if (subscriptions.size === 0 && eventSource) {
      eventSource.close();
      eventSource = null;
    }
  };
}

export function queryString(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}
