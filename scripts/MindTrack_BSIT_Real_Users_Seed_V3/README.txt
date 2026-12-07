MindTrack BSIT Real Users Seed V3

Purpose:
- Seeds VALID real CCS-BSIT student accounts only.
- Invalid/incomplete records are skipped, never guessed.
- Existing accounts are skipped.
- All new accounts use MINDTRACK_REAL_STUDENT_TEMP_PASSWORD from .env.
- Do not commit this script: it contains real student personal data.

Current expected result with the supplied data:
- 8 valid records can be created (unless already existing).
- Adrian Manangan is skipped because the supplied emergency number is only 10 digits.
- Michael Esguerra is skipped because the emergency contact person's name is missing.

Required .env values:
MINDTRACK_REAL_STUDENT_SEED_CONFIRM=SEED_REAL_BSIT_STUDENTS
MINDTRACK_REAL_STUDENT_TEMP_PASSWORD=<strong 12-72 byte temporary password>

Run from the MindTrack repo root:
node scripts/seedRealBsitStudents.mjs
