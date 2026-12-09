import 'server-only'
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>
const COOKIE = 'grwm_session'
const TTL_SECONDS = 12 * 60 * 60

function secret() {
  const s = process.env.SESSION_SECRET
  if (!s || s.length < 32) throw new Error('SESSION_SECRET must be set to at least 32 characters')
  return s
}

export async function hashPassword(pw: string) {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString('base64')}$${(await scryptAsync(pw, salt, 64)).toString('base64')}`
}

export async function verifyPassword(pw: string, stored: string) {
  const [, salt, hash] = stored.split('$')
  if (!salt || !hash) return false
  const expected = Buffer.from(hash, 'base64')
  return timingSafeEqual(await scryptAsync(pw, Buffer.from(salt, 'base64'), expected.length), expected)
}

const sign = (payload: string) => createHmac('sha256', secret()).update(payload).digest('base64url')

export async function startSession(userId: number, username: string) {
  const payload = Buffer.from(JSON.stringify({ uid: userId, u: username, exp: Date.now() + TTL_SECONDS * 1000 })).toString('base64url')
  ;(await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true', // on-prem is often plain http on the LAN
    path: '/',
    maxAge: TTL_SECONDS,
  })
}

export async function endSession() {
  ;(await cookies()).delete(COOKIE)
}

export async function currentUser(): Promise<{ id: number; username: string } | null> {
  const raw = (await cookies()).get(COOKIE)?.value
  if (!raw) return null
  const [payload, sig] = raw.split('.')
  if (!payload || !sig) return null
  const a = Buffer.from(sig)
  const b = Buffer.from(sign(payload))
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  const s = JSON.parse(Buffer.from(payload, 'base64url').toString())
  return s.exp > Date.now() ? { id: s.uid, username: s.u } : null
}

/** Call at the top of every page AND every server action. */
export async function requireUser() {
  const user = await currentUser()
  if (!user) redirect('/login')
  return user
}
