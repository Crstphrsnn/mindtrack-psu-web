import { isTerminatedWalkIn, WALK_IN_NOTE_FIELDS, isNewWalkInFollowUp } from '../utils/walkInSessionsV57.mjs';
import { inventoryTransition } from '../utils/inventoryStatus.mjs';
import { api } from './api';
import { addDoc, collection, doc, serverTimestamp, runTransaction, updateDoc } from './mysqlData';
import { db } from './mysqlData';
import { requireRole, dispatchMindTrackEvent } from './firebaseData';

export const INVENTORY_TEXT_FIELDS = [
  'studentNumber', 'studentEmail', 'studentName', 'address', 'college', 'program', 'age', 'sex', 'civilStatus', 'contactNumber',
  'emergencyName', 'emergencyAddress', 'emergencyContact', 'emergencyOccupation',
  'emergencyRelationship', 'counselorRemarks', 'caseHistory', 'sessionSummary', 'counselorObservation',
  'recommendations'
];
export const emptyInventoryForm = () => Object.fromEntries(INVENTORY_TEXT_FIELDS.map(key => [key, '']));

function prepareInventory(form) {
  const payload = {};
  for (const field of INVENTORY_TEXT_FIELDS) {
    const value = String(form?.[field] ?? '').trim();
    if (value.length > (['counselorRemarks','caseHistory','sessionSummary','counselorObservation','recommendations'].includes(field) ? 5000 : 300)) {
      throw new Error(`${field} is too long.`);
    }
    payload[field] = value;
  }
  if (payload.studentName.length < 2) throw new Error('Please enter the student name.');
  if (payload.age && (!/^\d{1,3}$/.test(payload.age) || Number(payload.age) > 120 || Number(payload.age) < 1)) {
    throw new Error('Age must be between 1 and 120.');
  }
  if (payload.studentEmail && !/^[^\s@]+@psu\.edu\.ph$/i.test(payload.studentEmail)) throw new Error('Use the PSU institutional email.');
  if (payload.studentNumber && !/^[A-Za-z0-9\s-]{3,60}$/.test(payload.studentNumber)) throw new Error('Enter a valid student number.');
  const studentId = String(form?.studentId || '').trim();
  if (studentId.length > 128) throw new Error('Invalid student account selection.');
  return { ...payload, studentId };
}

export async function createIndividualInventory(form) {
  const counselor = await requireRole('counselor');
  const ref = await addDoc(collection(db, 'individualInventory'), {
    ...prepareInventory(form),
    ...inventoryTransition(null,form),
    createdById: counselor.id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  dispatchMindTrackEvent('mindtrack:inventory-changed');
  return ref.id;
}

export async function updateIndividualInventory(recordId, form) {
  await requireRole('counselor');
  if (!recordId) throw new Error('Select an inventory entry.');
  const { studentId: _studentId, ...mutable } = prepareInventory(form);
  // Read and validate the current record inside an optimistic transaction. Linked
  // student and counselor ownership are immutable, enforced again on the server.
  const ref = doc(db,'individualInventory',recordId);
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Inventory entry no longer exists.');
    const before = snap.data();
    // An editor opened before another counselor update must not overwrite the new session.
    if (form.updatedAt && before.updatedAt!==form.updatedAt) throw new Error('This entry has changed. Reopen it before saving.');
    if (isTerminatedWalkIn(before)) {
      if (form.status!==before.status) throw new Error('Terminated counseling sessions are read-only.');
      // Personal details can still be corrected for verified account linking. Clinical fields stay untouched.
      for (const key of WALK_IN_NOTE_FIELDS) delete mutable[key];
      tx.update(ref,{...mutable,updatedAt:serverTimestamp()});
      return;
    }
    if (isNewWalkInFollowUp(before,form) && form.previousSessionDraft && WALK_IN_NOTE_FIELDS.some(key=>String(form.previousSessionDraft[key]||'').trim()!==String(before[key]||'').trim())) {
      throw new Error('Save the changed notes for the current session before starting the next follow-up. Restore its original schedule, save, then reopen the entry.');
    }
    const lifecycle = inventoryTransition(before, form);
    tx.update(ref, { ...mutable, ...lifecycle, updatedAt: serverTimestamp() });
  });
  dispatchMindTrackEvent('mindtrack:inventory-changed');
}

// Previews have NO confidential narrative fields; server verifies current assignment.
export async function listWalkInLinks(studentId,consultationId) {
  const params=new URLSearchParams({studentId,consultationId});
  return api(`/walkin/links?${params.toString()}`);
}
export async function linkWalkInToOnline({studentId,consultationId,inventoryId}) {
  const result=await api('/walkin/link',{method:'POST',body:{studentId,consultationId,inventoryId}});
  dispatchMindTrackEvent('mindtrack:inventory-changed');
  return result;
}
