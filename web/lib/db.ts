import 'server-only'
import mysql from 'mysql2/promise'

const g = globalThis as unknown as { pool?: mysql.Pool }

// ponytail: tiny pool per serverless instance; fine for free-tier traffic. Move to the host's HTTP driver if connections run out.
export const db =
  g.pool ??
  (g.pool = mysql.createPool({
    uri: process.env.DATABASE_URL,
    connectionLimit: 2,
    maxIdle: 1,
    idleTimeout: 30_000,
    dateStrings: true,
    ssl: process.env.DATABASE_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
  }))

export const STATUSES = ['PENDING', 'SHIPPED', 'DELIVERED', 'LACK_INFO', 'RETURNED'] as const
export type Status = (typeof STATUSES)[number]
export const maxRows = () => Number(process.env.CLOUD_MAX_ROWS) || 20000

/** MySQL 8 / TiDB return JSON columns parsed; MariaDB returns them as text. Accept both. */
export const asItems = (v: unknown): Record<string, string> | null =>
  typeof v === 'string' ? JSON.parse(v || 'null') : ((v as Record<string, string>) ?? null)
