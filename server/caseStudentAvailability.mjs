import { approved, requireAccess } from './security.js';
import { normalizeVacantSlots } from '../src/utils/studentAvailability.mjs';

// Case-specific read: the preferred counselor can differ from the student's
// profile counselor. Never accept a student ID from the requesting client.
export async function readCaseStudentAvailability({ user, consultationId, lookup }) {
  requireAccess(approved(user) && user.role === 'counselor');
  const consultation = (await lookup('consultations', consultationId))?.data;
  requireAccess(consultation?.assignedCounselorId === user.id && Boolean(consultation?.ownerId));
  requireAccess(!['terminated', 'cancelled', 'canceled', 'concluded'].includes(String(consultation.status || '').trim().toLowerCase()));
  const availability = (await lookup('studentVacantSlots', consultation.ownerId))?.data;
  return normalizeVacantSlots(availability?.slots || []);
}
