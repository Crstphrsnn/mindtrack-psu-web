// Keep notification navigation aligned with the existing active/history split.
export const walkInStatusPath = status => String(status ?? '').trim().toLowerCase() === 'terminated'
  ? '/history' : '/consultations';

export async function resolveWalkInNotificationTarget(notification, loadRecords) {
  // An older notification may refer to a case that has since changed status.
  // Use the latest student-owned preview when available, otherwise the saved target.
  const fallback = notification?.targetPath === '/history' ? '/history' : '/consultations';
  try {
    const data = await loadRecords();
    const record = Array.isArray(data?.records) && data.records.find(item => item.id === notification?.sourceId);
    return record ? walkInStatusPath(record.status) : fallback;
  } catch {
    return fallback;
  }
}
