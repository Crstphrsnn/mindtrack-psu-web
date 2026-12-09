// One calendar month, with end-of-month clamping (UTC, consistent across client/server).
function millis(value) {
  if (value == null || value === "") return NaN;
  return new Date(value).getTime();
}
export function addAssessmentMonth(value) {
  const start = new Date(millis(value));
  if (!Number.isFinite(start.getTime())) return NaN;
  const day = start.getUTCDate();
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() + 1);
  const last = new Date(start);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  start.setUTCDate(Math.min(day, last.getUTCDate()));
  return start.getTime();
}
export function assessmentNextEligibleMillis(lock) {
  const minimum = addAssessmentMonth(lock?.concludedAt || lock?.updatedAt);
  const explicit = millis(lock?.nextEligibleAt);
  if (Number.isFinite(minimum)) return Number.isFinite(explicit) ? Math.max(minimum, explicit) : minimum;
  return explicit;
}
