// Server-side score-only projection for Super Admin.
// Excludes assessment answers, free-text notes, item responses, recommendations,
// and confidential clinical observations from /api/docs/get and /api/docs/query.
const safeNumber = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
const scoreObject = (value, fields) => {
  if (!value || typeof value !== 'object') return null;
  const result = {};
  for (const field of fields) {
    const numeric = safeNumber(value[field]);
    if (numeric !== null) result[field] = numeric;
  }
  return result;
};
export function adminAssessmentView(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  const instruments = doc.instrumentResults;
  const out = {};
  for (const key of [
    'ownerId','ownerName','department','program','role','assignedCounselorId',
    'createdAt','updatedAt','submittedAt','completedAt','assessedAt',
    'status','priority','severity','reviewed','reviewedByRole'
  ]) {
    if (Object.hasOwn(doc,key)) out[key] = doc[key];
  }
  for (const field of ['score','totalScore']) {
    const numeric=safeNumber(doc[field]);
    if (numeric !== null) out[field]=numeric;
  }
  if (instruments && typeof instruments === 'object') {
    const dass = instruments.dass21;
    out.instrumentResults = {
      who5: scoreObject(instruments.who5,['rawScore','percentageScore']),
      phq9: scoreObject(instruments.phq9,['totalScore']),
      gad7: scoreObject(instruments.gad7,['totalScore']),
      dass21: dass && typeof dass === 'object' ? {
        ...scoreObject(dass,['totalScore']),
        depression: scoreObject(dass.depression,['rawScore','adjustedScore']),
        anxiety: scoreObject(dass.anxiety,['rawScore','adjustedScore']),
        stress: scoreObject(dass.stress,['rawScore','adjustedScore']),
      } : null,
    };
  }
  return out;
}
// Older data can store confidential clinical notes inside a counseling record,
// rather than in counselingNotes/sessionNotes. Do not transmit these to admins
// or students. This is applied at both /api/docs/get and /api/docs/query.
const CONFIDENTIAL_FIELDS = new Set([
  'privateNotes', 'privateSessionNotes', 'counselingNotes', 'sessionNotes',
  'caseHistory', 'sessionSummary', 'counselingSessionSummary',
  'counselorObservation', 'observation', 'recommendations', 'recommendedActions',
  'privateCaseHistory', 'privateObservation', 'privateRecommendations',
]);
export function hideConfidentialNotes(value) {
  if (Array.isArray(value)) return value.map(hideConfidentialNotes);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !CONFIDENTIAL_FIELDS.has(key))
    .map(([key, item]) => [key, hideConfidentialNotes(item)]));
}
export function adminInventoryView(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  // Explicit allowlist. Never expose clinical narrative or session notes.
  const fields = ['studentId','studentName','college','program','age','sex','civilStatus',
    'status','date','time','sessionNumber','createdAt','updatedAt'];
  return Object.fromEntries(fields.filter(key => Object.hasOwn(doc,key)).map(key=>[key,doc[key]]));
}
export function studentAssessmentView(doc) {
  const fields = ['ownerId','ownerName','department','program','role','assignedCounselorId','createdAt','updatedAt','status','reviewed','reviewedByRole','reviewedById','reviewedByName','assessmentVersion','instrumentTitles'];
  const safe = Object.fromEntries(fields.filter(key => Object.hasOwn(doc || {},key)).map(key=>[key,doc[key]]));
  if (doc?.reviewed !== true || doc?.reviewedByRole !== 'counselor' || !doc.status || doc.status === 'For review') return safe;
  for (const key of ['priority','recommendation','counselorRemarks']) if (Object.hasOwn(doc,key)) safe[key]=doc[key];
  const r = doc.instrumentResults || {};
  const allowed = new Set(['Minimal','Minimal / none','Mild','Moderate','Moderately Severe','Moderately severe','Severe','Extremely Severe','Extremely severe','Normal']);
  const label = value => allowed.has(value) ? value : 'Not available';
  safe.instrumentSeverities = {
    who5: typeof r.who5?.belowCutoff === 'boolean' ? (r.who5.belowCutoff ? 'Below well-being cut-off' : 'At or above well-being cut-off') : 'Not available',
    phq9: label(r.phq9?.severity), gad7: label(r.gad7?.severity),
    depression: label(r.dass21?.depression?.severity), anxiety: label(r.dass21?.anxiety?.severity), stress: label(r.dass21?.stress?.severity),
  };
  return safe;
}
export function presentDocumentForUser(user, collection, data) {
  if (user?.role === 'student' && collection === 'assessments') return studentAssessmentView(data);
  if (user?.role === 'super_admin' && collection === 'individualInventory') return adminInventoryView(data);
  if (user?.role === 'super_admin' && collection === 'assessments') return adminAssessmentView(data);
  if (user?.role === 'super_admin' && collection === 'counselingSessions') {
    const safe = ['consultationId','sessionNumber','status','remarks','counselorRemarks'];
    const result = Object.fromEntries(safe.filter(key => Object.hasOwn(data || {},key)).map(key=>[key,data[key]]));
    // Legacy embedded session arrays get the same strict projection.
    if (Array.isArray(data?.sessions)) result.sessions = data.sessions.map(item =>
      Object.fromEntries(['sessionNumber','status','remarks','counselorRemarks']
        .filter(key=>Object.hasOwn(item || {},key)).map(key=>[key,item[key]])));
    return result;
  }
  if (['super_admin', 'student'].includes(user?.role) &&
      ['profiles', 'privateProfiles', 'consultations', 'counselingSessions', 'referrals'].includes(collection)) {
    return hideConfidentialNotes(data);
  }
  // Former counselors may read a case's student-visible history, never embedded
  // clinical notes. Separate counselingNotes and sessionNotes require current assignment.
  if (user?.role === 'counselor' && collection === 'profiles')
    return hideConfidentialNotes(data);
  if (user?.role === 'counselor' && collection === 'consultations' &&
      data?.assignedCounselorId !== user.id) return hideConfidentialNotes(data);
  if (user?.role === 'counselor' && collection === 'counselingSessions')
    return hideConfidentialNotes(data);
  return data;
}
