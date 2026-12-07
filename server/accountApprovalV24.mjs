import { presentDocumentForUser } from './adminAssessmentView.js';

// The authentication account (not JSON profile data) owns the ID and approval state.
export const ACTIVE_ACCOUNT_ROWS_SQL = `SELECT a.id AS account_id, a.email, a.role,
  a.approval_status, a.disabled, a.email_verified_at, a.created_at, d.id AS profile_id, d.data AS profile_data
  FROM accounts a LEFT JOIN documents d ON d.collection='profiles' AND d.id=a.id
  WHERE a.disabled=0 AND a.approval_status IN ('Pending approval','Approved')
  ORDER BY a.created_at DESC, a.id`;
export const ORPHAN_PROFILE_COUNT_SQL = `SELECT COUNT(*) AS count FROM documents d
  LEFT JOIN accounts a ON a.id=d.id WHERE d.collection='profiles' AND a.id IS NULL`;

export function profileIdentityIssue(account, profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return 'missingProfile';
  const email = String(profile.email || '').trim().toLowerCase();
  const role = String(profile.role || '').trim().toLowerCase();
  if ((email && email !== String(account.email || '').trim().toLowerCase()) ||
      (role && role !== String(account.role || '').trim().toLowerCase())) return 'identityMismatch';
  return '';
}

export function projectActiveAccountRows(rawRows, orphanProfiles = 0) {
  const issues = { orphanProfiles: Number(orphanProfiles) || 0, missingProfile: 0, identityMismatch: 0 };
  const rows = [];
  for (const a of rawRows) {
    // Defense in depth for callers other than the SQL endpoint.
    if (Number(a.disabled) || !['Pending approval','Approved'].includes(a.approval_status)) continue;
    let profile = null;
    if (a.profile_id) {
      try { profile = typeof a.profile_data === 'string' ? JSON.parse(a.profile_data) : a.profile_data; } catch { /* report inconsistent record */ }
    }
    const issue = profileIdentityIssue(a, profile);
    if (issue) { issues[issue]++; continue; }
    const safe = presentDocumentForUser({role:'super_admin'}, 'profiles', profile);
    const fields = ['name','department','departmentId','program','userNumber','gender','assignedCounselorId',
      'assignedCounselorName','assignedCounselorDepartment','transferActive','previousCounselorIds','lastTransferRequestId',
      'active','createdAt','updatedAt','approvedAt','approvedBy'];
    const publicProfile = Object.fromEntries(fields.filter(key => Object.hasOwn(safe,key)).map(key => [key,safe[key]]));
    rows.push({ ...publicProfile, id: String(a.account_id), email: a.email, role: a.role,
      approvalStatus: a.approval_status, disabled: false, emailVerified: Boolean(a.email_verified_at),
      createdAt: a.created_at instanceof Date ? a.created_at.toISOString() : a.created_at || safe.createdAt || null });
  }
  return { rows, issues };
}

export async function listActiveAdminAccounts(conn) {
  const [rawRows] = await conn.execute(ACTIVE_ACCOUNT_ROWS_SQL);
  const [[orphan]] = await conn.execute(ORPHAN_PROFILE_COUNT_SQL);
  return projectActiveAccountRows(rawRows, orphan?.count);
}
