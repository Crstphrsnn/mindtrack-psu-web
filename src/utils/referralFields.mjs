// Referral categories are the same for Teaching and Non-teaching staff.
export const REFERRAL_NATURE_OPTIONS = Object.freeze([
  'Family', 'Academics', 'Financial', 'Mental', 'Teachers', 'Relationship', 'Others',
]);
export function normalizeReferralNature(category, otherText = '') {
  const selected = String(category || '').trim();
  if (!REFERRAL_NATURE_OPTIONS.includes(selected)) throw new Error('Select a valid Nature of Problem.');
  const details = String(otherText || '').trim();
  if (selected === 'Others' && (details.length < 3 || details.length > 250)) {
    throw new Error('Specify the other nature of problem (3–250 characters).');
  }
  return { category: selected, other: selected === 'Others' ? details : '', display: selected === 'Others' ? `Others: ${details}` : selected };
}
export function validateReferralReason(reason) {
  const text = String(reason || '').trim();
  if (text.length < 3 || text.length > 3000) throw new Error('Reason for Referral must be 3–3000 characters.');
  return text;
}

// Preserve historical reasons without inventing a missing referral slip.
export function referralSlipForDisplay(referral) {
  if (!referral || typeof referral !== 'object') return null;
  const slip = referral.slip && typeof referral.slip === 'object' && !Array.isArray(referral.slip) ? referral.slip : null;
  const text = value => typeof value === 'string' ? value.trim() : '';
  const reasonForReferral = text(slip?.reasonForReferral) || text(referral.reason);
  return slip ? {...slip, reasonForReferral, legacySlip:false} : {reasonForReferral, legacySlip:true};
}

// Final referral statuses cannot be reopened by a counselor.
export function isFinalReferralStatus(status) {
  return ['completed', 'did not show up'].includes(String(status ?? '').trim().toLowerCase().replace(/\s+/g, ' '));
}
