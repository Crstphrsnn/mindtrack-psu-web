/**
 * One-time STAGING-only reconciliation of a demo student's latest terminated
 * counseling session with the parent consultation, active lock and held slots.
 * Never changes counseling notes or individual session history.
 */
import { pool } from '../server/db.js';

const CONFIRM = 'RECONCILE_STAGING_DEMO_COUNSELING';
const DEMO_STUDENT = 'student@mindtrack.test';
const DEMO_COUNSELOR = 'counselor@mindtrack.test';
const ACTIVE_CASE_STATUSES = new Set(['Scheduled for counseling','Schedule for counseling','Rescheduled','Follow-up Counseling']);

function parseDoc(value) {
  return typeof value === 'string' ? JSON.parse(value) : value;
}
function isTerminated(status) {
  return String(status || '').trim().toLowerCase() === 'terminated';
}
function displayTime(value) {
  const text = String(value || '').trim();
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(text);
  if (!match) return text;
  const hour = Number(match[1]);
  if (hour > 23) return text;
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? 'AM' : 'PM'}`;
}
function assertStaging() {
  if (process.env.RAILWAY_ENVIRONMENT_NAME !== 'staging') {
    throw new Error('REFUSED: This script is restricted to Railway staging.');
  }
  const value = process.env.DATABASE_URL || process.env.MYSQL_URL || '';
  const parsed = value ? new URL(value) : null;
  if (!parsed || !parsed.hostname.endsWith('.railway.internal')) {
    throw new Error('REFUSED: DATABASE_URL / MYSQL_URL must reference a Railway private MySQL host.');
  }
  if (process.env.MINDTRACK_COUNSELING_RECONCILE_CONFIRM !== CONFIRM) {
    throw new Error(`REFUSED: Set MINDTRACK_COUNSELING_RECONCILE_CONFIRM=${CONFIRM} for this one-time staging deployment.`);
  }
}

assertStaging(); // Check all staging guards BEFORE opening any database connection.
const conn = await pool.getConnection();
try {
  const [[student] = []] = await conn.execute('SELECT id,role,approval_status FROM accounts WHERE email=?', [DEMO_STUDENT]);
  const [[counselor] = []] = await conn.execute('SELECT id,role,approval_status FROM accounts WHERE email=?', [DEMO_COUNSELOR]);
  if (!student || student.role !== 'student' || student.approval_status !== 'Approved' ||
      !counselor || counselor.role !== 'counselor' || counselor.approval_status !== 'Approved') {
    throw new Error('REFUSED: The expected approved staging demo Student and Counselor accounts are missing.');
  }

  await conn.beginTransaction();
  try {
    const [requests] = await conn.execute(
      "SELECT id,data FROM documents WHERE collection='consultations' AND owner_id=? FOR UPDATE", [student.id]
    );
    const candidates = [];
    for (const requestRow of requests) {
      const request = parseDoc(requestRow.data);
      if (request.ownerId !== student.id || request.assignedCounselorId !== counselor.id) continue;
      const [sessions] = await conn.execute(
        "SELECT id,data FROM documents WHERE collection='counselingSessions' AND JSON_UNQUOTE(JSON_EXTRACT(data, '$.consultationId'))=? FOR UPDATE",
        [requestRow.id]
      );
      if (!sessions.length) continue;
      const parsed = sessions.map(row => ({ id: row.id, ...parseDoc(row.data) }))
        .sort((a,b) => Number(a.sessionNumber || 0) - Number(b.sessionNumber || 0));
      const latest = parsed.at(-1);
      if (!isTerminated(latest.status)) continue;
      if (isTerminated(request.status)) continue;
      if (!ACTIVE_CASE_STATUSES.has(String(request.status || '').trim())) {
        throw new Error('REFUSED: Latest session terminated but parent status is unexpected; manual review required.');
      }
      if (parsed.filter(s => Number(s.sessionNumber || 0) === Number(latest.sessionNumber || 0)).length !== 1) {
        throw new Error('REFUSED: Ambiguous latest session number; manual review required.');
      }
      if (!latest.sessionNumber || latest.ownerId !== student.id ||
          latest.consultationId !== requestRow.id ||
          Number(request.lastSessionNumber || 0) > Number(latest.sessionNumber || 0)) {
        throw new Error('REFUSED: Ambiguous latest session number for request ' + requestRow.id);
      }
      candidates.push({ requestId: requestRow.id, request, latest });
    }
    if (candidates.length !== 1) {
      if (candidates.length === 0) {
        await conn.rollback();
        console.log('NO CHANGE: No inconsistent terminated demo counseling case found in staging.');
      } else {
        throw new Error('REFUSED: More than one inconsistent case; requires manual review.');
      }
    } else {
      const { requestId, request, latest } = candidates[0];
      const [lockRows] = await conn.execute(
        "SELECT data FROM documents WHERE collection='counselingActiveLocks' AND id=? FOR UPDATE", [student.id]
      );
      const lock = lockRows.length ? parseDoc(lockRows[0].data) : null;
      if (lock && lock.consultationId !== requestId && lock.active === true) {
        throw new Error('REFUSED: The student has a different active counseling lock.');
      }
      const [slots] = await conn.execute(
        "SELECT id,data FROM documents WHERE collection='counselingScheduleSlots' AND JSON_UNQUOTE(JSON_EXTRACT(data,'$.consultationId'))=? FOR UPDATE",
        [requestId]
      );
      for (const slot of slots) {
        if (parseDoc(slot.data).ownerId !== student.id) {
          throw new Error('REFUSED: Unexpected counseling booking owner.');
        }
      }
      const now = new Date().toISOString();
      const updated = {
        ...request, status: 'Terminated',
        date: latest.date || request.date,
        time: latest.time ? displayTime(latest.time) : request.time,
        updatedAt: now,
      };
      await conn.execute(
        "UPDATE documents SET data=?,version=version+1 WHERE collection='consultations' AND id=?",
        [JSON.stringify(updated), requestId]
      );
      if (lock && lock.consultationId === requestId) {
        await conn.execute(
          "UPDATE documents SET data=?,version=version+1 WHERE collection='counselingActiveLocks' AND id=?",
          [JSON.stringify({ ...lock, active: false, updatedAt: now }), student.id]
        );
      }
      for (const slot of slots) {
        await conn.execute("DELETE FROM documents WHERE collection='counselingScheduleSlots' AND id=?", [slot.id]);
      }
      await conn.commit();
      console.log(`SUCCESS: Reconciled one staging demo case (${requestId}); latest session remains read-only and notes unchanged.`);
      console.log(`New case status: Terminated; archived booking date: ${updated.date}; removed ${slots.length} stale slot(s).`);
    }
  } catch (err) { await conn.rollback(); throw err; }
} finally { conn.release(); await pool.end(); }
