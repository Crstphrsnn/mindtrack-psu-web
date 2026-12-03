// Aggregate MindTrack reporting metrics without sending individual case records to browsers.
// Only pass rows already authorized by the server. This module has no database access.
const label = (value, fallback = "Not specified") => {
  const clean = String(value ?? "").trim().slice(0, 120);
  return clean || fallback;
};
const countBy = (items, field, dimension) => {
  const counts = new Map();
  for (const item of items) {
    const key = label(field(item));
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts].map(([value, count]) => ({ dimension, label: value, count }));
};
const add = (map, key, initialize, update) => {
  if (!map.has(key)) map.set(key, initialize());
  update(map.get(key));
};
const severityValues = new Set(["Minimal / none", "Mild", "Moderate", "Moderately severe", "Severe", "Extremely Severe"]);
const mapSeverity = value => {
  const normalized = label(value, "").toLowerCase();
  if (["minimal", "minimal / none", "minimal/none", "none", "normal", "no symptoms"].includes(normalized)) return "Minimal / none";
  if (["mild"].includes(normalized)) return "Mild";
  if (["moderate"].includes(normalized)) return "Moderate";
  if (["moderately severe", "moderately-severe"].includes(normalized)) return "Moderately severe";
  if (["severe"].includes(normalized)) return "Severe";
  if (["extremely severe", "extremely-severe"].includes(normalized)) return "Extremely Severe";
  return severityValues.has(value) ? value : "Unclassified";
};
const roleLabel = value => ({ student: "Student", teaching: "Teaching", faculty: "Teaching", non_teaching: "Non-teaching", personnel: "Non-teaching" })[String(value || "").toLowerCase()] || "Not specified";
const profileFor = (profiles, ownerId) => profiles?.[ownerId] || {};
const profileSex = (profiles, item) => {
  const p = profileFor(profiles, item.ownerId);
  const sex = label(p.sex || p.gender || item.sex || item.gender, "").toLowerCase();
  return sex === "male" ? "Male" : sex === "female" ? "Female" : "Not specified";
};
const profileDepartment = (profiles, item) => label(item.department || item.college || profileFor(profiles, item.ownerId).department);
const profileProgram = (profiles, item) => label(item.program || profileFor(profiles, item.ownerId).program, "No program / N/A");
const ageCategory = value => {
  if (value === "" || value === undefined || value === null) return "Not specified";
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 120) return "Not specified";
  if (n < 18) return "Under 18";
  if (n <= 20) return "18–20";
  if (n <= 23) return "21–23";
  if (n <= 26) return "24–26";
  return "27 and above";
};
const manilaMonth = dateValue => {
  if (!dateValue) return "Not specified";
  const date = new Date(dateValue);
  if (!Number.isFinite(date.getTime())) return "Not specified";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", month: "2-digit", year: "numeric" }).formatToParts(date);
  const month = parts.find(part => part.type === "month")?.value;
  const year = parts.find(part => part.type === "year")?.value;
  return year && month ? `${year}-${month}` : "Not specified";
};
const scheduled = item => ["scheduled for counseling", "schedule for counseling", "rescheduled"].includes(label(item.status, "").toLowerCase());

export function buildReportAnalyticsV18({ assessments = [], consultations = [], referrals = [], transfers = [], inventory = [], profilesById = {} } = {}) {
  const assessmentBreakdown = [];
  for (const [dimension, labeler] of Object.entries({
    college: row => profileDepartment(profilesById, row),
    program: row => profileProgram(profilesById, row),
    userType: row => roleLabel(row.role || profileFor(profilesById, row.ownerId).role),
    sex: row => profileSex(profilesById, row),
  })) {
    const totals = new Map();
    for (const row of assessments) {
      const group = label(labeler(row));
      const severity = mapSeverity(row.priority || row.severity);
      const key = JSON.stringify([group, severity]);
      add(totals, key, () => ({ dimension, label: group, priority: severity, count: 0 }), entry => { entry.count += 1; });
    }
    assessmentBreakdown.push(...totals.values());
  }

  const counselingBreakdown = [];
  for (const [dimension, labeler] of Object.entries({
    college: row => profileDepartment(profilesById, row),
    program: row => profileProgram(profilesById, row),
    userType: row => roleLabel(row.role || profileFor(profilesById, row.ownerId).role),
    sex: row => profileSex(profilesById, row),
  })) {
    const totals = new Map();
    for (const row of consultations) {
      const group = label(labeler(row));
      add(totals, group, () => ({ dimension, label: group, requests: 0, scheduledSessions: 0 }), entry => {
        entry.requests += 1;
        if (scheduled(row)) entry.scheduledSessions += 1;
      });
    }
    counselingBreakdown.push(...totals.values());
  }

  const referralBreakdown = [
    ...countBy(referrals, row => row.status || "Received", "status"),
    ...countBy(referrals, row => row.urgency, "urgency"),
    ...countBy(referrals, row => manilaMonth(row.createdAt || row.submittedAt), "month"),
  ];
  const referralDemographics = [
    ...countBy(referrals, row => row.yearLevel, "yearLevel"),
    ...countBy(referrals, row => row.department || row.college, "college"),
    ...countBy(referrals, row => row.program, "program"),
    ...countBy(referrals, row => ageCategory(row.age), "ageGroup"),
  ];

  return {
    assessmentTotal: assessments.length,
    counselingTotal: consultations.length,
    scheduledTotal: consultations.filter(scheduled).length,
    referralTotal: referrals.length,
    transferTotal: transfers.length,
    inventoryTotal: inventory.length,
    inventoryBreakdown: countBy(inventory, row => row.status || "Pending approval", "status").map(({ label, count }) => ({ label, count })),
    transferBreakdown: countBy(transfers, row => row.status || "Not specified", "status").map(({ label, count }) => ({ label, count })),
    referralDemographics,
    assessmentBreakdown,
    counselingBreakdown,
    referralBreakdown,
  };
}
