import { redirect } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import { LoginForm } from './login-form'

export default async function LoginPage() {
  if (await currentUser()) redirect('/')
  return (
    <main className="login">
      <img src="/img/logo-480.webp" alt="GRWM Cosmetics" width={240} height={68} />
      <h1>PR &amp; KOL Dashboard</h1>
      <LoginForm />
      <p className="muted small">Chromaesthetics Inc.</p>
    </main>
  )
}
