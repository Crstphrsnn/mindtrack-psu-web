// OPTIONAL: authorized PSU test emails only, on a test/staging DB. Never takes over existing accounts.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { pool, transaction, row, saveDoc } from '../server/db.js';
import { collegePrograms } from '../src/config/collegeRoster.js';

const department = process.env.DEMO_DEPARTMENT || 'College of Computing Sciences';
const program = process.env.DEMO_STUDENT_PROGRAM;
const password = String(process.env.DEMO_PASSWORD || '');
if (password.length < 12 || Buffer.byteLength(password) > 72) throw new Error('DEMO_PASSWORD must be a strong 12-72-byte password.');
if (!program || !collegePrograms(department).includes(program)) throw new Error('DEMO_STUDENT_PROGRAM must match one of src/config/collegeRoster.js programs for DEMO_DEPARTMENT.');
const items = [
  {key:'SUPERADMIN',role:'super_admin',name:'MindTrack Demo Super Admin',department:'Guidance and Counseling Office'},
  {key:'COUNSELOR',role:'counselor',name:'MindTrack Demo Counselor',department},
  {key:'TEACHING',role:'teaching',name:'MindTrack Demo Teaching',department},
  {key:'NONTEACHING',role:'non_teaching',name:'MindTrack Demo Non-teaching',department},
  {key:'STUDENT',role:'student',name:'MindTrack Demo Student',department,program},
].map((x,i)=>({...x,email:String(process.env[`DEMO_${x.key}_EMAIL`]||'').toLowerCase().trim(),userNumber:`DEMO-${x.key}-${i+1}`}));
for(const item of items) {
  if(!/^[^\s@]+@psu\.edu\.ph$/i.test(item.email)) throw new Error(`Set DEMO_${item.key}_EMAIL to an authorized PSU test email.`);
  if(item.role==='student'&&!/^\d{2}ln\d{4}_ms@psu\.edu\.ph$/i.test(item.email)) throw new Error('Demo student email must match YYlnNNNN_ms@psu.edu.ph.');
}
if(new Set(items.map(x=>x.email)).size!==items.length) throw new Error('Demo emails must all be different.');
try {
  const hash=await bcrypt.hash(password,12);
  const output=await transaction(async conn=>{
    const result=[];let counselorId='';
    for (const account of items) {
      const [[existing] = []]=await conn.execute('SELECT id FROM accounts WHERE email=?',[account.email]);
      if (existing) throw new Error(`Demo account already exists: ${account.email}. Stop rather than overwrite a real user's account.`);
      const id=randomUUID(),now=new Date().toISOString();
      await conn.execute("INSERT INTO accounts(id,email,password_hash,role,email_verified_at,approval_status) VALUES(?,?,?,?,NOW(3),'Approved')",[id,account.email,hash,account.role]);
      const isStudent=account.role==='student';
      await saveDoc(conn,'profiles',id,{
        name:account.name,email:account.email,role:account.role,department:account.department,program:account.program||'',
        userNumber:account.userNumber,gender:'Male',active:true,disabled:false,approvalStatus:'Approved',approvedAt:now,
        assignedCounselorId:isStudent?counselorId:'',assignedCounselorName:isStudent?'MindTrack Demo Counselor':'',
        assignedCounselorDepartment:isStudent?department:'',createdAt:now,updatedAt:now,
      });
      await saveDoc(conn,'privateProfiles',id,{
        phoneNumber:'09170000000',address:'Authorized demo account',facebookAccount:'',
        contactPersonName:isStudent?'Demo Emergency Contact':'',contactPersonPhone:isStudent?'09180000000':'',updatedAt:now,
      });
      if (account.role==='counselor') {
        counselorId=id;
        const [[other] = []]=await conn.execute('SELECT counselor_id FROM counselor_assignments WHERE active_department=?',[department.toLowerCase()]);
        if(other) throw new Error(`An active counselor already exists for ${department}. Use a separate test database or office.`);
        await conn.execute('INSERT INTO counselor_assignments(counselor_id,department,active_department,active) VALUES(?,?,?,1)',[id,department,department.toLowerCase()]);
        await saveDoc(conn,'counselorDirectory',id,{counselorId:id,name:account.name,email:account.email,department,active:true,approvedAt:now,updatedAt:now});
      }
      result.push(`${account.role}: ${account.email}`);
    }
    return result;
  });
  console.log('Authorized MindTrack test accounts created:\n'+output.join('\n'));
  console.log('The DEMO_PASSWORD environment variable is the initial password for each account. Rotate it before any live use.');
} finally { await pool.end(); }
