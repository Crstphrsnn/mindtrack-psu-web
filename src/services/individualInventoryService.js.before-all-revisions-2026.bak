import { addDoc, collection, doc, serverTimestamp, updateDoc } from './mysqlData';
import { db } from './mysqlData';
import { requireRole, dispatchMindTrackEvent } from './firebaseData';

export const INVENTORY_TEXT_FIELDS = [
  'studentName', 'address', 'program', 'age', 'sex', 'civilStatus', 'contactNumber',
  'emergencyName', 'emergencyAddress', 'emergencyContact', 'emergencyOccupation',
  'emergencyRelationship', 'caseHistory', 'sessionSummary', 'counselorObservation',
  'recommendations'
];
export const emptyInventoryForm = () => Object.fromEntries(INVENTORY_TEXT_FIELDS.map(key => [key, '']));

function prepareInventory(form) {
  const payload = {};
  for (const field of INVENTORY_TEXT_FIELDS) {
    const value = String(form?.[field] ?? '').trim();
    if (value.length > (['caseHistory','sessionSummary','counselorObservation','recommendations'].includes(field) ? 5000 : 300)) {
      throw new Error(`${field} is too long.`);
    }
    payload[field] = value;
  }
  if (payload.studentName.length < 2) throw new Error('Please enter the student name.');
  if (payload.age && (!/^\d{1,3}$/.test(payload.age) || Number(payload.age) > 120 || Number(payload.age) < 1)) {
    throw new Error('Age must be between 1 and 120.');
  }
  const studentId = String(form?.studentId || '').trim();
  if (studentId.length > 128) throw new Error('Invalid student account selection.');
  return { ...payload, studentId };
}

export async function createIndividualInventory(form) {
  const counselor = await requireRole('counselor');
  const ref = await addDoc(collection(db, 'individualInventory'), {
    ...prepareInventory(form),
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
  // Student links and entry ownership cannot be changed through an update.
  await updateDoc(doc(db, 'individualInventory', recordId), { ...mutable, updatedAt: serverTimestamp() });
  dispatchMindTrackEvent('mindtrack:inventory-changed');
}
