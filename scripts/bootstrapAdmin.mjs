// Trusted CLI only. Run AFTER npm run db:init. NEVER expose this in the web UI.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { pool, transaction, row, saveDoc } from '../server/db.js';

const email=String(process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
const password=String(process.env.BOOTSTRAP_ADMIN_PASSWORD || '');
const name=String(process.env.BOOTSTRAP_ADMIN_NAME || 'MindTrack Super Admin').trim();
if (!/^[^\s@]+@psu\.edu\.ph$/i.test(email)) throw new Error('Set BOOTSTRAP_ADMIN_EMAIL to your AUTHORIZED PSU admin email.');
if (password.length<12 || Buffer.byteLength(password)>72) throw new Error('Set BOOTSTRAP_ADMIN_PASSWORD to a strong 12-72-byte password.');
try {
  const id=randomUUID(), hash=await bcrypt.hash(password,12);
  await transaction(async conn=>{
    const [[existing] = []]=await conn.execute('SELECT id FROM accounts WHERE email=?',[email]);
    if(existing) throw new Error('This email already exists. Bootstrap will not overwrite an existing account.');
    await conn.execute("INSERT INTO accounts(id,email,password_hash,role,approval_status,email_verified_at) VALUES(?,?,?,'super_admin','Approved',NOW(3))",[id,email,hash]);
    const now=new Date().toISOString();
    await saveDoc(conn,'profiles',id,{
      name,email,role:'super_admin',department:'Guidance and Counseling Office',program:'',gender:'Male',
      active:true,disabled:false,approvalStatus:'Approved',approvedAt:now,approvedBy:'secure-bootstrap',createdAt:now,updatedAt:now,
    });
  });
  console.log(`First Super Admin created for ${email}. Keep the bootstrap password private.`);
} finally { await pool.end(); }
