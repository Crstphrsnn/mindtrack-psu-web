import { matchWalkInIdentity, normalizedWalkInNumber } from './walkInIdentity.mjs';
/** Never use a student's name as an identity key. */
export const walkInIsActiveV19 = record => String(record?.status || '').trim().toLowerCase() !== 'terminated';
export function verifiedWalkInMatchV19(record, student, duplicateStudentNumbers = new Set()) {
  const matchBy = matchWalkInIdentity(record, student);
  if (!matchBy) return false;
  if (matchBy === 'student number' && duplicateStudentNumbers.has(normalizedWalkInNumber(record.studentNumber))) return false;
  return true;
}
/** Student preview includes NO confidential counselor narratives. */
export function studentWalkInPreviewV19(record, id) {
  const sessionHistory = Array.isArray(record?.sessionHistory) ? record.sessionHistory : [];
  return {
    id,
    studentName: String(record?.studentName || ''),
    status: String(record?.status || ''),
    date: String(record?.date || ''),
    time: String(record?.time || ''),
    createdAt: String(record?.createdAt || ''),
    sessionHistory: sessionHistory.slice(-120).map(s => ({
      status:String(s?.status || ''), date:String(s?.date || ''),
      time:String(s?.time || ''), sessionNumber:Number(s?.sessionNumber || 0)
    }))
  };
}
