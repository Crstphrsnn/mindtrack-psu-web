import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {isRegisteredCollegeStudent,isCollegeCounselorStudent,isRegisteredAssignedOrFormerStudent} from '../src/utils/collegeCounselorStudentAccess.mjs';
const colleges = ['College of Teacher Education','College of Hospitality and Tourism Management','College of Business and Public Administration','College of Industrial Technology','College of Computing Sciences','College of Arts, Sciences and Letters'];
const slugs = ['cte','chtm','cbpa','cit','ccs','casl'];
for(let i=0;i<colleges.length;i++) {
  test(`${slugs[i]}: registered PSU student is shown, seeded demo is not`,()=>{
    const counselor={id:`c${i}`,role:'counselor',department:colleges[i]};
    const base={id:`s${i}`,role:'student',department:colleges[i],approvalStatus:'Approved',assignedCounselorId:`c${i}`};
    assert.equal(isRegisteredCollegeStudent({...base,email:`test${i}@psu.edu.ph`},counselor),true);
    const seed=slugs[i]==='ccs'?'student@mindtrack.test':`student.${slugs[i]}@mindtrack.test`;
    assert.equal(isRegisteredCollegeStudent({...base,email:seed},counselor),false);
    assert.equal(isCollegeCounselorStudent({...base,email:seed},counselor),true,'synthetic account remains authorized for other demo case workflows');
    assert.equal(isRegisteredCollegeStudent({...base,email:`test${i}@psu.edu.ph`,assignedCounselorId:'other'},counselor),false);
    assert.equal(isRegisteredCollegeStudent({...base,email:`test${i}@psu.edu.ph`,department:colleges[(i+1)%6]},counselor),false);
    assert.equal(isRegisteredCollegeStudent({...base,email:`test${i}@psu.edu.ph`,role:'counselor'},counselor),false);
  });
}
test('not-yet-approved and other fake domains do not appear',()=>{
 const c={id:'c1',role:'counselor',department:colleges[0]};
 const s={id:'s1',role:'student',department:colleges[0],assignedCounselorId:'c1',approvalStatus:'Approved',email:'student@psu.edu.ph'};
 assert.equal(isRegisteredCollegeStudent({...s,approvalStatus:'Pending approval'},c),false);
 assert.equal(isRegisteredCollegeStudent({...s,disabled:true},c),false);
 assert.equal(isRegisteredCollegeStudent({...s,email:'student@gmail.com'},c),false);
});
test('user list and service apply registered-only filter, security stays unchanged',()=>{
 const app=fs.readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 const service=fs.readFileSync(new URL('../src/services/profileService.js',import.meta.url),'utf8');
 const security=fs.readFileSync(new URL('../server/security.js',import.meta.url),'utf8');
 assert.match(app,/isSuperAdmin \|\| isRegisteredAssignedOrFormerStudent\(account, currentUser\)/);
 assert.match(service,/isRegisteredAssignedOrFormerStudent\(row, self\)/);
 assert.match(security,/collegeStudentAssignedToMe/);
});
