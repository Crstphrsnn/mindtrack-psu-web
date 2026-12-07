export const COUNSELING_CONCERNS = [
  { value: "Academic or teacher-related concern", urgency: "Standard", roleConflictRelevant: true },
  { value: "Anxiety or stress", urgency: "Standard" },
  { value: "Family concern", urgency: "Standard" },
  { value: "Workplace concern", urgency: "Standard" },
  { value: "Financial concern", urgency: "Standard" },
  { value: "Immediate personal safety concern", urgency: "Urgent" },
  { value: "Suicidal thoughts", urgency: "Urgent" },
  { value: "Bullying", urgency: "Urgent" },
  { value: "Cyberbullying", urgency: "Urgent" },
  { value: "Physical Abuse", urgency: "Urgent" },
  { value: "Sexual Abuse", urgency: "Urgent" },
  { value: "Rape or Sexual Assault", urgency: "Urgent" },
  { value: "Family Violence", urgency: "Urgent" },
  { value: "Sexual Harassment", urgency: "Urgent" },
  { value: "Threats", urgency: "Urgent" },
  { value: "Severe Bullying or Cyberbullying", urgency: "Urgent" },
  { value: "Stalking or Persistent Harassment", urgency: "Urgent" },
  { value: "Other", urgency: "Standard" },
];

const URGENT_VALUES = new Set(
  COUNSELING_CONCERNS.filter(item => item.urgency === "Urgent").map(item => item.value)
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
  return String(value || "").trim() === "Academic or teacher-related concern";
}

export function concernOptionLabel(value) {
  const urgency = counselingUrgencyForConcern(value);
  return urgency === "Urgent" ? `${value} — Urgent` : value;
}
