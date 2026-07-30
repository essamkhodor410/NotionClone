/**
 * Applies schema.sql. Run once with:  npm run db:setup
 * Connects without a database selected, since schema.sql creates it.
 */
import 'dotenv/config';
import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

const sql = await readFile(join(here, '..', 'schema.sql'), 'utf8');

let conn;
try {
  conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });
} catch (err) {
  console.error('\n  Could not connect to MySQL. Check the DB_ values in server/.env');
  console.error(`  ${err.message}\n`);
  process.exit(1);
}

console.log('  Applying schema...');
await conn.query(sql);
await conn.end();

console.log(`  Done. Database "${process.env.DB_NAME || 'notionclone'}" is ready.\n`);
console.log('  Next:  npm run dev  (in server/), then npm run dev (in client/)\n');
