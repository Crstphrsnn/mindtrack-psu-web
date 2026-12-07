// Pure policy shared by the MindTrack UI, profile service, and server.
// Counselors see only approved students belonging to their own college
// AND assigned to them. No department is supplied by the browser as authority.
const normalize = value => String(value ?? '').trim().toLowerCase();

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
