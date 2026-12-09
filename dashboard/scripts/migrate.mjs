// Applies db/migrations/*.sql in name order, once each. Tracks applied files in schema_migrations.
// Usage: npm run migrate   (reads DATABASE_URL from .env.local)
import { readdir, readFile } from 'node:fs/promises'
import mysql from 'mysql2/promise'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is not set (copy .env.example to .env.local)')
const db = await mysql.createConnection({
  uri: url,
  multipleStatements: true,
  ssl: process.env.DATABASE_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
})
await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (file VARCHAR(200) PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)')
const [rows] = await db.query('SELECT file FROM schema_migrations')
const done = new Set(rows.map((r) => r.file))
const dir = new URL('../db/migrations/', import.meta.url)
const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()
let applied = 0
for (const file of files) {
  if (done.has(file)) continue
  // MySQL DDL auto-commits, so a failed file can leave partial tables: fix the file, drop what it created, rerun.
  await db.query(await readFile(new URL(file, dir), 'utf8'))
  await db.query('INSERT INTO schema_migrations (file) VALUES (?)', [file])
  console.log('applied', file)
  applied++
}
console.log(applied ? `${applied} migration(s) applied` : 'database is up to date')
await db.end()
