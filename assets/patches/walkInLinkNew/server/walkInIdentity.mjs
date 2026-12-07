/** Walk-in to online linking. Never match on name alone. */
export const normalizedWalkInEmail = value => String(value || '').trim().toLowerCase();
export const normalizedWalkInNumber = value => String(value || '').trim().replace(/[\s-]+/g, '').toUpperCase();
export function matchWalkInIdentity(inventory, profile) {
  const providedNumber = normalizedWalkInNumber(inventory?.studentNumber);
  const providedEmail = normalizedWalkInEmail(inventory?.studentEmail);
  if (!providedNumber && !providedEmail) return null;
  const numberMatches = Boolean(providedNumber && providedNumber === normalizedWalkInNumber(profile?.userNumber));
  const emailMatches = Boolean(providedEmail && providedEmail === normalizedWalkInEmail(profile?.email));
  // If both identifiers were entered, mismatches cannot be silently ignored.
  if (providedNumber && providedEmail && !(numberMatches && emailMatches)) return null;
  if (numberMatches && emailMatches) return 'student number and verified email';
  return emailMatches ? 'verified institutional email' : numberMatches ? 'student number' : null;
}
export function safeWalkInPreview(row, id, matchBy = '') {
  const history = Array.isArray(row.sessionHistory) ? row.sessionHistory : [];
  return { id, studentName: String(row.studentName || ''), status: String(row.status || ''),
    createdAt: row.createdAt || '', date: row.date || '', time: row.time || '',
    sessionHistory: history.map(s=>({status:String(s.status||''),date:String(s.date||''),time:String(s.time||''),sessionNumber:Number(s.sessionNumber||0)})),
    matchBy};
}
