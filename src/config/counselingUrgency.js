export const COUNSELING_CONCERNS = [
  { value: "Academic concern", urgency: "Standard", roleConflictRelevant: true },
  { value: "Teacher/school concern", urgency: "Standard", roleConflictRelevant: true },
  { value: "Peer/friends concern", urgency: "Standard" },
  { value: "Anxiety or stress", urgency: "Standard" },
  { value: "Family concern", urgency: "Standard" },
  { value: "Workplace concern", urgency: "Standard" },
  { value: "Financial concern", urgency: "Standard" },
  { value: "Immediate personal safety concern", urgency: "Urgent" },
  { value: "Self harm thoughts/behavior", urgency: "Urgent" },
  { value: "Bullying", urgency: "Urgent" },
  { value: "Cyberbullying", urgency: "Urgent" },
  { value: "Physical Abuse", urgency: "Urgent" },
  { value: "Sexual assault", urgency: "Urgent" },
  { value: "Sexual Harassment", urgency: "Urgent" },
  { value: "Threats", urgency: "Urgent" },
  { value: "Other", urgency: "Standard" },
];

const URGENT_VALUES = new Set(
  [...COUNSELING_CONCERNS.filter(item => item.urgency === "Urgent").map(item => item.value),
    // Historical requests keep their original safety priority. These are not selectable.
    "Suicidal thoughts", "Rape or Sexual Assault", "Sexual Abuse", "Family Violence",
    "Severe Bullying or Cyberbullying", "Stalking or Persistent Harassment"]
);

export const COUNSELING_URGENCY_LEGEND = [
  {
    level: "Urgent",
    color: "#dc2626",
    description: "Safety-related concern that should be reviewed first by the counselor.",
  },
  {
    level: "Standard",
    color: "#16a34a",
    description: "Regular counseling concern reviewed through the normal request queue.",
  },
];

export function counselingUrgencyForConcern(value) {
  return URGENT_VALUES.has(String(value || "").trim()) ? "Urgent" : "Standard";
}

export function counselingUrgencyRank(levelOrConcern) {
  const normalized = String(levelOrConcern || "").trim();
  const level = normalized === "Urgent" || normalized === "Standard"
    ? normalized
    : counselingUrgencyForConcern(normalized);
  return level === "Urgent" ? 2 : 1;
}

export function isRoleConflictRelevantConcern(value) {
  return ["Academic concern", "Teacher/school concern", "Academic or teacher-related concern"].includes(String(value || "").trim());
}

export function concernOptionLabel(value) {
  const urgency = counselingUrgencyForConcern(value);
  return urgency === "Urgent" ? `${value} — Urgent` : value;
}

// Presentation only; database values, sorting, CSS and notification rules stay unchanged.
export function counselingUrgencyLabel(level) {
  return level === "Urgent" ? "For urgent counseling" : "For counseling";
}
