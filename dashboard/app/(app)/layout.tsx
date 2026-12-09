import Link from 'next/link'
import { requireUser } from '@/lib/auth'
import { logout } from '../actions'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser()
  return (
    <>
      <header className="topbar">
        <Link href="/" className="brand">
          <img src="/img/logo-480.webp" alt="GRWM Cosmetics" width={112} height={32} />
          <span>PR Dashboard</span>
        </Link>
        <form action={logout} className="who">
          <Link href="/settings" className="btn ghost small">Settings</Link>
          <span className="muted">{user.username}</span>
          <button className="btn ghost small">Sign out</button>
        </form>
      </header>
      <main className="page">{children}</main>
    </>
  )
}
