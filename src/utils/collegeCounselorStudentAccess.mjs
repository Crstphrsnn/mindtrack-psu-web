// Pure policy shared by the MindTrack UI, profile service, and server.
// Counselors see only approved students belonging to their own college
// AND assigned to them. No department is supplied by the browser as authority.
const normalize = value => {
  const clean = String(value ?? '').trim().toLowerCase();
  return clean === 'college of hospitality and tourism management'
    ? 'college of tourism and hospitality management' : clean;
};

export function isCollegeCounselorStudent(student, counselor) {
  if (!student || !counselor) return false;
  if (normalize(counselor.role) !== 'counselor') return false;
  if (normalize(student.role) !== 'student') return false;
  if (student.disabled === true || student.disabled === 1) return false;
  if (student.approvalStatus && normalize(student.approvalStatus) !== 'approved') return false;
  const studentCollege = normalize(student.department);
  const counselorCollege = normalize(counselor.department);
  if (!studentCollege || !counselorCollege || studentCollege !== counselorCollege) return false;
  const studentCounselorId = String(student.assignedCounselorId ?? '').trim();
  const counselorId = String(counselor.id ?? '').trim();
  return Boolean(studentCounselorId && counselorId && studentCounselorId === counselorId);
}

/**
 * Use only for Counselor > User Profiles lists.
 * Synthetic demo students remain accessible in assessment/counseling test workflows.
 * Never use this filter for permissions: those use isCollegeCounselorStudent.
 */
export function isRegisteredCollegeStudent(student, counselor) {
  if (!isCollegeCounselorStudent(student, counselor)) return false;
  const email=String(student.email ?? '').trim().toLowerCase();
  // Only real institutional registration records belong on the counselor user list.
  return email.endsWith('@psu.edu.ph');
}

// Explicitly transferred student can be in a different college. The server
// independently validates real transfer evidence before returning profiles.
export function isAssignedOrFormerCounselorStudent(student, counselor) {
  if (!student || !counselor || normalize(student.role) !== 'student' || normalize(counselor.role) !== 'counselor') return false;
  if (student.disabled === true || student.disabled === 1 || (student.approvalStatus && normalize(student.approvalStatus) !== 'approved')) return false;
  const id = String(counselor.id || '');
  const sameCollege = normalize(student.department) === normalize(counselor.department);
  const assigned = student.assignedCounselorId === id && (sameCollege || Boolean(student.lastTransferRequestId));
  const former = Array.isArray(student.previousCounselorIds) && student.previousCounselorIds.includes(id);
  return Boolean(id && (assigned || former));
}

export function isRegisteredAssignedOrFormerStudent(student, counselor) {
  // Keep ordinary seeded demo students out of the directory, but make an
  // exception for an explicitly approved one-time transfer (as used in staging).
  return isAssignedOrFormerCounselorStudent(student,counselor) && (
    String(student.email || '').trim().toLowerCase().endsWith('@psu.edu.ph') ||
    Boolean(student.lastTransferRequestId && student.transferActive === true)
  );
}
