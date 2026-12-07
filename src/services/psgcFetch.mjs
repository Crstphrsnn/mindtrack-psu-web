const PSGC_API = 'https://psgc.cloud/api/v2';

// Retry transient failures once; do not retry permanent 4xx errors.
// Bound each attempt so the registration form cannot remain loading forever.
export async function fetchPsgcItems(path, { fetchImpl = globalThis.fetch, timeoutMs = 8000, pause = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(`${PSGC_API}${path}`, { signal: controller.signal });
      if (!response.ok) {
        const error = new Error('Unable to load Philippine address data.');
        error.permanent = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429;
        throw error;
      }
      const result = await response.json();
      if (Array.isArray(result)) return result;
      if (Array.isArray(result?.data)) return result.data;
      throw new Error('Invalid Philippine address data.');
    } catch (error) {
      if (error.permanent || attempt === 1) throw new Error('Unable to load Philippine address data. Please try again.');
    } finally {
      clearTimeout(timer);
    }
    await pause(500);
  }
}
