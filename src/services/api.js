// All application data is now served by MindTrack's own MySQL-backed API.
// Credentials are kept in an HttpOnly server cookie, never in localStorage.
export async function api(path, { method = 'GET', body, ...options } = {}) {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Server returned ${response.status}`);
    error.code = data.code || 'api/error';
    error.status = response.status;
    throw error;
  }
  return data;
}
