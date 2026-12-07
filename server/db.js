import 'dotenv/config';
import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';

const databaseUri = process.env.DATABASE_URL || process.env.MYSQL_URL;
const parsed = databaseUri ? new URL(databaseUri) : null;
const config = parsed
  ? { host: parsed.hostname, port: Number(parsed.port || 3306), user: decodeURIComponent(parsed.username), password: decodeURIComponent(parsed.password), database: decodeURIComponent(parsed.pathname.slice(1)) }
  : { host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER || 'mindtrack', password: process.env.DB_PASSWORD || '', database: process.env.DB_NAME || 'mindtrack' };
const tls = process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined;
export const pool = mysql.createPool({ ...config, ...(tls ? { ssl: tls } : {}), waitForConnections: true, connectionLimit: 10, timezone: 'Z' });
export async function dbInit() {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  const conn = await pool.getConnection();
  try {
    // Multi-statements disabled on the application's pooled connection.
    for (const statement of sql.replace(/^--.*$/gm, '').split(';').map(x => x.trim()).filter(Boolean)) {
      await conn.query(statement);
    }
  } finally { conn.release(); }
}
export async function transaction(action) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await action(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally { conn.release(); }
}
export async function row(conn, collection, id, lock = false) {
  const [[record] = []] = await conn.execute(
    `SELECT id, data, version FROM documents WHERE collection = ? AND id = ?${lock ? ' FOR UPDATE' : ''}`,
    [collection, id]
  );
  if (!record) return null;
  return { id: record.id, data: typeof record.data === 'string' ? JSON.parse(record.data) : record.data, version: Number(record.version) };
}
export async function saveDoc(conn, collection, id, data, previous) {
  if (previous) {
    await conn.execute('UPDATE documents SET data=?, version=version+1 WHERE collection=? AND id=?', [JSON.stringify(data), collection, id]);
  } else {
    await conn.execute('INSERT INTO documents (collection,id,data) VALUES (?,?,?)', [collection, id, JSON.stringify(data)]);
  }
}
