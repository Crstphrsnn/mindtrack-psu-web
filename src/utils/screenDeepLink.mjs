// Only opaque record IDs and view names are stored in the URL. The backend
// remains the sole source of case data and enforces counselor/role permissions.
export function readScreenId(search, key) {
  const value = new URLSearchParams(search || '').get(key) || '';
  return value.length <= 240 && !/[\\/\u0000-\u001f]/.test(value) ? value : '';
}

export function screenRouteWithParams(location, updates) {
  const params = new URLSearchParams(location?.search || '');
  for (const [key, raw] of Object.entries(updates || {})) {
    const value = String(raw ?? '');
    if (value) params.set(key, value);
    else params.delete(key);
  }
  const query = params.toString();
  return {
    pathname: location?.pathname || '/dashboard',
    search: query ? `?${query}` : '',
    hash: location?.hash || ''
  };
}
