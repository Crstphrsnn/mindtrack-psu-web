// Safe, deterministic staging demo account plan. Test emails are NOT real mailboxes.
import { COLLEGE_OPTIONS, collegePrograms } from '../src/config/collegeRoster.js';

const slugs = new Map([
  ['College of Teacher Education', 'cte'],
  ['College of Tourism and Hospitality Management', 'chtm'],
  ['College of Business and Public Administration', 'cbpa'],
  ['College of Industrial Technology', 'cit'],
  ['College of Computing Sciences', 'ccs'],
  ['College of Arts, Sciences and Letters', 'casl'],
]);
const expectedRoles = ['counselor', 'teaching', 'non_teaching', 'student'];
export function makeSixCollegeDemoPlan() {
  if (COLLEGE_OPTIONS.length !== 6 || new Set(COLLEGE_OPTIONS).size !== 6 ||
      COLLEGE_OPTIONS.some(college => !slugs.has(college))) {
    throw new Error('College roster has changed; review before generating demo accounts.');
  }
  return COLLEGE_OPTIONS.map(department => {
    const code = slugs.get(department);
    const programs = collegePrograms(department);
    if (!programs.length) throw new Error(`No student program configured for ${department}.`);
    const existing = code === 'ccs';
    return {
      department, code, program: programs[0],
      accounts: expectedRoles.map(role => {
        const local = role === 'non_teaching' ? 'nonteaching' : role;
        return {
          role,
          email: `${local}${existing ? '' : `.${code}`}@mindtrack.test`,
          name: `MindTrack Demo ${role === 'non_teaching' ? 'Non-teaching' : role.charAt(0).toUpperCase() + role.slice(1)} (${code.toUpperCase()})`,
          userNumber: `STAGING-DEMO-${code.toUpperCase()}-${local.toUpperCase()}`,
          program: role === 'student' ? programs[0] : '',
        };
      }),
    };
  });
}
