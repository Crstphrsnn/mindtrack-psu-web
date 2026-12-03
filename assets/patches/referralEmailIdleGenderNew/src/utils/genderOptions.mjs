// Gender identity is optional. Keep legacy Male/Female records compatible.
export const GENDER_IDENTITY_OPTIONS = Object.freeze(['Male','Female','Non-binary','Self-describe','Prefer not to say']);
export function validateGenderIdentity(value, other = '') {
  const gender = String(value || '').trim();
  const detail = String(other || '').trim();
  if (gender && !GENDER_IDENTITY_OPTIONS.includes(gender)) throw new Error('Select a valid gender identity, or leave the field blank.');
  if (gender === 'Self-describe' && (detail.length < 2 || detail.length > 80)) {
    throw new Error('Please describe your gender identity (2–80 characters), or choose Prefer not to say.');
  }
  return { gender, detail: gender === 'Self-describe' ? detail : '' };
}
