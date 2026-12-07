// Gender identity is optional. Keep legacy Male/Female records compatible.
export const GENDER_IDENTITY_OPTIONS = Object.freeze(['Male','Female','Prefer not to say']);
export function validateGenderIdentity(value, other = '') {
  const gender = String(value || '').trim();
  const detail = String(other || '').trim();
  if (gender && !GENDER_IDENTITY_OPTIONS.includes(gender)) throw new Error('Select a valid gender identity, or leave the field blank.');
  return { gender, detail: '' };
}

