import { dbInit, pool } from '../server/db.js';
try { await dbInit(); console.log('MindTrack MySQL schema is ready.'); }
finally { await pool.end(); }
