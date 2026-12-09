const collegeCodes = {
  "college of computing sciences": "CCS",
  "college of teacher education": "CTE",
  "college of education": "CTE",
  "college of business and public administration": "CBPA",
  "college of industrial technology": "CIT",
  "college of tourism and hospitality management": "CTHM",
  "college of hospitality and tourism management": "CTHM",
  "college of arts, sciences and letters": "CASL",
};
export function preferredCounselorLabel(counselor = {}) {
  const department = String(counselor.department || "").trim();
  const college = collegeCodes[department.toLowerCase()] || department || "Guidance Office";
  const name = String(counselor.name || counselor.counselorName || "").trim() || "Guidance Counselor";
  return `${college} (${name})`;
}
