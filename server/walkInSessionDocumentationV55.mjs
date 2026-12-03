import { isTerminatedWalkIn, legacyWalkInBaseline } from '../src/utils/walkInSessionsV57.mjs';
// Store private documentation separately from the immutable status event history.
// Historical notes are not fabricated for records created before V55.
const fields=['counselorRemarks','caseHistory','sessionSummary','counselorObservation','recommendations'];
const snapshot = (record, counselorId) => ({...Object.fromEntries(fields.map(k=>[k,typeof record?.[k]==='string'?record[k]:''])),counselorId});
export function captureWalkInSessionDocumentation(before, after, counselorId) {
  const oldHistory=Array.isArray(before?.sessionHistory)?before.sessionHistory:[];
  const history=Array.isArray(after?.sessionHistory)?after.sessionHistory:[];
  const saved={...(before?.sessionDocumentation || {})};
  if (isTerminatedWalkIn(before) || !history.length) return saved;
  if (legacyWalkInBaseline(before,after?.status) && history.length===2) saved[0]=snapshot(before,null);
  // Freeze the previously current event before advancing. Never infer older notes.
  if (oldHistory.length && history.length>oldHistory.length && !Object.hasOwn(saved,oldHistory.length-1))
    saved[oldHistory.length-1]=snapshot(before,before?.sessionDocumentation?.[oldHistory.length-1]?.counselorId || null);
  saved[history.length-1]=snapshot(after,counselorId);
  return saved;
}
