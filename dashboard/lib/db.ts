import 'server-only'
import mysql from 'mysql2/promise'

const g = globalThis as unknown as { pool?: mysql.Pool }

export const db =
  g.pool ??
  (g.pool = mysql.createPool({
    uri: process.env.DATABASE_URL,
    connectionLimit: 10,
    dateStrings: true,
    ssl: process.env.DATABASE_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
  }))

export async function logActivity(userId: number | null, action: string, eventId: number | null, detail = '') {
  await db.execute('INSERT INTO activity_log (user_id, event_id, action, detail) VALUES (?, ?, ?, ?)', [
    userId,
    eventId,
    action,
    detail.slice(0, 500),
  ])
}

/** MySQL 8 returns JSON columns parsed; MariaDB returns them as text. Accept both. */
export const asItems = (v: unknown): Record<string, string> =>
  typeof v === 'string' ? (JSON.parse(v || '{}') ?? {}) : ((v as Record<string, string>) ?? {})
